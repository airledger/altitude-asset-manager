// Card payments with Stripe Connect (part 2). Each business connects its own Stripe account, so customers pay
// the business directly and Air Ledger never holds the money. Deployed without the gateway's sign-in check,
// because customers paying an invoice aren't signed in and Stripe posts its events here; owner actions check the
// caller's sign-in themselves.
//
// POST { action: "invoice", token }                    → what the pay page shows
// POST { action: "checkout", token, returnTo }         → { url } of Stripe's checkout for what's still owed
// POST { action: "connect", orgId, returnTo }  owner   → { url } of Stripe's set-up pages (makes the account first)
// POST { action: "status", orgId }             owner   → asks Stripe whether the account can take payments yet
// POST { action: "disconnect", orgId }         owner
// POST with a Stripe-Signature header                  → Stripe's events: checkout.session.completed, account.updated
//
// Secrets: STRIPE_SECRET_KEY (Air Ledger's platform key), STRIPE_WEBHOOK_SECRET (signing secret of the webhook
// for events on connected accounts, pointed at this function).
import { adminClient, caller } from "../_shared/caller.ts";
import { appUrl, json, serve, UUID } from "../_shared/http.ts";
import { pence } from "../_shared/money.ts";
import { checkoutKey, nextStep, Problem, type Checkout, type Session, stripe, StripeProblem, verifySignature } from "./stripe.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const admin = adminClient();

// ---------- paying an invoice ----------

type PayInfo = {
  invoice_id: string;
  org_id: string;
  number: string;
  business: string;
  client: string;
  gross: number;
  paid: number;
  due: number;
  stripe_account: string | null;
  can_pay: boolean;
};

async function payInfo(token: string): Promise<PayInfo | null> {
  if (!UUID.test(token)) return null;
  const { data, error } = await admin.rpc("invoice_for_payment", { p_token: token });
  if (error) throw new Error(error.message);
  const r = (data as PayInfo[] | null)?.[0];
  return r ? { ...r, gross: Number(r.gross), paid: Number(r.paid), due: Number(r.due) } : null;
}


/**
 * One open checkout per invoice (Codex review must-fix 2): opening the pay link again, in another tab or from the
 * email, gives the same checkout, and Stripe only lets a checkout be paid once. If what's owed has changed, the
 * old one is closed at Stripe first. A checkout that's been paid but not recorded yet stops a new one.
 */
async function checkout(token: string, returnTo: string) {
  const p = await payInfo(token);
  if (!p) throw new Problem("This pay link isn't valid. Ask the business for a new one.");
  if (p.due <= 0) throw new Problem("This invoice is already paid. Thank you.");
  if (!p.can_pay || !p.stripe_account) throw new Problem(`${p.business} isn't taking card payments yet.`);
  const due = Math.round(p.due * 100);

  const { data: open, error: openError } = await admin
    .from("invoice_checkouts")
    .select("session_id, url, amount_pence, stripe_account")
    .eq("invoice_id", p.invoice_id)
    .maybeSingle();
  if (openError) throw openError;
  const prev = open as Checkout | null;
  if (prev) {
    // If Stripe can't say, nothing new is made (it could leave two to pay), unless the business has since
    // connected a different Stripe account, whose old checkouts may no longer be readable.
    const sameAccount = prev.stripe_account === p.stripe_account;
    const s = await stripe<Session>("GET", `checkout/sessions/${encodeURIComponent(prev.session_id)}`, undefined, {
      account: prev.stripe_account,
    }).catch((e) => {
      if (sameAccount) throw e;
      return null;
    });
    const next = nextStep(s, prev, due, p.stripe_account);
    if (next === "paid") throw new Problem(`${p.business} has just been paid for this invoice. Thank you.`);
    if (next === "reuse" && s?.url) return s.url;
    if (next === "replace") {
      // Owed a different amount now: close this one so it can't be paid as well as the new one.
      await stripe("POST", `checkout/sessions/${encodeURIComponent(prev.session_id)}/expire`, {}, { account: prev.stripe_account });
    }
  }

  const session = await stripe<Session>(
    "POST",
    "checkout/sessions",
    {
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "gbp",
            unit_amount: due,
            product_data: { name: `Invoice ${p.number} from ${p.business}` },
          },
        },
      ],
      client_reference_id: p.invoice_id,
      metadata: { invoice_id: p.invoice_id, org_id: p.org_id, number: p.number },
      payment_intent_data: { description: `Invoice ${p.number}`, metadata: { invoice_id: p.invoice_id } },
      success_url: `${returnTo}/?paid=${token}`,
      cancel_url: `${returnTo}/?pay=${token}`,
    },
    // Two pay pages opened at the same moment get the same checkout back from Stripe, not one each.
    { account: p.stripe_account, idempotencyKey: checkoutKey(p.invoice_id, due, p.paid, prev?.session_id) },
  );
  const { error } = await admin.from("invoice_checkouts").upsert(
    {
      invoice_id: p.invoice_id,
      org_id: p.org_id,
      stripe_account: p.stripe_account,
      session_id: session.id,
      url: session.url ?? "",
      amount_pence: due,
      created_at: new Date().toISOString(),
    },
    { onConflict: "invoice_id" },
  );
  if (error) throw error;
  if (!session.url) throw new Error("Stripe gave no checkout address");
  return session.url;
}

// ---------- Stripe's events ----------

type StripeEvent = { type: string; account?: string; data: { object: Record<string, unknown> } };

async function handleEvent(e: StripeEvent) {
  const o = e.data.object;
  if (e.type === "checkout.session.completed" || e.type === "checkout.session.async_payment_succeeded") {
    if (o.payment_status !== "paid") return "not paid yet";
    const meta = (o.metadata ?? {}) as Record<string, string>;
    if (!UUID.test(meta.invoice_id ?? "")) return "not ours";
    // Only count it against an invoice of the business whose Stripe account took the payment.
    // A business that has since disconnected still counts: the checkout may have been opened before that.
    const { data: inv, error: invError } = await admin.from("invoices").select("org_id").eq("id", meta.invoice_id).maybeSingle();
    const { data: acct, error: acctError } = await admin
      .from("payment_accounts")
      .select("org_id")
      .eq("stripe_account", e.account ?? "")
      .maybeSingle();
    if (invError || acctError) throw invError ?? acctError; // Stripe tries again later.
    if (!inv || !acct || inv.org_id !== acct.org_id) {
      // Money was taken but nothing here matches it: someone has to look.
      console.error("Payment not recorded: account mismatch", { invoice: meta.invoice_id, session: o.id, account: e.account });
      return "account mismatch";
    }
    const { error } = await admin.rpc("record_card_payment", {
      p_invoice: meta.invoice_id,
      p_session: String(o.id),
      p_amount: Number(o.amount_total ?? 0) / 100,
      p_currency: String(o.currency ?? "gbp"),
    });
    if (error) throw new Error(error.message);
    return "recorded";
  }
  if (e.type === "account.updated") {
    const { error } = await admin
      .from("payment_accounts")
      .update({
        charges_enabled: !!o.charges_enabled,
        details_submitted: !!o.details_submitted,
        updated_at: new Date().toISOString(),
      })
      .eq("stripe_account", String(o.id));
    if (error) throw error;
    return "updated";
  }
  return "ignored";
}

// ---------- the business's Stripe account ----------

type Account = { id: string; charges_enabled: boolean; details_submitted: boolean };

async function connect(orgId: string, userId: string, email: string, returnTo: string) {
  const { data: row, error: readError } = await admin
    .from("payment_accounts")
    .select("stripe_account, disconnected_at")
    .eq("org_id", orgId)
    .maybeSingle();
  if (readError) throw readError;
  let account = row?.stripe_account;
  if (!account) {
    const { data: org } = await admin.from("orgs").select("name").eq("id", orgId).maybeSingle();
    // Pressing Connect twice quickly gets the same account back from Stripe, not a second one.
    const made = await stripe<Account>(
      "POST",
      "accounts",
      {
        type: "standard",
        country: "GB",
        email: email || undefined,
        business_profile: { name: org?.name || undefined },
        metadata: { org_id: orgId },
      },
      { idempotencyKey: `connect-${orgId}-${userId}` },
    );
    account = made.id;
    const { error } = await admin
      .from("payment_accounts")
      .upsert({ org_id: orgId, stripe_account: account, connected_by: userId }, { onConflict: "org_id" });
    if (error) throw error;
  } else if (row?.disconnected_at) {
    // Connecting again uses the account they already have.
    const { error } = await admin
      .from("payment_accounts")
      .update({ disconnected_at: null, connected_by: userId, updated_at: new Date().toISOString() })
      .eq("org_id", orgId);
    if (error) throw error;
  }
  const link = await stripe<{ url: string }>("POST", "account_links", {
    account,
    type: "account_onboarding",
    refresh_url: `${returnTo}/?stripe=retry#/pricing`,
    return_url: `${returnTo}/?stripe=back#/pricing`,
  });
  return link.url;
}

async function refresh(orgId: string) {
  const { data: row, error: readError } = await admin
    .from("payment_accounts")
    .select("stripe_account")
    .eq("org_id", orgId)
    .is("disconnected_at", null)
    .maybeSingle();
  if (readError) throw readError;
  if (!row) return { connected: false, charges_enabled: false, details_submitted: false };
  const a = await stripe<Account>("GET", `accounts/${row.stripe_account}`);
  const { error } = await admin
    .from("payment_accounts")
    .update({ charges_enabled: a.charges_enabled, details_submitted: a.details_submitted, updated_at: new Date().toISOString() })
    .eq("org_id", orgId);
  if (error) throw error;
  return { connected: true, charges_enabled: a.charges_enabled, details_submitted: a.details_submitted };
}

// ---------- requests ----------

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  // Stripe's events.
  const signature = req.headers.get("Stripe-Signature");
  if (signature) {
    const body = await req.text();
    const secret = env("STRIPE_WEBHOOK_SECRET");
    if (!secret || !(await verifySignature(body, signature, secret))) return json({ error: "Bad signature" }, 400);
    try {
      return json({ ok: true, result: await handleEvent(JSON.parse(body) as StripeEvent) });
    } catch (e) {
      console.error(e);
      // Stripe tries again later.
      return json({ error: "Couldn't record it" }, 500);
    }
  }

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  const returnTo = String(b.returnTo ?? "").replace(/\/+$/, "");
  try {
    // ---------- customers paying (not signed in) ----------
    if (b.action === "invoice") {
      const p = await payInfo(String(b.token ?? ""));
      if (!p) return json({ error: "This pay link isn't valid. Ask the business for a new one." }, 404);
      return json({
        number: p.number,
        business: p.business,
        client: p.client,
        total: p.gross,
        paid: p.paid,
        due: p.due,
        canPay: p.can_pay,
      });
    }
    if (b.action === "checkout") {
      if (!appUrl(returnTo)) return json({ error: "Bad request" }, 400);
      try {
        return json({ url: await checkout(String(b.token ?? ""), returnTo) });
      } catch (e) {
        if (!(e instanceof StripeProblem)) throw e;
        console.error("Checkout refused", e.message);
        return json({ error: "Card payment isn't available right now. Try again later, or ask the business how to pay." }, 502);
      }
    }

    // ---------- the business (owners) ----------
    const { user } = await caller(req);
    if (!user) return json({ error: "Please sign in again" }, 401);
    const orgId = String(b.orgId ?? "");
    if (!UUID.test(orgId)) return json({ error: "Bad request" }, 400);
    const { data: m } = await admin
      .from("members")
      .select("role")
      .eq("org_id", orgId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (m?.role !== "owner") return json({ error: "Only business owners can set up card payments." }, 403);

    switch (b.action) {
      case "connect":
        if (!appUrl(returnTo)) return json({ error: "Bad request" }, 400);
        return json({ url: await connect(orgId, user.id, user.email ?? "", returnTo) });
      case "status":
        return json(await refresh(orgId));
      case "disconnect": {
        // Kept, not deleted, so a checkout opened before now can still be matched to its invoice when it's paid.
        const now = new Date().toISOString();
        const { error } = await admin
          .from("payment_accounts")
          .update({ disconnected_at: now, updated_at: now })
          .eq("org_id", orgId);
        if (error) throw error;
        return json({ ok: true });
      }
      default:
        return json({ error: "Bad request" }, 400);
    }
  } catch (e) {
    if (e instanceof Problem) return json({ error: e.message }, 400);
    console.error(e);
    return json({ error: "Something went wrong. Try again." }, 500);
  }
});
