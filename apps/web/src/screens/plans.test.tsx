import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Capacitor } from "@capacitor/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import {
  billFor,
  billingCsv,
  dueThisMonth,
  planHas,
  planState,
  price,
  whichPlans,
  type OrgPlan,
  type PlatformBusiness,
} from "../plans";
import { fakeSupabase } from "../test/fakeSupabase";

const olivia = { id: "u-olivia", email: "olivia@a.test" };
const member = (role: string) => ({
  role,
  orgs: { id: "org-a", name: "Business A", slug: "a", logo_url: null },
});
const PLANS = [
  {
    code: "starter",
    name: "Starter",
    monthly: 30,
    yearly: 300,
    engineers: 2,
    assets: 250,
    extra_engineer: 8,
    blurb: "",
    sort: 1,
    active: true,
    features: [],
  },
  {
    code: "pro",
    name: "Pro",
    monthly: 50,
    yearly: 500,
    engineers: 5,
    assets: 1000,
    extra_engineer: 8,
    blurb: "",
    sort: 2,
    active: true,
    features: ["contracts", "portal"],
  },
  {
    code: "complete",
    name: "Complete",
    monthly: 75,
    yearly: 750,
    engineers: 10,
    assets: null,
    extra_engineer: 8,
    blurb: "",
    sort: 3,
    active: true,
    features: ["contracts", "portal", "accounts_sync", "subcontractors"],
  },
];
const plan = (x: Partial<OrgPlan> = {}): OrgPlan => ({
  org_id: "org-a",
  plan: "complete",
  billing: "monthly",
  status: "trial",
  trial_ends: "2026-12-08",
  extra_engineers: 0,
  billing_name: "",
  billing_email: "",
  chosen_at: null,
  dd_status: "none",
  dd_ref: "",
  paid_until: null,
  ...x,
});
const iso = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

function app(role: string, tables: Record<string, unknown[]> = {}, rpc: Record<string, unknown> = {}) {
  const fake = fakeSupabase({
    signedInAs: olivia,
    rpc,
    tables: {
      members: [member(role)],
      plans: PLANS,
      org_plans: [plan({ trial_ends: iso(10) })],
      platform: [
        {
          require_invite: true,
          dd_setup_url: "https://pay.adfin.example/airledger",
          vat_registered: false,
          trial_days: 30,
        },
      ],
      platform_admins: [],
      ...tables,
    },
  });
  render(<App client={fake.client} />);
  return fake;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.location.hash = "";
});

