// One invoice: its lines, dates and payments. Owners only.
import {
  formatDate,
  invoiceTotals,
  parseMoney,
  roundPence,
  type InvoiceLine,
  formatMoney,
} from "@airledger/domain";
import { useState, type FormEvent } from "react";
import { readForm, Text } from "../../fields";
import { Icon } from "../../icons";
import { inAccounts, toLines, totals, type InvoiceRow } from "../../billing";
import { type AccountsConnection, SYSTEM_LABEL } from "../../data/accountsLink";
import { type InvoicesApi } from "../../data/invoices";
import { Loading, PageHead } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import type { PaymentsApi } from "../../payments";
import { InvoicePayCard } from "../Payments";
import { go } from "../../nav";
import { useLoad } from "../../useLoad";

interface EditLine {
  key: number;
  desc: string;
  qty: string;
  unit: string;
}

let lineKey = 0;

const toEdit = (l: InvoiceLine): EditLine => ({
  key: lineKey++,
  desc: l.desc,
  qty: String(l.qty),
  unit: String(l.unit),
});

/** A quantity is a plain number, such as 1, 2.5 or 0.75 (blank counts as none). */
const qtyOk = (q: string) => /^\s*(\d+(\.\d*)?|\.\d+)?\s*$/.test(q);

export function InvoicePage(p: {
  invoices: InvoicesApi;
  id: string;
  payments?: PaymentsApi;
  businessName?: string;
}) {
  const data = useLoad(async () => {
    // Which accounts company is connected decides whether it's locked (it's in those books).
    const [inv, connection] = await Promise.all([
      p.invoices.invoice(p.id),
      p.invoices.connection().catch(() => null),
    ]);
    return inv && { inv, connection };
  }, [p.invoices, p.id]);
  if (data.value === undefined) return data.error ? <ErrorLine error={data.error} /> : <Loading />;
  if (!data.value)
    return (
      <section className="card">
        <h1>Not found</h1>
        <p>
          That invoice doesn't exist, or it's been deleted. <a href="#/invoices">Back to invoices</a>
        </p>
      </section>
    );
  return (
    <>
      <InvoiceEditor
        invoices={p.invoices}
        inv={data.value.inv}
        connection={data.value.connection}
        reload={data.reload}
      />
      {p.payments && (
        <InvoicePayCard
          payments={p.payments}
          inv={data.value.inv}
          gross={totals(data.value.inv).gross}
          businessName={p.businessName ?? ""}
        />
      )}
    </>
  );
}

