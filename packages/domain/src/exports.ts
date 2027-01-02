// Invoice exports for Xero, QuickBooks Online (UK) and Sage 50. Formats: specs/05-integrations.md.
// These must stay byte-identical to the live app's files (see the golden tests).

import { formatUk, roundPence } from "./format";
import { invoiceTotals } from "./invoices";
import type { Client, Invoice, Settings } from "./types";

export type AccountsApp = "xero" | "quickbooks" | "sage";
export type Cell = string | number | null | undefined;

export const accountsApp = (s: Settings): AccountsApp =>
  s.accountsApp === "quickbooks" || s.accountsApp === "sage" ? s.accountsApp : "xero";

/**
 * Text that a spreadsheet would run as a formula (=, +, @, a tab or return, or - before something that isn't a
 * number), as typed into a client name, say. A leading apostrophe makes Excel and Sheets show it as text (review
 * S11); amounts such as -12.50 are left alone.
 */
const FORMULA = /^(?:[=+@\t\r]|-(?![\d.]))/;

/** CSV with CRLF line ends; cells quoted only when they contain a comma, quote or line break. */
export function toCsv(rows: readonly (readonly Cell[])[]): string {
  const cell = (v: Cell) => {
    let s = v == null ? "" : String(v);
    if (typeof v === "string" && FORMULA.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

type ClientOf = (id: string | undefined) => Client | undefined;

const XERO_HEADER = [
  "*ContactName",
  "EmailAddress",
  "POAddressLine1",
  "POAddressLine2",
  "POAddressLine3",
  "POAddressLine4",
  "POCity",
  "PORegion",
  "POPostalCode",
  "POCountry",
  "*InvoiceNumber",
  "Reference",
  "*InvoiceDate",
  "*DueDate",
  "InventoryItemCode",
  "*Description",
  "*Quantity",
  "*UnitAmount",
  "Discount",
  "*AccountCode",
  "*TaxType",
  "TrackingName1",
  "TrackingOption1",
  "TrackingName2",
  "TrackingOption2",
  "Currency",
  "BrandingTheme",
];

export function xeroRows(list: readonly Invoice[], st: Settings, clientOf: ClientOf): Cell[][] {
  const rows: Cell[][] = [XERO_HEADER];
  for (const i of list) {
    const c = clientOf(i.clientId) ?? ({ id: "" } as Client);
    const a = (c.billingAddress || "")
      .split(/\n|,/)
      .map((x) => x.trim())
      .filter(Boolean);
    for (const l of i.lines)
      rows.push([
        c.xeroContactName || c.name || "",
        c.email || "",
        a[0] || "",
        a[1] || "",
        a[2] || "",
        a[3] || "",
        "",
        "",
        c.postcode || "",
        "United Kingdom",
        i.number,
        i.reference || "",
        formatUk(i.date),
        formatUk(i.dueDate),
        "",
        l.desc,
        l.qty,
        Number(l.unit).toFixed(2),
        "",
        st.accountCode,
        i.vat ? st.taxType : "No VAT",
        st.trackingName,
        st.trackingName ? st.trackingOption : "",
        "",
        "",
        "GBP",
        "",
      ]);
  }
  return rows;
}

/**
 * Each line's VAT, so that the lines add up to exactly the invoice's VAT (worked out on the total, as the invoice
 * shows it). Rounding each line separately could leave the file a penny out (Codex review); the difference goes
 * on the largest line.
 */
export function lineVat(inv: Pick<Invoice, "lines" | "vat">): number[] {
  const amounts = inv.lines.map((l) => roundPence((Number(l.qty) || 0) * (Number(l.unit) || 0)));
  if (!inv.vat) return amounts.map(() => 0);
  const each = amounts.map((a) => roundPence(a * 0.2));
  const want = invoiceTotals(inv).vat;
  const diff = roundPence(want - each.reduce((t, v) => t + v, 0));
  if (diff !== 0 && each.length) {
    const big = amounts.reduce((b, a, i) => (Math.abs(a) > Math.abs(amounts[b] ?? 0) ? i : b), 0);
    each[big] = roundPence((each[big] ?? 0) + diff);
  }
  return each;
}

/** One row per line, grouped by InvoiceNo. */
export function quickbooksRows(list: readonly Invoice[], st: Settings, clientOf: ClientOf): Cell[][] {
  const rows: Cell[][] = [
    [
      "*InvoiceNo",
      "*Customer",
      "*InvoiceDate",
      "*DueDate",
      "Terms",
      "Location",
      "Memo",
      "Item(Product/Service)",
      "ItemDescription",
      "ItemQuantity",
      "ItemRate",
      "*ItemAmount",
      "*ItemTaxCode",
      "ItemTaxAmount",
      "Currency",
      "Service Date",
    ],
  ];
  for (const i of list) {
    const c = clientOf(i.clientId) ?? ({ id: "" } as Client);
    const vat = lineVat(i);
    i.lines.forEach((l, n) => {
      const amt = roundPence((Number(l.qty) || 0) * (Number(l.unit) || 0));
      rows.push([
        i.number,
        c.xeroContactName || c.name || "",
        formatUk(i.date),
        formatUk(i.dueDate),
        "",
        "",
        i.reference || "",
        st.qbItem,
        l.desc,
        l.qty,
        Number(l.unit).toFixed(2),
        amt.toFixed(2),
        i.vat ? st.qbTaxCode : "No VAT",
        (vat[n] ?? 0).toFixed(2),
        "GBP",
        "",
      ]);
    });
  }
  return rows;
}

/** Two letters or digits from the client's own id, the same every time. */
function idTag(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (h % 1296).toString(36).toUpperCase().padStart(2, "0");
}

/**
 * The client's Sage account reference, or one made up (8 letters and digits): the first 6 of the name and 2 from
 * the client's id, so "Smith Johnson Ltd" and "Smith John Ltd" don't land in the same Sage account (Codex review).
 */
export const sageRef = (c: Client): string =>
  c.sageRef ||
  (c.name || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6) + idTag(c.id || c.name || "");

/** Sage 50 audit trail import: one SI (sales invoice) row per line, grouped by Reference. */
export function sageRows(list: readonly Invoice[], st: Settings, clientOf: ClientOf): Cell[][] {
  const rows: Cell[][] = [
    [
      "Type",
      "Account Reference",
      "Nominal A/C Ref",
      "Department Code",
      "Date",
      "Reference",
      "Details",
      "Net Amount",
      "Tax Code",
      "Tax Amount",
      "Exchange Rate",
      "Extra Reference",
      "User Name",
      "Project Refn",
      "Cost Code Refn",
    ],
  ];
  // Two different clients must never share a made-up account reference (one typed in can be shared on purpose).
  const refs = new Map<string, string>();
  for (const i of list) {
    const c = clientOf(i.clientId) ?? ({ id: "" } as Client);
    if (c.sageRef) continue;
    const ref = sageRef(c);
    const other = refs.get(ref);
    if (other !== undefined && other !== (i.clientId ?? ""))
      throw new Error(
        `Two clients would share the Sage account reference ${ref}. Give one of them its own Sage reference on its client page.`,
      );
    refs.set(ref, i.clientId ?? "");
  }
  for (const i of list) {
    const c = clientOf(i.clientId) ?? ({ id: "" } as Client);
    const vat = lineVat(i);
    i.lines.forEach((l, n) => {
      const amt = roundPence((Number(l.qty) || 0) * (Number(l.unit) || 0));
      rows.push([
        "SI",
        sageRef(c),
        st.sageNominal,
        "",
        formatUk(i.date),
        i.number,
        String(l.desc || "").slice(0, 60),
        amt.toFixed(2),
        i.vat ? st.sageTaxCode : st.sageNoVatCode,
        (vat[n] ?? 0).toFixed(2),
        "",
        i.reference || "",
        "",
        "",
        "",
      ]);
    });
  }
  return rows;
}

const ROWS = { xero: xeroRows, quickbooks: quickbooksRows, sage: sageRows };

/** The CSV file for the business's accounts app. */
export function exportInvoicesCsv(list: readonly Invoice[], st: Settings, clientOf: ClientOf): string {
  return toCsv(ROWS[accountsApp(st)](list, st, clientOf));
}
