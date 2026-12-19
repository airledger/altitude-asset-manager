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

/** Up to `dp` decimal places, en-GB grouping ("1,234.5"). */
export const formatNumber = (n: Num, dp = 2): string =>
  toNum(n).toLocaleString("en-GB", { maximumFractionDigits: dp });