describe("plan rules", () => {
  it("prices plans with extra engineers, monthly or yearly", () => {
    const starter = PLANS[0] as (typeof PLANS)[number];
    expect(price(starter, "monthly", 2)).toBe(46);
    expect(price(starter, "yearly", 1)).toBe(396);
  });

  it("bills the founding price for the first 12 months of paying, then the normal price by itself", () => {
    const r = {
      ...plan({ status: "active", plan: "pro", chosen_at: "2027-01-02T00:00:00Z", dd_status: "active" }),
      name: "Founder Ltd",
      created_at: "2027-01-02T00:00:00Z",
      owner_email: "f@f.test",
      plan_name: "Pro",
      engineers: 3,
      subcontractors: 0,
      assets: 0,
      amount: 30,
      normal_amount: 50,
      founding_amount: 30,
      founding_place: 7,
      trial_ends: "2027-02-01",
      founding_starts: "2027-02-01",
      founding_ends: "2028-02-01",
    } satisfies PlatformBusiness;
    expect(billFor(r, "2027-02-01")).toEqual({ amount: 30, foundingMonth: [1, 12] });
    expect(billFor(r, "2028-01-01")).toEqual({ amount: 30, foundingMonth: [12, 12] });
    expect(billFor(r, "2028-02-01")).toEqual({ amount: 50, foundingMonth: null });
    expect(billingCsv([r], "2027-06", false)).toContain(
      '"Air Ledger Pro plan, founding price (month 5 of 12), June 2027",1,30.00',
    );
    expect(billingCsv([r], "2028-03", false)).toContain('"Air Ledger Pro plan, March 2028",1,50.00');
  });

  it("says how long the trial has left, and stops new work once it's ended", () => {
    expect(planState(plan({ trial_ends: "2026-11-30" }), "2026-11-24")).toMatchObject({
      live: true,
      daysLeft: 6,
    });
    const ended = planState(plan({ trial_ends: "2026-11-23" }), "2026-11-24");
    expect(ended.live).toBe(false);
    expect(ended.message).toMatch(/trial has ended/);
    expect(planState(plan({ status: "free" }), "2030-01-01").live).toBe(true);
    expect(planState(plan({ status: "cancelled" }), "2026-11-24").live).toBe(false);
  });

  it("bills paying businesses each month, yearly ones when they're due, as a Xero import", () => {
    const b = (x: Partial<PlatformBusiness>): PlatformBusiness => ({
      ...plan({
        status: "active",
        plan: "starter",
        chosen_at: "2026-11-01T00:00:00Z",
        dd_status: "active",
        dd_ref: "ADF-1",
      }),
      name: "Cool Co",
      created_at: "2026-11-01T00:00:00Z",
      owner_email: "owner@cool.test",
      plan_name: "Starter",
      engineers: 2,
      subcontractors: 0,
      assets: 10,
      amount: 38,
      normal_amount: 38,
      founding_amount: null,
      founding_place: null,
      founding_starts: null,
      founding_ends: null,
      extra_engineers: 1,
      billing_name: "Cool Co Ltd",
      billing_email: "accounts@cool.test",
      ...x,
    });
    const rows = [
      b({}),
      b({ org_id: "o2", name: "Yearly paid", billing: "yearly", paid_until: "2027-06-30" }),
      b({ org_id: "o3", name: "Free one", status: "free" }),
      b({ org_id: "o4", name: "Trial ending", status: "trial", trial_ends: "2026-12-10" }),
      b({ org_id: "o5", name: "Never chose", status: "trial", trial_ends: "2026-12-10", chosen_at: null }),
      b({
        org_id: "o6",
        name: "No Direct Debit",
        status: "trial",
        trial_ends: "2026-12-10",
        dd_status: "none",
      }),
      b({ org_id: "o7", name: "Ended in September", status: "trial", trial_ends: "2026-09-10" }),
    ];
    const due = dueThisMonth(rows, "2026-12");
    expect(due.map((r) => r.name)).toEqual(["Cool Co", "Trial ending"]);
    const csv = billingCsv(due, "2026-12", false).split("\r\n");
    expect(csv[1]).toBe(
      'Cool Co Ltd,accounts@cool.test,AL-202612-ORG-A,Direct Debit ADF-1,01/12/2026,01/12/2026,"Air Ledger Starter plan, December 2026, with 1 extra engineer",1,38.00,200,No VAT,GBP',
    );
    // A trial's first invoice is dated the day it ends.
    expect(csv[2]).toContain(",AL-202612-O4,Direct Debit ADF-1,10/12/2026,10/12/2026,");
    // Made again without the first business, nobody's number moves.
    expect(billingCsv(due.slice(1), "2026-12", false).split("\r\n")[1]).toBe(csv[2]);
  });
});

