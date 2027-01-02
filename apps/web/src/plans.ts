// Paid plans: the plans, a business's own plan (trial, limits, Direct Debit), and Air Ledger Ltd's view of
// every business with who to bill each month (as a Xero import, collected by Adfin Direct Debit).
import { toCsv, type Cell } from "@airledger/domain";
import type { Db, Row } from "./supabase";
import { changed, fail, rows } from "./db";

/**
 * `assets`: null: unlimited.
 */
export type Plan = Pick<
  Row<"plans">,
  | "code"
  | "name"
  | "monthly"
  | "yearly"
  | "engineers"
  | "assets"
  | "extra_engineer"
  | "blurb"
  | "sort"
  | "active"
  | "features"
>;
export type PlanStatus = "trial" | "active" | "past_due" | "cancelled" | "free";
export type DdStatus = "none" | "requested" | "active" | "failed" | "cancelled";
export type OrgPlan = Pick<
  Row<"org_plans">,
  | "org_id"
  | "plan"
  | "billing"
  | "status"
  | "trial_ends"
  | "extra_engineers"
  | "billing_name"
  | "billing_email"
  | "chosen_at"
  | "dd_status"
  | "dd_ref"
  | "paid_until"
>;
export type PlatformSettings = Pick<
  Row<"platform">,
  | "require_invite"
  | "dd_setup_url"
  | "vat_registered"
  | "trial_days"
  | "founding_open"
  | "founding_plan"
  | "founding_monthly"
  | "founding_months"
  | "founding_places"
>;
/** The founding offer as a business sees it (my_founding): its place, if any, and how many are left. */
export type Founding = {
  place: number | null;
  /** The day the founding price stops (the normal price from then on). */
  ends: string | null;
  /** What the next bill comes to. */
  amount_now: number | null;
  places_left: number;
  open: boolean;
  plan: string;
  monthly: number;
  months: number;
  places: number;
};
/** One business in the platform list: its org_plans row plus counts, as platform_businesses() returns it. */
export type PlatformBusiness = OrgPlan & {
  name: string;
  created_at: string;
  owner_email: string | null;
  plan_name: string;
  engineers: number;
  subcontractors: number;
  assets: number;
  /** The next bill (the founding price while it lasts). */
  amount: number;
  /** Without the founding offer. */
  normal_amount: number;
  /** The founding price with extra engineers, when the offer applies to this plan; null otherwise. */
  founding_amount: number | null;
  founding_place: number | null;
  founding_starts: string | null;
  founding_ends: string | null;
};

/** What only some plans include (plans.features). Everything else is on every plan. */
export type Feature = "contracts" | "portal" | "accounts_sync" | "subcontractors";
export const FEATURES: Record<Feature, { name: string; are: "is" | "are"; kept: string }> = {
  contracts: {
    name: "Contracts",
    are: "are",
    kept: "Contracts you have stay and are billed to their end, but aren't renewed and no more visits are booked.",
  },
  portal: {
    name: "The customer portal",
    are: "is",
    kept: "Customers already in the portal can still see their records, but can't ask for visits, and you can't invite more.",
  },
  accounts_sync: {
    name: "The live link to Xero or QuickBooks",
    are: "is",
    kept: "Invoices stop going across by themselves. You can still export them as a CSV.",
  },
  subcontractors: {
    name: "Subcontractors",
    are: "are",
    kept: "Subcontractors you have keep the jobs they've been sent, but can't be sent more.",
  },
};
const FEATURE_LIST = Object.keys(FEATURES) as Feature[];

/** Whether a business has a feature, as plan_has() in the database decides it. Yes if the plan isn't known. */
export function planHas(
  mine: Pick<OrgPlan, "plan" | "status"> | null,
  list: Pick<Plan, "code" | "features">[],
  feature: Feature,
): boolean {
  const plan = list.find((x) => x.code === mine?.plan);
  // A copy of the plans saved on the phone before this was added has no list: the database decides then.
  return !mine || !plan?.features || mine.status === "free" || plan.features.includes(feature);
}

/** "Contracts are on the Pro and Complete plans." */
export function whichPlans(list: Pick<Plan, "name" | "active" | "features">[], feature: Feature): string {
  const names = list.filter((x) => x.active && x.features.includes(feature)).map((x) => x.name);
  const f = FEATURES[feature];
  return `${f.name} ${f.are} on ${names.length ? `the ${names.join(" and ")} plan${names.length === 1 ? "" : "s"}` : "bigger plans"}.`;
}

/** What a plan includes of these, in order. */
export const planFeatures = (p: Pick<Plan, "features">) => FEATURE_LIST.filter((f) => p.features.includes(f));

/** What moving from one plan to another loses. */
export const lostFeatures = (from: Pick<Plan, "features">, to: Pick<Plan, "features">) =>
  planFeatures(from).filter((f) => !to.features.includes(f));

export const STATUS_LABEL: Record<PlanStatus, string> = {
  trial: "Free trial",
  active: "Paying",
  past_due: "Payment failed",
  cancelled: "Cancelled",
  free: "Free",
};
export const DD_LABEL: Record<DdStatus, string> = {
  none: "Not set up",
  requested: "Set up, waiting for Air Ledger to confirm",
  active: "Direct Debit active",
  failed: "Direct Debit failed",
  cancelled: "Direct Debit cancelled",
};

const day = 86_400_000;
const pounds = (n: number) =>
  `£${n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** What it costs: the plan plus extra engineers, monthly or for the year. */
export function price(
  p: Pick<Plan, "monthly" | "yearly" | "extra_engineer">,
  billing: "monthly" | "yearly",
  extra = 0,
) {
  return billing === "yearly"
    ? p.yearly + extra * p.extra_engineer * 12
    : p.monthly + extra * p.extra_engineer;
}
export const priceText = (n: number, billing: "monthly" | "yearly") =>
  `${pounds(n)} ${billing === "yearly" ? "a year" : "a month"}`;

/** Whether the business can add new work, and what to tell them. */
export function planState(o: Pick<OrgPlan, "status" | "trial_ends" | "dd_status">, today: string) {
  const left = Math.round((Date.parse(o.trial_ends) - Date.parse(today)) / day);
  const live =
    o.status === "free" ||
    o.status === "active" ||
    o.status === "past_due" ||
    (o.status === "trial" && left >= 0);
  const message =
    o.status === "trial"
      ? left < 0
        ? "Your free trial has ended. Choose a plan and set up the Direct Debit to keep adding work. Everything you've added is still here."
        : left === 0
          ? "Your free trial ends today."
          : `Your free trial has ${left} day${left === 1 ? "" : "s"} left.`
      : o.status === "cancelled"
        ? "Your plan is cancelled. You can still see and download everything, but not add new work. Choose a plan to start again."
        : o.status === "past_due"
          ? "Your last payment didn't go through. Check the Direct Debit with your bank, or contact Air Ledger."
          : "";
  return { live, daysLeft: o.status === "trial" ? left : null, message };
}

const day1 = (month: string) => `${month}-01`;

const monthsBetween = (from: string, to: string) => {
  const [fy = 0, fm = 0, fd = 0] = from.split("-").map(Number);
  const [ty = 0, tm = 0, td = 0] = to.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
};

/**
 * What a bill dated `on` (yyyy-mm-dd) comes to, and which founding month it is (null if the founding price
 * doesn't apply). After the founding months the normal price applies by itself.
 */
export function billFor(
  r: PlatformBusiness,
  on: string,
): { amount: number; foundingMonth: [number, number] | null } {
  if (r.founding_amount == null || !r.founding_ends || on >= r.founding_ends)
    return { amount: Number(r.normal_amount ?? r.amount), foundingMonth: null };
  const from = r.founding_starts ?? r.trial_ends;
  return {
    amount: Number(r.founding_amount),
    foundingMonth: [Math.max(1, monthsBetween(from, on) + 1), monthsBetween(from, r.founding_ends)],
  };
}

/** A trial becomes a paying plan if they've picked one and set up the Direct Debit. */
const joining = (r: PlatformBusiness) =>
  r.status === "trial" && !!r.chosen_at && (r.dd_status === "requested" || r.dd_status === "active");

/**
 * Who to bill this month: paying businesses, monthly ones every month, yearly ones when they're due, and trials
 * that end this month and carry on.
 */
export function dueThisMonth(rows: PlatformBusiness[], month: string): PlatformBusiness[] {
  const end = `${month}-31`;
  return rows.filter(
    (r) =>
      (r.status === "active" ||
        r.status === "past_due" ||
        (joining(r) && r.trial_ends >= day1(month) && r.trial_ends <= end)) &&
      r.dd_status !== "cancelled" &&
      (r.billing === "monthly" || !r.paid_until || r.paid_until <= end),
  );
}

/** This month's invoices as a Xero sales invoice import, one per business. */
export function billingCsv(rows: PlatformBusiness[], month: string, vat: boolean): string {
  const [y = "", m = ""] = month.split("-");
  const header = [
    "*ContactName",
    "EmailAddress",
    "*InvoiceNumber",
    "Reference",
    "*InvoiceDate",
    "*DueDate",
    "*Description",
    "*Quantity",
    "*UnitAmount",
    "*AccountCode",
    "*TaxType",
    "Currency",
  ];
  const out: Cell[][] = [header];
  rows.forEach((r) => {
    // A trial's first invoice is dated the day it ends, not before.
    const iso = r.status === "trial" ? r.trial_ends : day1(month);
    const date = iso.split("-").reverse().join("/");
    const bill = billFor(r, iso);
    const founding = bill.foundingMonth
      ? `, founding price (month ${bill.foundingMonth[0]} of ${bill.foundingMonth[1]})`
      : "";
    const what = `Air Ledger ${r.plan_name} plan${founding}, ${r.billing === "yearly" ? "12 months" : new Date(`${month}-01T12:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}${r.extra_engineers ? `, with ${r.extra_engineers} extra engineer${r.extra_engineers === 1 ? "" : "s"}` : ""}`;
    out.push([
      r.billing_name || r.name,
      r.billing_email || r.owner_email || "",
      // From the business's own id, so making the file again gives everyone the same number.
      `AL-${y}${m}-${r.org_id.slice(0, 8).toUpperCase()}`,
      r.dd_ref ? `Direct Debit ${r.dd_ref}` : "Direct Debit",
      date,
      date,
      what,
      1,
      bill.amount.toFixed(2),
      "200",
      vat ? "20% (VAT on Income)" : "No VAT",
      "GBP",
    ]);
  });
  return toCsv(out);
}

const ORG_PLAN =
  "org_id, plan, billing, status, trial_ends, extra_engineers, billing_name, billing_email, chosen_at, dd_status, dd_ref, paid_until";

export function plansApi(sb: Db) {
  return {
    async plans(): Promise<Plan[]> {
      return rows(await sb.from("plans").select("*").order("sort"));
    },
    /** The business's plan; null if it can't be read (an engineer's view of an older database). */
    async mine(orgId: string): Promise<OrgPlan | null> {
      const { data, error } = await sb.from("org_plans").select(ORG_PLAN).eq("org_id", orgId).maybeSingle();
      fail(error);
      return data ?? null;
    },
    async choose(
      orgId: string,
      c: { plan: string; billing: "monthly" | "yearly"; extra: number; name: string; email: string },
    ) {
      const { error } = await sb.rpc("choose_plan", {
        p_org: orgId,
        p_plan: c.plan,
        p_billing: c.billing,
        p_extra: c.extra,
        p_name: c.name,
        p_email: c.email,
      });
      fail(error);
    },
    /** The founding offer: this business's place, if it has one, and how many are left. */
    async founding(orgId: string): Promise<Founding | null> {
      const { data, error } = await sb.rpc("my_founding", { p_org: orgId });
      // A database from before the offer: nothing to show.
      if (error?.code === "PGRST202") return null;
      fail(error);
      const f = (data ?? [])[0];
      return f
        ? {
            ...f,
            amount_now: f.amount_now == null ? null : Number(f.amount_now),
            monthly: Number(f.monthly),
          }
        : null;
    },
    async ddRequested(orgId: string) {
      const { error } = await sb.rpc("dd_requested", { p_org: orgId });
      fail(error);
    },
    async cancel(orgId: string) {
      const { error } = await sb.rpc("cancel_plan", { p_org: orgId });
      fail(error);
    },
    async settings(): Promise<PlatformSettings> {
      const { data, error } = await sb
        .from("platform")
        .select(
          "require_invite, dd_setup_url, vat_registered, trial_days, founding_open, founding_plan, founding_monthly, founding_months, founding_places",
        )
        .maybeSingle();
      fail(error);
      return (
        data ?? {
          require_invite: true,
          dd_setup_url: "",
          vat_registered: false,
          trial_days: 30,
          founding_open: false,
          founding_plan: "pro",
          founding_monthly: 30,
          founding_months: 12,
          founding_places: 50,
        }
      );
    },
    // ---------- Air Ledger Ltd only ----------
    async isAdmin(): Promise<boolean> {
      const { data, error } = await sb.from("platform_admins").select("user_id").limit(1);
      if (error) return false;
      return (data ?? []).length > 0;
    },
    async businesses(): Promise<PlatformBusiness[]> {
      // The generator types every column a function returns as never null and its text as plain text; this list
      // is org_plans columns (nullable, check-constrained, as in OrgPlan) plus counts.
      return rows(await sb.rpc("platform_businesses")) as unknown as PlatformBusiness[];
    },
    async setPlan(
      orgId: string,
      patch: Partial<
        Pick<
          OrgPlan,
          | "plan"
          | "billing"
          | "status"
          | "trial_ends"
          | "extra_engineers"
          | "dd_status"
          | "dd_ref"
          | "paid_until"
        >
      > & { founding?: boolean },
    ) {
      const { error } = await sb.rpc("platform_set_plan", { p_org: orgId, p: patch });
      fail(error);
    },
    async saveSettings(s: PlatformSettings) {
      changed(await sb.from("platform").update(s).eq("id", true).select("id"));
    },
    async savePlan(p: Plan) {
      const { code, ...rest } = p;
      changed(await sb.from("plans").update(rest).eq("code", code).select("code"));
    },
    /** An invite code for a new business, while sign-up is invite-only. */
    async businessInvite(email: string): Promise<string> {
      const { data, error } = await sb.rpc("create_invite", { p_org: null, p_email: email || null });
      fail(error);
      return String(data);
    },
  };
}

export type PlansApi = ReturnType<typeof plansApi>;
