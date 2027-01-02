// Talking to Stripe: its form encoding, its API, and checking that an event really came from it.
const env = (k: string) => Deno.env.get(k) ?? "";

/** A reason that can be shown to the person as it is. */
export class Problem extends Error {}
/** Stripe's own reason: for the business's owner, never for a customer paying. */
export class StripeProblem extends Problem {}

/** Stripe's form encoding: { a: { b: 1 } } → a[b]=1. */
export function form(o: Record<string, unknown>, prefix = "", out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === "object" ? form(x, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(x))));
    else if (typeof v === "object") form(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}

/** `idempotencyKey`: Stripe answers a repeat with the first result instead of doing it twice. */
export async function stripe<T>(method: "GET" | "POST", path: string, body?: Record<string, unknown>, opts: { account?: string; idempotencyKey?: string } = {}) {
  const key = env("STRIPE_SECRET_KEY");
  if (!key) throw new Problem("Card payments aren't set up yet (STRIPE_SECRET_KEY missing).");
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
      ...(opts.account ? { "Stripe-Account": opts.account } : {}),
      ...(opts.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}),
    },
    body: body ? form(body) : undefined,
  });
  const b = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const e = (b.error ?? {}) as { message?: string };
    throw new StripeProblem(`Stripe: ${e.message ?? `error ${res.status}`}`);
  }
  return b as T;
}

/**
 * The idempotency key for making an invoice's checkout: the same while nothing about it has changed (same amount
 * owed, same amount paid, same checkout replaced), so pay pages opened together share one checkout.
 */
export const checkoutKey = (invoice: string, duePence: number, paid: number, replacing?: string) =>
  `checkout:${invoice}:${duePence}:${Math.round(paid * 100)}:${replacing ?? "first"}`;

export type Session = { id: string; url: string | null; status: "open" | "complete" | "expired"; amount_total: number | null };
export type Checkout = { session_id: string; url: string; amount_pence: number; stripe_account: string };

/**
 * What to do with an invoice's earlier checkout (null: Stripe couldn't say): "paid" (paid, not recorded yet, so no
 * new one), "reuse" (still open for the same amount to the same account), "replace" (open for another amount or
 * account: close it first) or "new" (expired or unknown).
 */
export function nextStep(s: Session | null, prev: Checkout, duePence: number, account: string) {
  if (s?.status === "complete") return "paid";
  if (s?.status !== "open") return "new";
  return s.url && prev.amount_pence === duePence && prev.stripe_account === account ? "reuse" : "replace";
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** Checks Stripe's signature on an event (and that it's recent), as Stripe's own libraries do. */
export async function verifySignature(body: string, header: string, secret: string, now = Date.now()) {
  const parts = header.split(",").map((p) => p.split("=") as [string, string]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !sigs.length || Math.abs(now / 1000 - t) > 300) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const want = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`)));
  return sigs.some((s) => s.length === want.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ want.charCodeAt(i)), 0) === 0);
}