function InvoiceEditor({
  invoices,
  inv,
  connection,
  reload,
}: {
  invoices: InvoicesApi;
  inv: InvoiceRow;
  connection: AccountsConnection | null;
  reload: () => void;
}) {
  const [lines, setLines] = useState<EditLine[]>(() => toLines(inv.invoice_lines ?? []).map(toEdit));
  const [vat, setVat] = useState(Number(inv.vat_rate) > 0);
  const [saved, setSaved] = useState(false);
  const act = useAction();
  const price = (l: EditLine) => parseMoney(l.unit);
  const parsed = lines.map((l) => {
    const unit = price(l);
    return {
      desc: l.desc.trim(),
      qty: Number(l.qty) || 0,
      unit: roundPence(typeof unit === "number" ? unit : 0),
    };
  });
  const t = invoiceTotals({ lines: parsed, vat });
  const exported = inv.status === "exported";
  // In Xero or QuickBooks: changes are made there, so the copy here stays as it was sent (Codex review).
  const locked = inAccounts(inv, connection);
  const sentTo =
    inv.external_id && (inv.external_system === "xero" || inv.external_system === "quickbooks")
      ? SYSTEM_LABEL[inv.external_system]
      : "";
  const set = (key: number, patch: Partial<EditLine>) => {
    setSaved(false);
    setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    void act.run(async () => {
      const bad = lines.findIndex((l) => l.desc.trim() && price(l) === "bad");
      if (bad >= 0) throw new Error(`Line ${bad + 1}'s price "${lines[bad]?.unit ?? ""}" isn't an amount.`);
      // A mistyped quantity ("2x", "1,5") would count as 0 and quietly drop the line's price.
      const badQty = lines.findIndex((l) => l.desc.trim() && !qtyOk(l.qty));
      if (badQty >= 0)
        throw new Error(`Line ${badQty + 1}'s quantity "${lines[badQty]?.qty ?? ""}" isn't a number.`);
      // A priced line with no description counts in the total on screen, so it can't quietly disappear.
      const unnamed = parsed.findIndex((l) => !l.desc && l.qty && l.unit);
      if (unnamed >= 0) throw new Error(`Say what line ${unnamed + 1} is for, or remove it.`);
      const keep = parsed.filter((l) => l.desc);
      if (!keep.length) throw new Error("An invoice needs at least one line.");
      await invoices.save(
        inv.id,
        {
          date: f.text("date") || inv.date,
          due_date: f.orNull("due_date"),
          reference: f.text("reference"),
          vat,
        },
        keep,
      );
      setSaved(true);
      reload();
    });
  }

  return (
    <>
      <PageHead
        back={{ href: "#/invoices", label: "Invoices" }}
        title={`Invoice ${inv.number}`}
        sub={
          <>
            {inv.clients?.name}
            {inv.jobs && (
              <>
                {" · "}
                <a href={`#/job/${inv.jobs.id}`}>
                  {inv.jobs.type} {formatDate(inv.jobs.date)}
                </a>
              </>
            )}
          </>
        }
      >
        <span className={`pill ${exported ? "green" : "amber"}`}>{exported ? "Exported" : "Draft"}</span>
      </PageHead>
      {locked ? (
        <p className="banner" role="note">
          This invoice is in {sentTo}
          {inv.synced_at ? ` (sent ${formatDate(inv.synced_at.slice(0, 10))})` : ""}. To change it, change it
          in {sentTo}: Air Ledger keeps the copy that was sent, so the two never quietly disagree. Payments
          made in {sentTo} still come back here.
        </p>
      ) : sentTo ? (
        <p className="banner" role="note">
          This invoice went to a {sentTo} company that isn't the one connected now
          {connection ? ` (${connection.tenant_name || SYSTEM_LABEL[connection.system]})` : ""}. You can
          change it here, then mark it not exported and send it to the new one from Invoices.
        </p>
      ) : (
        exported && (
          <p className="banner">
            Exported {inv.exported_at ? formatDate(inv.exported_at.slice(0, 10)) : ""}. Changes here don't
            reach your accounts: change it there too, or mark it not exported and export it again.
          </p>
        )
      )}
      <form className="card form" onSubmit={submit} aria-label="Invoice">
        <ErrorLine error={act.error} />
        <fieldset className="plain" disabled={locked}>
          <div className="grid3">
            <Text name="date" label="Date" type="date" value={inv.date} />
            <Text name="due_date" label="Due" type="date" value={inv.due_date ?? ""} />
            <Text name="reference" label="Reference" value={inv.reference} />
          </div>
          <div className="table-scroll">
            <table className="table lines">
              <thead>
                <tr>
                  <th>Description</th>
                  <th>Qty</th>
                  <th>Unit £</th>
                  <th>Amount</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={l.key}>
                    <td>
                      <input
                        aria-label={`Line ${i + 1} description`}
                        value={l.desc}
                        onChange={(e) => set(l.key, { desc: e.currentTarget.value })}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={`Line ${i + 1} quantity`}
                        inputMode="decimal"
                        aria-invalid={!qtyOk(l.qty) || undefined}
                        value={l.qty}
                        onChange={(e) => set(l.key, { qty: e.currentTarget.value })}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={`Line ${i + 1} unit price`}
                        inputMode="decimal"
                        value={l.unit}
                        onChange={(e) => set(l.key, { unit: e.currentTarget.value })}
                      />
                    </td>
                    <td className="num">
                      {formatMoney(roundPence((Number(l.qty) || 0) * (Number(l.unit) || 0)))}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="link"
                        aria-label={`Remove line ${i + 1}`}
                        onClick={() => setLines(lines.filter((x) => x.key !== l.key))}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className="btn"
            onClick={() => setLines([...lines, { key: lineKey++, desc: "", qty: "1", unit: "0" }])}
          >
            <Icon name="plus" size={18} />
            Add a line
          </button>
          <label className="check">
            <input
              type="checkbox"
              checked={vat}
              onChange={(e) => (setSaved(false), setVat(e.currentTarget.checked))}
            />
            Add VAT at 20%
          </label>
          <dl className="facts totals">
            <dt>Net</dt>
            <dd>{formatMoney(t.net)}</dd>
            <dt>VAT</dt>
            <dd>{formatMoney(t.vat)}</dd>
            <dt>Total</dt>
            <dd>
              <b>{formatMoney(t.gross)}</b>
            </dd>
          </dl>
        </fieldset>
        {!locked && (
          <div className="row">
            <button className="btn pri" type="submit" disabled={act.busy}>
              Save
            </button>
            {saved && <span className="note">Saved.</span>}
            <button
              type="button"
              className="btn"
              disabled={act.busy}
              onClick={() =>
                void act.run(async () => (await invoices.setExported([inv.id], !exported), reload()))
              }
            >
              {exported ? "Mark not exported" : "Mark exported"}
            </button>
            <button
              type="button"
              className="btn danger"
              disabled={act.busy}
              onClick={() =>
                confirm(
                  exported
                    ? `Delete invoice ${inv.number}? It's been exported, so void it in your accounts too.`
                    : `Delete invoice ${inv.number}?`,
                ) &&
                void act.run(async () => {
                  await invoices.remove(inv.id);
                  go("#/invoices?show=all");
                })
              }
            >
              Delete
            </button>
          </div>
        )}
      </form>
    </>
  );
}