describe("plan and billing", () => {
  it("an owner chooses a plan, then sets up the Direct Debit", async () => {
    window.location.hash = "#/plan";
    const fake = app("owner");
    const card = await screen.findByRole("region", { name: "Choose a plan" });
    fireEvent.click(within(card).getByRole("radio", { name: /Yearly/ }));
    fireEvent.click(within(card).getByLabelText(/Starter/));
    fireEvent.change(within(card).getByLabelText("Extra engineers (£8 a month each)"), {
      target: { value: "1" },
    });
    expect(within(card).getByText(/Total: £396 a year/)).toBeTruthy();
    fireEvent.change(within(card).getByLabelText("Name on the invoices"), {
      target: { value: "Business A Ltd" },
    });
    fireEvent.change(within(card).getByLabelText("Email invoices to"), {
      target: { value: "accounts@a.test" },
    });
    fireEvent.click(within(card).getByRole("button", { name: "Choose Starter" }));
    await waitFor(() => expect(fake.calls.some((c) => c.name === "choose_plan")).toBe(true));
    expect(fake.calls.find((c) => c.name === "choose_plan")?.args).toEqual({
      p_org: "org-a",
      p_plan: "starter",
      p_billing: "yearly",
      p_extra: 1,
      p_name: "Business A Ltd",
      p_email: "accounts@a.test",
    });
  });

  it("offers the founding price on Pro monthly, and shows a business its place", async () => {
    window.location.hash = "#/plan";
    const offer = {
      place: null,
      ends: null,
      amount_now: 75,
      places_left: 12,
      open: true,
      plan: "pro",
      monthly: 30,
      months: 12,
      places: 50,
    };
    app("owner", {}, { my_founding: [offer] });
    expect(
      await screen.findByText(/Founding offer: Pro at £30 a month for your first 12 months of paying/),
    ).toBeTruthy();
    expect(screen.getByText(/12 of 50 places left/)).toBeTruthy();
    const card = screen.getByRole("region", { name: "Choose a plan" });
    fireEvent.click(within(card).getByLabelText(/^Pro/));
    expect(within(card).getByText(/Total: £30 a month/)).toBeTruthy();
    fireEvent.click(within(card).getByRole("radio", { name: /Yearly/ }));
    expect(within(card).getByText(/The founding price is for paying monthly/)).toBeTruthy();
    cleanup();
    app(
      "owner",
      { org_plans: [plan({ plan: "pro", chosen_at: "2027-01-02T00:00:00Z", trial_ends: iso(10) })] },
      { my_founding: [{ ...offer, place: 7, ends: "2028-01-12", amount_now: 30, places_left: 11 }] },
    );
    expect(await screen.findByText(/You have founding place 7 of 50/)).toBeTruthy();
    expect(screen.getByText(/until 12 Jan 2028/)).toBeTruthy();
  });

  it("shows the Adfin link once a plan is chosen", async () => {
    window.location.hash = "#/plan";
    const fake = app("owner", {
      org_plans: [
        plan({
          trial_ends: iso(10),
          plan: "pro",
          chosen_at: "2026-11-24T10:00:00Z",
          billing_email: "a@a.test",
        }),
      ],
    });
    const dd = await screen.findByRole("region", { name: "Direct Debit" });
    expect(within(dd).getByRole("link", { name: "Set up the Direct Debit" }).getAttribute("href")).toBe(
      "https://pay.adfin.example/airledger",
    );
    fireEvent.click(within(dd).getByRole("button", { name: "I've finished on Adfin's page" }));
    await waitFor(() => expect(fake.calls.some((c) => c.name === "dd_requested")).toBe(true));
  });

  it("tells everyone when the trial has ended", async () => {
    window.location.hash = "#/jobs";
    app("member", { org_plans: [plan({ trial_ends: iso(-1) })] });
    expect(await screen.findByText(/Your free trial has ended/)).toBeTruthy();
    expect(screen.getByText(/Ask the business's owner to choose a plan/)).toBeTruthy();
  });
});

describe("what each plan includes", () => {
  const on = (code: string, status: OrgPlan["status"] = "active") => ({
    org_plans: [plan({ plan: code, status, chosen_at: "2026-11-24T10:00:00Z" })],
  });
  const sam = {
    id: "p-sam",
    user_id: null,
    name: "Sam",
    email: "sam@subs.test",
    phone: "",
    fgas_cert: "",
    active: true,
    sub: true,
    company: "",
  };
  const contract = {
    id: "k1",
    client_id: "c1",
    name: "Gold cover",
    start_date: "2026-01-01",
    end_date: "2026-12-31",
    visits_per_year: 2,
    visit_type: "Annual service",
    auto_renew: true,
    status: "active",
    notes: "",
    contract_systems: [],
    clients: { name: "Harbour Dental" },
  };
  const client = { id: "c1", name: "Harbour Dental", email: "pat@harbour.test" };

  it("follows the plan, except for free businesses and plans that aren't known", () => {
    const list = PLANS as Parameters<typeof planHas>[1];
    expect(planHas(plan({ plan: "starter" }), list, "contracts")).toBe(false);
    expect(planHas(plan({ plan: "pro" }), list, "contracts")).toBe(true);
    expect(planHas(plan({ plan: "pro" }), list, "subcontractors")).toBe(false);
    expect(planHas(plan({ plan: "complete" }), list, "accounts_sync")).toBe(true);
    expect(planHas(plan({ plan: "starter", status: "free" }), list, "contracts")).toBe(true);
    expect(planHas(null, list, "contracts")).toBe(true);
    expect(planHas(plan({ plan: "starter" }), [{ code: "starter" }] as typeof list, "contracts")).toBe(true);
    expect(whichPlans(PLANS, "portal")).toBe("The customer portal is on the Pro and Complete plans.");
    expect(whichPlans(PLANS, "subcontractors")).toBe("Subcontractors are on the Complete plan.");
  });

  it("Starter: a client's contract still shows, but there's no adding, renewing or inviting", async () => {
    window.location.hash = "#/client/c1";
    app("owner", { ...on("starter"), clients: [client], contracts: [contract] });
    const contracts = await screen.findByRole("region", { name: "Contracts" });
    expect(await within(contracts).findByText("Gold cover")).toBeTruthy();
    expect(await within(contracts).findByText(/Contracts are on the Pro and Complete plans/)).toBeTruthy();
    expect(within(contracts).getByRole("link", { name: "See plans" }).getAttribute("href")).toBe("#/plan");
    expect(within(contracts).queryByRole("button", { name: "Add contract" })).toBeNull();
    expect(within(contracts).queryByRole("button", { name: "Renew" })).toBeNull();
    expect(within(contracts).getByRole("button", { name: "Cancel contract" })).toBeTruthy();
    const portal = screen.getByRole("region", { name: "Customer portal" });
    expect(within(portal).getByText(/The customer portal is on the Pro and Complete plans/)).toBeTruthy();
    expect(within(portal).queryByRole("button", { name: "Invite to portal" })).toBeNull();
  });

  it("Pro: contracts and the portal are there", async () => {
    window.location.hash = "#/client/c1";
    const fake = app("owner", { ...on("pro"), clients: [client], contracts: [contract] });
    expect(await screen.findByRole("button", { name: "Invite to portal" })).toBeTruthy();
    await waitFor(() => expect(fake.calls.some((c) => c.name === "plans.select")).toBe(true));
    expect(screen.getByRole("button", { name: "Add contract" })).toBeTruthy();
    expect(screen.queryByText(/on the .* plans?\./)).toBeNull();
  });

  it("Pro: a Xero connection made before is kept, and invoices go by CSV", async () => {
    window.location.hash = "#/invoices";
    const connection = { system: "xero", tenant_name: "A Ltd", connected_at: "2026-11-01", last_error: "" };
    app(
      "owner",
      {
        ...on("pro"),
        invoices: [
          { id: "i1", number: "INV-1", status: "draft", date: "2026-12-01", vat_rate: 0, invoice_lines: [] },
        ],
      },
      { accounts_connection: [connection] },
    );
    expect(await screen.findByText(/live link to Xero or QuickBooks is on the Complete plan/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Export 1 to/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Send 1 to Xero/ })).toBeNull();
  });

  it("Pro: nobody new can be made a subcontractor, but one in the team can be changed", async () => {
    window.location.hash = "#/team";
    app("owner", { ...on("pro"), people: [sam] });
    const add = await screen.findByRole("form", { name: "Add an engineer" });
    expect(await within(add).findByText(/Subcontractors are on the Complete plan/)).toBeTruthy();
    expect(within(add).getByRole("checkbox", { name: /Subcontractor/ })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const edit = screen.getByRole("form", { name: "Edit Sam" });
    expect(within(edit).getByRole("checkbox", { name: /Subcontractor/ })).toMatchObject({
      checked: true,
      disabled: false,
    });
  });

  it("Pro: a job can't be booked to a subcontractor", async () => {
    window.location.hash = "#/job/new";
    app("owner", {
      ...on("pro"),
      people: [sam, { ...sam, id: "p-ed", name: "Ed", email: "ed@a.test", sub: false }],
    });
    expect(await screen.findByText(/Subcontractors are on the Complete plan/)).toBeTruthy();
    expect(screen.getByRole("option", { name: "Ed" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Sam/ })).toBeNull();
  });

  it("says what stops before moving to a smaller plan", async () => {
    window.location.hash = "#/plan";
    app("owner", on("complete"));
    const region = await screen.findByRole("region", { name: "Choose a plan" });
    expect(within(region).queryByText(/Nothing is deleted/)).toBeNull();
    fireEvent.click(within(region).getByRole("radio", { name: /^Pro/ }));
    expect(within(region).getByText(/Nothing is deleted/)).toBeTruthy();
    expect(within(region).getByText(/can't be sent more/)).toBeTruthy();
    expect(within(region).queryByText(/Contracts you have stay/)).toBeNull();
  });

  it("the phone apps say which plan has it, with no price and no link to buy", async () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    window.location.hash = "#/client/c1";
    app("owner", { ...on("starter"), clients: [client], contracts: [contract] });
    expect(await screen.findByText(/Contracts are on the Pro and Complete plans/)).toBeTruthy();
    expect(screen.getAllByText(/Your plan is managed on the Air Ledger website/).length).toBe(2);
    expect(screen.queryByRole("link", { name: "See plans" })).toBeNull();
    expect(document.body.textContent).not.toContain("£30");
    expect(document.body.textContent).not.toMatch(/£\d+ a (month|year)/);
  });
});

describe("Air Ledger's own page", () => {
  it("lists every business for an admin and changes one", async () => {
    window.location.hash = "#/platform";
    const fake = app(
      "owner",
      {
        platform_admins: [{ user_id: "u-olivia" }],
        org_plans: [plan({ status: "free" })],
      },
      {
        platform_businesses: [
          {
            ...plan({ status: "active", plan: "pro", dd_status: "active" }),
            name: "Cool Co",
            created_at: "2026-11-01T00:00:00Z",
            owner_email: "owner@cool.test",
            plan_name: "Pro",
            engineers: 3,
            subcontractors: 1,
            assets: 120,
            amount: 50,
          },
        ],
      },
    );
    expect(await screen.findByText("Cool Co")).toBeTruthy();
    expect(screen.getByText(/1 business · £50.00/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    const form = screen.getByRole("form", { name: "Change Cool Co" });
    fireEvent.change(within(form).getByLabelText("Status"), { target: { value: "past_due" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fake.calls.some((c) => c.name === "platform_set_plan")).toBe(true));
    expect(fake.calls.find((c) => c.name === "platform_set_plan")?.args).toMatchObject({
      p_org: "org-a",
      p: { status: "past_due", plan: "pro" },
    });
  });
});
