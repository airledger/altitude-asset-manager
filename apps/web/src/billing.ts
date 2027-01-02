// Billing rows, and turning them into the shapes packages/domain prices and totals. No database calls.
import type { Row } from "./supabase";
import {
  fgas,
  invoiceLines,
  invoiceTotals,
  linePrice,
  type Client,
  type Invoice,
  type InvoiceLine,
  type PriceList,
  type Settings,
} from "@airledger/domain";
import { toDomain, type ClientRow, type SystemRow } from "./data/assets";
import { type UnitRow } from "./data/units";
import { toJob, toLine, toUnit, type JobRecord, type JobRow } from "./data/jobs";
import { type MaterialRow } from "./data/materials";

export type PriceListRow = Pick<
  Row<"price_list">,
  | "labour_first"
  | "labour_additional"
  | "labour_hourly"
  | "leak_check_charge"
  | "refrigerant_per_kg"
  | "callout_charge"
>;

export const PRICE_FIELDS: [keyof PriceListRow, string][] = [
  ["labour_first", "Service: first indoor unit and the outdoor"],
  ["labour_additional", "Service: each extra indoor unit"],
  ["labour_hourly", "Labour per hour"],
  ["leak_check_charge", "F-gas leak check"],
  ["refrigerant_per_kg", "Refrigerant per kg"],
  ["callout_charge", "Call-out (first hour)"],
];

export type MaterialPriceRow = Pick<Row<"material_prices">, "material_id" | "cost" | "sell" | "chargeable">;

export type ClientBillingRow = Pick<
  Row<"client_billing">,
  "client_id" | "plan_price" | "plan_billing" | "accounts_name" | "sage_ref"
>;

export type AccountsSettings = Pick<
  Row<"org_settings">,
  | "accounts_app"
  | "vat_registered"
  | "payment_days"
  | "xero_account_code"
  | "xero_tax_type"
  | "xero_tracking_name"
  | "xero_tracking_option"
  | "qb_item"
  | "qb_tax_code"
  | "sage_nominal"
  | "sage_tax_code"
  | "sage_no_vat_code"
> & {
  /** From the invoice counter. */
  prefix: string;
  next_number: number;
};

export type LineRow = Pick<Row<"invoice_lines">, "id" | "position" | "description" | "qty" | "unit_price">;

/**
 * `pay_token`: The secret part of the invoice's card pay link.
 */
export type InvoiceRow = Pick<
  Row<"invoices">,
  | "id"
  | "number"
  | "client_id"
  | "job_id"
  | "date"
  | "due_date"
  | "reference"
  | "vat_rate"
  | "status"
  | "exported_at"
  | "auto"
  | "external_system"
  | "external_id"
  | "external_tenant"
  | "synced_at"
  | "sync_status"
  | "sync_error"
  | "amount_paid"
  | "paid_at"
  | "pay_token"
  | "overpaid"
> & {
  invoice_lines: LineRow[];
  clients: { name: string; email?: string } | null;
  jobs: { id: string; type: string; date: string | null } | null;
};

/**
 * Whether an invoice is in the connected Xero or QuickBooks company, so it's locked here (as the database decides
 * it, guard_sent_invoice): sent there, and that company (or nothing) is connected. One sent to a company connected
 * before can be changed and sent to the new one.
 */
export function inAccounts(
  inv: Pick<InvoiceRow, "external_id" | "external_system" | "external_tenant">,
  connection: { system: string; tenant_id: string } | null,
): boolean {
  if (!inv.external_id || (inv.external_system !== "xero" && inv.external_system !== "quickbooks"))
    return false;
  return (
    !connection || (connection.system === inv.external_system && connection.tenant_id === inv.external_tenant)
  );
}

export const n = (v: unknown) => (v == null || v === "" ? null : Number(v));

export const toLines = (rows: LineRow[]): InvoiceLine[] =>
  [...rows]
    .sort((a, b) => a.position - b.position)
    .map((l) => ({ desc: l.description, qty: Number(l.qty), unit: Number(l.unit_price) }));

