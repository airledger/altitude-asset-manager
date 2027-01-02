// Sending invoices and their customers across, and bringing back what's been paid.
import { contactName, qbCustomer, qbInvoice, paidSoFar, qbPaid, qbQuote, xeroContact, xeroInvoice, xeroPaid, type Paid, type SyncClient, type SyncInvoice, type SyncSettings } from "./map.ts";
import { admin, Problem, PROVIDER, type Connection, accessFor, apiFor } from "./provider.ts";

type InvoiceRow = SyncInvoice & {
  id: string;
  client_id: string;
  external_id: string | null;
  external_system: string | null;
  external_tenant: string | null;
  invoice_lines: SyncInvoice["lines"];
};

/** The most invoices sent in one call; the app sends longer lists in parts. */
const MAX_SEND = 100;
/** Unpaid invoices checked per request to Xero/QuickBooks, and at most this many requests (5,000 invoices) a sync. */
const PAYMENT_PAGE = 100;
const MAX_PAYMENT_PAGES = 50;

export async function sync(orgId: string, ids: string[]) {
  if (ids.length > MAX_SEND) throw new Problem(`Send up to ${MAX_SEND} invoices at a time.`);
  const { data } = await admin.from("accounts_connections").select("*").eq("org_id", orgId).maybeSingle();
  if (!data) throw new Problem("Connect Xero or QuickBooks first, from Prices and accounts.");
  const c = data as Connection;
  const label = PROVIDER[c.system].label;
  const call = apiFor(c, await accessFor(c));
  const { data: s } = await admin
    .from("org_settings")
    .select("xero_account_code, qb_item, qb_tax_code")
    .eq("org_id", orgId)
    .maybeSingle();
  const settings = (s ?? { xero_account_code: "200", qb_item: "Services", qb_tax_code: "20.0% S" }) as SyncSettings;

  const errors: { number: string; error: string }[] = [];
  let sent = 0;

  // QuickBooks needs its own ids for the product/service and the VAT codes; looked up once.
  let qbRefs: { itemId: string; vatCodeId: string; noVatCodeId: string } | null = null;
  async function refs() {
    if (qbRefs) return qbRefs;
    type Q = { QueryResponse: { Item?: { Id: string }[]; TaxCode?: { Id: string; Name: string }[] } };
    const item = await call<Q>("GET", `query?query=${encodeURIComponent(`select Id from Item where Name = ${qbQuote(settings.qb_item || "Services")}`)}`);
    const codes = await call<Q>("GET", `query?query=${encodeURIComponent("select Id, Name from TaxCode where Active = true")}`);
    const itemId = item.QueryResponse.Item?.[0]?.Id;
    if (!itemId)
      throw new Problem(`QuickBooks has no product or service called "${settings.qb_item}". Add it there, or change the name in Prices and accounts.`);
    const byName = new Map((codes.QueryResponse.TaxCode ?? []).map((t) => [t.Name.toLowerCase(), t.Id]));
    const vatCodeId = byName.get((settings.qb_tax_code || "20.0% S").toLowerCase());
    const noVatCodeId = byName.get("no vat") ?? byName.get("exempt") ?? byName.get("0.0% z");
    if (!vatCodeId || !noVatCodeId)
      throw new Problem(`QuickBooks has no VAT code called "${settings.qb_tax_code}". Check the VAT code in Prices and accounts.`);
    qbRefs = { itemId, vatCodeId, noVatCodeId };
    return qbRefs;
  }

  /** The customer's id in the accounts: remembered, found by name, or created. */
  async function customerId(clientId: string): Promise<string> {
    const [{ data: cl }, { data: bill }] = await Promise.all([
      admin.from("clients").select("name, email, billing_address, postcode, contact_name, phone").eq("id", clientId).eq("org_id", orgId).single(),
      admin.from("client_billing").select("accounts_name, external_system, external_id, external_tenant").eq("client_id", clientId).maybeSingle(),
    ]);
    if (!cl) throw new Problem("Client not found");
    // Only an id from this very company: after switching company, the customer is found or made again there.
    if (bill?.external_system === c.system && bill.external_tenant === c.tenant_id && bill.external_id) return bill.external_id;
    const client = { ...cl, accounts_name: bill?.accounts_name ?? "" } as SyncClient;
    const name = contactName(client);
    let id = "";
    if (c.system === "xero") {
      const found = await call<{ Contacts: { ContactID: string; Name: string }[] }>(
        "GET",
        `Contacts?where=${encodeURIComponent(`Name=="${name.replace(/"/g, '\\"')}"`)}`,
      );
      id = found.Contacts?.[0]?.ContactID ?? "";
      if (!id) {
        const made = await call<{ Contacts: { ContactID: string }[] }>("POST", "Contacts", { Contacts: [xeroContact(client)] });
        id = made.Contacts[0].ContactID;
      }
    } else {
      const body = qbCustomer(client);
      const found = await call<{ QueryResponse: { Customer?: { Id: string }[] } }>(
        "GET",
        `query?query=${encodeURIComponent(`select Id from Customer where DisplayName = ${qbQuote(body.DisplayName)}`)}`,
      );
      id = found.QueryResponse.Customer?.[0]?.Id ?? "";
      if (!id) id = (await call<{ Customer: { Id: string } }>("POST", "customer", body)).Customer.Id;
    }
    const { error } = bill
      ? await admin
          .from("client_billing")
          .update({ external_system: c.system, external_id: id, external_tenant: c.tenant_id })
          .eq("client_id", clientId)
      : await admin
          .from("client_billing")
          .insert({ client_id: clientId, org_id: orgId, external_system: c.system, external_id: id, external_tenant: c.tenant_id });
    if (error) throw error;
    return id;
  }

  if (ids.length) {
    const { data: list, error: listError } = await admin
      .from("invoices")
      .select("id, number, client_id, date, due_date, reference, vat_rate, external_id, external_system, external_tenant, invoice_lines(position, description, qty, unit_price)")
      .eq("org_id", orgId)
      .in("id", ids);
    if (listError) throw listError;
    for (const inv of (list ?? []) as InvoiceRow[]) {
      // Already in this company. One sent to a company connected before can be sent to this one.
      if (inv.external_id && inv.external_system === c.system && inv.external_tenant === c.tenant_id) continue;
      const invoice = { ...inv, lines: inv.invoice_lines };
      try {
        const cid = await customerId(inv.client_id);
        let externalId = "";
        if (c.system === "xero") {
          const r = await call<{ Invoices: { InvoiceID: string }[] }>("POST", "Invoices", {
            Invoices: [xeroInvoice(invoice, cid, settings)],
          });
          externalId = r.Invoices[0].InvoiceID;
        } else {
          externalId = (await call<{ Invoice: { Id: string } }>("POST", "invoice", qbInvoice(invoice, cid, await refs()))).Invoice.Id;
        }
        // Once it's in the accounts software, the mark that stops it being sent again must be saved: an unsaved
        // mark means a duplicate invoice next time (review B13). Try again with just the id before giving up.
        const now = new Date().toISOString();
        const mark = await admin
          .from("invoices")
          .update({ external_system: c.system, external_id: externalId, external_tenant: c.tenant_id, sync_status: "synced", synced_at: now, sync_error: "", status: "exported", exported_at: now })
          .eq("id", inv.id);
        if (mark.error) {
          const again = await admin
            .from("invoices")
            .update({ external_system: c.system, external_id: externalId, external_tenant: c.tenant_id })
            .eq("id", inv.id);
          if (again.error) {
            console.error("sent but not marked", { invoice: inv.id, system: c.system, externalId, error: again.error });
            errors.push({
              number: inv.number,
              error: `Sent to ${label} (${externalId}), but Air Ledger couldn't record that. Don't send it again; contact support.`,
            });
            continue;
          }
        }
        sent++;
      } catch (e) {
        const error = e instanceof Problem ? e.message : `Couldn't reach ${label}.`;
        if (!(e instanceof Problem)) console.error("sync failed", e);
        errors.push({ number: inv.number, error });
        const failed = await admin.from("invoices").update({ sync_status: "failed", sync_error: error }).eq("id", inv.id);
        if (failed.error) console.error("Couldn't mark the invoice as failed", inv.id, failed.error);
      }
    }
  }

  // What's been paid, on invoices already sent and not yet fully paid: all of them, 100 at a time (Codex review:
  // only the newest 100 used to be checked, so older ones never showed as paid). Pages go by id, so invoices that
  // become paid on the way don't make the next page skip any.
  let paid = 0;
  let after = "";
  for (let page = 0; page < MAX_PAYMENT_PAGES; page++) {
    let q = admin
      .from("invoices")
      .select("id, external_id, card_payments(amount)")
      .eq("org_id", orgId)
      .eq("external_system", c.system)
      .eq("external_tenant", c.tenant_id)
      .not("external_id", "is", null)
      .is("paid_at", null)
      .order("id")
      .limit(PAYMENT_PAGE);
    if (after) q = q.gt("id", after);
    const { data: open, error: openError } = await q;
    if (openError) throw openError;
    const outstanding = (open ?? []) as { id: string; external_id: string; card_payments: { amount: number }[] }[];
    if (!outstanding.length) break;
    after = outstanding[outstanding.length - 1]!.id;
    paid += await bringBackPayments(outstanding);
    if (outstanding.length < PAYMENT_PAGE) break;
  }

  async function bringBackPayments(outstanding: { id: string; external_id: string; card_payments: { amount: number }[] }[]) {
    let n = 0;
    const cards = new Map(outstanding.map((o) => [o.id, o.card_payments.reduce((t, p) => t + Number(p.amount), 0)]));
    const byExt = new Map(outstanding.map((o) => [o.external_id, o.id]));
    const found = new Map<string, Paid>();
    if (c.system === "xero") {
      const r = await call<{ Invoices: { InvoiceID: string; Status: string; AmountPaid: number; FullyPaidOnDate?: string }[] }>(
        "GET",
        `Invoices?IDs=${outstanding.map((o) => o.external_id).join(",")}&summaryOnly=true`,
      );
      for (const x of r.Invoices ?? []) found.set(x.InvoiceID, xeroPaid(x));
    } else {
      const q = `select Id, TotalAmt, Balance, MetaData from Invoice where Id in (${outstanding.map((o) => qbQuote(o.external_id)).join(", ")}) maxresults ${PAYMENT_PAGE}`;
      const r = await call<{ QueryResponse: { Invoice?: { Id: string; TotalAmt: number; Balance: number }[] } }>(
        "GET",
        `query?query=${encodeURIComponent(q)}`,
      );
      for (const x of r.QueryResponse.Invoice ?? []) found.set(x.Id, qbPaid(x));
    }
    for (const [ext, p] of found) {
      const id = byExt.get(ext);
      if (!id || (!p.amountPaid && !p.paidOn)) continue;
      const { error } = await admin
        .from("invoices")
        .update({ amount_paid: paidSoFar(p.amountPaid, cards.get(id) ?? 0), paid_at: p.paidOn })
        .eq("id", id);
      if (error) throw error;
      if (p.paidOn) n++;
    }
    return n;
  }

  const noted = await admin
    .from("accounts_connections")
    .update({ last_sync_at: new Date().toISOString(), last_error: errors[0]?.error ?? "" })
    .eq("org_id", orgId);
  if (noted.error) console.error("Couldn't note the last sync", orgId, noted.error);
  return { system: c.system, sent, paid, errors };
}
