import { assertEquals } from "jsr:@std/assert@1";
import { checkoutKey, form, nextStep, stripe, verifySignature, type Checkout, type Session } from "./stripe.ts";

async function sign(body: string, t: number, secret: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`));
  return [...new Uint8Array(mac)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
const now = Date.parse("2026-12-22T10:00:00Z");
const t = now / 1000;

Deno.test("an event signed with our secret is accepted, also when Stripe sends several signatures", async () => {
  const good = await sign("{}", t, "whsec");
  assertEquals(await verifySignature("{}", `t=${t},v1=${good}`, "whsec", now), true);
  assertEquals(await verifySignature("{}", `t=${t},v1=${"0".repeat(64)},v1=${good}`, "whsec", now), true);
});

Deno.test("a changed body, another secret, an old event or a missing signature is refused", async () => {
  const good = await sign("{}", t, "whsec");
  assertEquals(await verifySignature('{"a":1}', `t=${t},v1=${good}`, "whsec", now), false);
  assertEquals(await verifySignature("{}", `t=${t},v1=${good}`, "other", now), false);
  assertEquals(await verifySignature("{}", `t=${t},v1=${good}`, "whsec", now + 301_000), false);
  assertEquals(await verifySignature("{}", `t=${t}`, "whsec", now), false);
  assertEquals(await verifySignature("{}", `t=${t},v0=${good}`, "whsec", now), false);
});

Deno.test("Stripe's form encoding", () => {
  assertEquals(decodeURIComponent(form({ a: { b: 1 }, list: [{ c: "x" }], skip: undefined }).toString()), "a[b]=1&list[0][c]=x");
});

Deno.test("a repeatable request carries its idempotency key and account", async () => {
  const real = globalThis.fetch;
  let sent = new Headers();
  globalThis.fetch = (_url, init) => {
    sent = new Headers(init?.headers);
    return Promise.resolve(Response.json({ id: "acct_1" }));
  };
  Deno.env.set("STRIPE_SECRET_KEY", "sk_test_x");
  try {
    await stripe("POST", "accounts", {}, { idempotencyKey: "connect-1", account: "acct_9" });
  } finally {
    globalThis.fetch = real;
    Deno.env.delete("STRIPE_SECRET_KEY");
  }
  assertEquals([sent.get("Idempotency-Key"), sent.get("Stripe-Account")], ["connect-1", "acct_9"]);
});

Deno.test("the pay link opened again gives the same checkout, never a second one to pay", () => {
  const prev: Checkout = { session_id: "cs_1", url: "https://pay/1", amount_pence: 12000, stripe_account: "acct_1" };
  const open: Session = { id: "cs_1", url: "https://pay/1", status: "open", amount_total: 12000 };
  assertEquals(nextStep(open, prev, 12000, "acct_1"), "reuse");
  // Paid but not recorded yet: no new checkout.
  assertEquals(nextStep({ ...open, status: "complete" }, prev, 12000, "acct_1"), "paid");
  // Owed less now (a part payment came in another way): the old one is closed first.
  assertEquals(nextStep(open, prev, 5000, "acct_1"), "replace");
  assertEquals(nextStep(open, prev, 12000, "acct_2"), "replace");
  assertEquals(nextStep({ ...open, status: "expired" }, prev, 12000, "acct_1"), "new");
  assertEquals(nextStep(null, prev, 12000, "acct_1"), "new");
});

Deno.test("pay pages opened together ask Stripe with the same key, so they share one checkout", () => {
  assertEquals(checkoutKey("inv", 12000, 0), checkoutKey("inv", 12000, 0));
  assertEquals(checkoutKey("inv", 12000, 0, "cs_1") === checkoutKey("inv", 12000, 0), false);
  assertEquals(checkoutKey("inv", 5000, 70) === checkoutKey("inv", 12000, 0), false);
});