export const toInvoice = (r: InvoiceRow): Invoice => ({
  id: r.id,
  clientId: r.client_id,
  jobId: r.job_id ?? "",
  number: r.number,
  date: r.date,
  dueDate: r.due_date ?? r.date,
  reference: r.reference,
  lines: toLines(r.invoice_lines ?? []),
  vat: Number(r.vat_rate) > 0,
  status: r.status,
});

export const totals = (r: InvoiceRow) => invoiceTotals(toInvoice(r));

export const toClient = (c: ClientRow, b: ClientBillingRow | null | undefined): Client => ({
  id: c.id,
  name: c.name,
  contactName: c.contact_name,
  phone: c.phone,
  email: c.email,
  billingAddress: c.billing_address,
  postcode: c.postcode,
  servicePlan: c.on_service_plan ? "Annual service plan" : "",
  planBilling: b?.plan_billing ?? "",
  xeroContactName: b?.accounts_name ?? "",
  sageRef: b?.sage_ref ?? "",
});

export const toPriceList = (p: PriceListRow | null): PriceList => ({
  labourFirst: p?.labour_first ?? "",
  labourAdditional: p?.labour_additional ?? "",
  labourHourly: p?.labour_hourly ?? "",
  leakCheckCharge: p?.leak_check_charge ?? "",
  refrigerantPerKg: p?.refrigerant_per_kg ?? "",
  calloutCharge: p?.callout_charge ?? "",
});

export const toAccountsSettings = (a: AccountsSettings): Settings => ({
  vatRegistered: a.vat_registered,
  paymentDays: a.payment_days,
  accountsApp: a.accounts_app,
  accountCode: a.xero_account_code,
  taxType: a.xero_tax_type,
  trackingName: a.xero_tracking_name,
  trackingOption: a.xero_tracking_option,
  qbItem: a.qb_item,
  qbTaxCode: a.qb_tax_code,
  sageNominal: a.sage_nominal,
  sageTaxCode: a.sage_tax_code,
  sageNoVatCode: a.sage_no_vat_code,
  invoicePrefix: a.prefix,
  nextInvoiceNo: a.next_number,
});

/** Everything pricing a job needs, loaded once for a batch of jobs. */
export type PricingData = {
  prices: PriceList;
  materials: MaterialRow[];
  materialPrices: MaterialPriceRow[];
  accounts: AccountsSettings;
};

/** A completed job's invoice lines, by the domain rules. `ignorePlan` is "Invoice anyway" on a plan visit. */
export function linesForJob(a: {
  job: JobRow;
  record: JobRecord;
  system: SystemRow;
  client: ClientRow | null;
  billing: ClientBillingRow | null;
  units: UnitRow[];
  quote: number | null;
  pricing: PricingData;
  ignorePlan?: boolean;
}): InvoiceLine[] {
  const sys = toDomain(a.system);
  const client = a.client ? toClient(a.client, a.billing) : undefined;
  const lc = a.record.leak;
  const job = {
    ...toJob(a.job),
    leakCheck: { performed: !!lc?.performed, addedKg: lc?.added_kg ?? "" },
    materialsUsed: a.record.used.map(toLine),
  };
  const byId = new Map(a.pricing.materials.map((m) => [m.id, m]));
  const priceById = new Map(a.pricing.materialPrices.map((p) => [p.material_id, p]));
  return invoiceLines({
    job,
    system: sys,
    client: a.ignorePlan && client ? { ...client, servicePlan: "" } : client,
    units: a.units.map(toUnit),
    info: {
      fgas: fgas({
        refrigerant: a.system.refrigerant,
        gwp: a.system.gwp,
        factoryChargeKg: a.system.factory_charge_kg,
        addedChargeKg: a.system.added_charge_kg,
        hermetic: a.system.hermetic,
        leakDetection: a.system.leak_detection,
      }),
    },
    prices: a.pricing.prices,
    planPrice: a.billing?.plan_price ?? "",
    quote: a.quote ?? "",
    kit: () => [],
    priceOf: (line) => {
      const m = byId.get(line.id ?? "");
      const p = priceById.get(line.id ?? "");
      return linePrice(
        m ? { id: m.id, name: m.name } : undefined,
        line,
        p ? { cost: p.cost ?? "", sell: p.sell ?? "", chargeable: p.chargeable } : undefined,
      );
    },
  });
}
