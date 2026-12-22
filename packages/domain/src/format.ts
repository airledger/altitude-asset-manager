import type { IsoDate } from "./dates";
import { toNum, type Num } from "./types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-30" → "30 Oct 2026"; blank → "—". */
export function formatDate(iso: IsoDate | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]} ${y}`;
}

/** "2026-10-30" → "30/10/2026" (accounts CSVs); blank → "". */
export function formatUk(iso: IsoDate | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** Rounds to pence the way the live app does (half away from zero only for positive values, like Math.round). */
/**
 * To the penny, as the server does (Postgres round(numeric, 2): the exact decimal, half away from zero), so the
 * app, invoice_gross() and the amount Stripe charges always agree (review B2). Binary floats hold 0.5 × 2.01 as
 * 1.00499…, so the pence are first taken to 15 significant figures, which drops that error and nothing real.
 */
export const roundPence = (n: Num): number => {
  const x = toNum(n);
  const pence = Number((Math.abs(x) * 100).toPrecision(15));
  return (Math.sign(x) * Math.round(pence)) / 100 || 0;
};

/**
 * An amount typed by hand: "5", "£5", "5.50", "5,50" or "£1,200.00". Null when blank, "bad" when it isn't an
 * amount, so a typed "£5" is never saved as nothing (review B17). A comma before one or two digits is a
 * decimal point; otherwise commas group thousands.
 */
export function parseMoney(raw: string): number | null | "bad" {
  const s = raw
    .trim()
    .replace(/^£\s*/, "")
    .replace(/\s+/g, "")
    .replace(/^(\d+),(\d{1,2})$/, "$1.$2")
    .replace(
      /^(\d{1,3})((?:,\d{3})+)(\.\d+)?$/,
      (_, a: string, b: string, c = "") => a + b.replace(/,/g, "") + c,
    );
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : "bad";
}

/** Pounds and pence, "£1,234.50". */
export const formatMoney = (n: Num): string =>
  toNum(n).toLocaleString("en-GB", { style: "currency", currency: "GBP" });

/** Up to `dp` decimal places, en-GB grouping ("1,234.5"). */
export const formatNumber = (n: Num, dp = 2): string =>
  toNum(n).toLocaleString("en-GB", { maximumFractionDigits: dp });

/**
 * A moment as UK clock time, "19 Dec 2026, 00:30", whatever time zone the device is set to. Date and time come
 * from the same instant, so 00:30 BST is never printed against the day before (review B19).
 */
export const londonStamp = (iso: string): string =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: "Europe/London",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/** The UK calendar day of a moment, as YYYY-MM-DD: 23:30Z on 18 June is 19 June (BST). */
export const londonDate = (iso: string | Date): IsoDate =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(typeof iso === "string" ? new Date(iso) : iso) as IsoDate;

/** UK clock time without the year, "19 Dec, 00:30", for lists of recent things. */
export const londonStampShort = (iso: string): string =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: "Europe/London",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** The UK time of day, "00:30". */
export const londonTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
  });

/** The UK day without the year, "19 Dec". */
export const londonDay = (iso: string): string =>
  new Date(iso).toLocaleDateString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });
