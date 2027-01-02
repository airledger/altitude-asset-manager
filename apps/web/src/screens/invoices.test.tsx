import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { invoicesApi } from "../data/invoices";
import { linesForJob, type PricingData } from "../billing";
import { fakeSupabase } from "../test/fakeSupabase";

const olivia = { id: "u-o", email: "olivia@a.test" };
const membership = (role: string) => ({
  role,
  orgs: { id: "org-a", name: "Business A", slug: "a", logo_url: null },
});
const system = {
  id: "s1",
  client_id: "c1",
  name: "Surgery",
  site_address: "12 High St",
  site_postcode: "BH1 1AA",
  install_date: "2025-03-01",
  commissioned_by: "",
  service_interval_months: null,
  warranty_years: null,
  refrigerant: "R32",
  gwp: null,
  factory_charge_kg: 1,
  added_charge_kg: 0,
  hermetic: false,
  leak_detection: false,
  access_notes: "",
  notes: "",
  inactive: false,
};
const client = {
  id: "c1",
  name: "Harbour Dental",
  contact_name: "Pat",
  phone: "",
  email: "pat@harbour.test",
  preferred_contact: "Email",
  billing_address: "1 Quay, Poole",
  postcode: "BH15 1AA",
  on_service_plan: false,
  reminders_opt_in: true,
  notes: "",
};
const unit = (id: string, role: "indoor" | "outdoor") => ({
  id,
  asset_no: 1,
  sticker_code: "AC-1",
  system_id: "s1",
  role,
  indoor_type: role === "indoor" ? "Wall" : null,
  manufacturer: "",
  model: "",
  serial: "",
  capacity_kw: null,
  location: "",
  filter_type: null,
  controller: null,
  condensate_pump: false,
  from_sticker: true,
  notes: "",
});
const units = [unit("u1", "indoor"), unit("u2", "indoor"), unit("u3", "outdoor")];
const job = {
  id: "j1",
  system_id: "s1",
  type: "Annual service",
  status: "completed",
  date: "2026-11-03",
  time: null,
  duration_hrs: 1,
  engineer: "Ed",
  engineer_id: null,
  notes: "",
  materials_ordered: false,
  completed_at: "2026-11-03T10:00:00Z",
  completion_notes: "",
  billing: "pending",
};
const record = {
  checks: [],
  leak: null,
  commissioning: null,
  ordered: [],
  used: [
    { material_id: "m1", name: "Coil cleaner", sku: "", supplier: "", qty: 2, raw_qty: null, extra: false },
  ],
  report: null,
};
const pricing: PricingData = {
  prices: {
    labourFirst: 95,
    labourAdditional: 30,
    labourHourly: 60,
    leakCheckCharge: 40,
    refrigerantPerKg: 80,
    calloutCharge: 85,
  },
  materials: [],
  materialPrices: [{ material_id: "m1", cost: 4, sell: 9.5, chargeable: true }],
  accounts: {} as never,
};
const invoice = {
  id: "i1",
  number: "1001",
  client_id: "c1",
  job_id: "j1",
  date: "2026-11-03",
  due_date: "2026-11-17",
  reference: "Annual service BH1 1AA",
  vat_rate: 0.2,
  status: "draft",
  exported_at: null,
  auto: true,
  invoice_lines: [
    { id: "l1", position: 0, description: "Annual service", qty: 1, unit_price: 95 },
    { id: "l2", position: 1, description: "Coil cleaner", qty: 2, unit_price: 9.5 },
  ],
  clients: { name: "Harbour Dental" },
  jobs: { id: "j1", type: "Annual service", date: "2026-11-03" },
};

function app(role: string, tables: Record<string, unknown[]> = {}, rpc: Record<string, unknown> = {}) {
  const fake = fakeSupabase({
    signedInAs: olivia,
    rpc: { create_invoice: "i-new", ...rpc },
    tables: {
      members: [membership(role)],
      org_settings: [{ accounts_app: "xero", vat_registered: true, payment_days: 14 }],
      invoice_counters: [{ prefix: "", next_number: 1002 }],
      price_list: [
        {
          labour_first: 95,
          labour_additional: 30,
          labour_hourly: 60,
          leak_check_charge: 40,
          refrigerant_per_kg: 80,
          callout_charge: 85,
        },
      ],
      material_prices: pricing.materialPrices,
      materials: [],
      systems: [system],
      clients: [client],
      units,
      jobs: [job],
      job_parts: record.used.map((u) => ({ ...u, list: "used" })),
      invoices: [invoice],
      ...tables,
    },
  });
  render(<App client={fake.client} />);
  return fake.calls;
}

beforeEach(() => {
  localStorage.clear();
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  window.location.hash = "";
});

describe("pricing a job", () => {
  const base = {
    job: job as never,
    record: record as never,
    system: system as never,
    client: client as never,
    billing: null,
    units: units as never,
    quote: null,
    pricing,
  };

  it("charges labour per unit and chargeable parts when out of contract", () => {
    expect(linesForJob(base)).toEqual([
      {
        desc: "Annual air conditioning service – Surgery, 12 High St BH1 1AA (first indoor unit + outdoor)",
        qty: 1,
        unit: 95,
      },
      { desc: "Additional indoor unit serviced", qty: 1, unit: 30 },
      { desc: "Coil cleaner", qty: 2, unit: 9.5 },
    ]);
  });

  it("covers the routine visit on a plan, and invoices it anyway when asked", () => {
    const plan = { ...base, client: { ...client, on_service_plan: true } as never };
    expect(linesForJob(plan)).toEqual([]);
    expect(linesForJob({ ...plan, ignorePlan: true })[0]?.unit).toBe(95);
    const perVisit = {
      ...plan,
      billing: {
        client_id: "c1",
        plan_price: 120,
        plan_billing: "visit" as const,
        accounts_name: "",
        sage_ref: "",
      },
    };
    expect(linesForJob(perVisit)).toEqual([
      {
        desc: "Annual air conditioning service (service plan) – Surgery, 12 High St BH1 1AA – 2 indoor units",
        qty: 1,
        unit: 120,
      },
    ]);
  });
});

describe("invoices", () => {
  it("drafts completed jobs when an owner opens Invoices, then lists them", async () => {
    window.location.hash = "#/invoices";
    const calls = app("owner");
    expect(await screen.findByText("1001 · Harbour Dental")).toBeTruthy();
    expect(screen.getByText("£136.80")).toBeTruthy();
    const draft = calls.find((c) => c.name === "create_invoice")?.args as Record<string, unknown>;
    expect(draft).toMatchObject({
      p_org: "org-a",
      p_client: "c1",
      p_job: "j1",
      p_date: "2026-11-03",
      p_due_date: "2026-11-17",
      p_vat: true,
      p_auto: true,
    });
    expect((draft.p_lines as unknown[]).length).toBe(3);
    expect(screen.getByText(/1 new draft invoice from completed jobs/)).toBeTruthy();
  });

  it("exports to the accounts software and marks them exported", async () => {
    window.location.hash = "#/invoices";
    const calls = app("owner", { jobs: [] });
    fireEvent.click(await screen.findByRole("button", { name: "Export 1 to Xero" }));
    await waitFor(() => expect(calls.some((c) => c.name === "invoices.update")).toBe(true));
    expect((calls.find((c) => c.name === "invoices.update")?.args as unknown[])[0]).toMatchObject({
      status: "exported",
    });
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it("edits the lines and saves them in one go", async () => {
    window.location.hash = "#/invoice/i1";
    const calls = app("owner", { jobs: [] });
    fireEvent.change(await screen.findByLabelText("Line 2 quantity"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Add a line" }));
    fireEvent.change(screen.getByLabelText("Line 3 description"), { target: { value: "Drain pump" } });
    fireEvent.change(screen.getByLabelText("Line 3 unit price"), { target: { value: "45" } });
    expect(screen.getByText("£202.20")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.some((c) => c.name === "save_invoice")).toBe(true));
    expect((calls.find((c) => c.name === "save_invoice")?.args as Record<string, unknown>).p_lines).toEqual([
      { desc: "Annual service", qty: 1, unit: 95 },
      { desc: "Coil cleaner", qty: 3, unit: 9.5 },
      { desc: "Drain pump", qty: 1, unit: 45 },
    ]);
  });

  it("won't drop a priced line that has no description", async () => {
    window.location.hash = "#/invoice/i1";
    const calls = app("owner", { jobs: [] });
    fireEvent.click(await screen.findByRole("button", { name: "Add a line" }));
    fireEvent.change(screen.getByLabelText("Line 3 unit price"), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Say what line 3 is for, or remove it.")).toBeTruthy();
    expect(calls.some((c) => c.name === "save_invoice")).toBe(false);
  });

  it("flags a mistyped quantity instead of saving it as 0", async () => {
    window.location.hash = "#/invoice/i1";
    const calls = app("owner", { jobs: [] });
    const qty = await screen.findByLabelText("Line 1 quantity");
    fireEvent.change(qty, { target: { value: "2x" } });
    expect(qty.getAttribute("aria-invalid")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Line 1's quantity \"2x\" isn't a number.")).toBeTruthy();
    expect(calls.some((c) => c.name === "save_invoice")).toBe(false);
  });

  it("a job whose invoice was deleted says so, and can be invoiced again", async () => {
    window.location.hash = "#/job/j1";
    const calls = app("owner", {
      jobs: [
        {
          ...job,
          billing: "charged",
          systems: { ...system, clients: { name: "Harbour Dental" } },
          job_leak_checks: null,
        },
      ],
      invoices: [],
    });
    expect(await screen.findByText("No invoice for this job.")).toBeTruthy();
    expect(screen.queryByText(/Waiting to be invoiced/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Draft an invoice" }));
    await waitFor(() => expect(window.location.hash).toBe("#/invoice/i-new"));
    expect(calls.some((c) => c.name === "create_invoice")).toBe(true);
  });

  it("keeps invoices from engineers", async () => {
    window.location.hash = "#/invoices";
    const calls = app("member");
    expect(await screen.findByText("Owners only")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Invoices/ })).toBeNull();
    expect(calls.some((c) => c.name === "create_invoice")).toBe(false);
  });

  it("offers Invoice anyway on a plan visit", async () => {
    window.location.hash = "#/job/j1";
    const calls = app("owner", {
      jobs: [
        {
          ...job,
          billing: "plan",
          systems: { ...system, clients: { name: "Harbour Dental" } },
          job_leak_checks: null,
        },
      ],
      invoices: [],
      clients: [{ ...client, on_service_plan: true }],
    });
    fireEvent.click(await screen.findByRole("button", { name: "Invoice anyway" }));
    await waitFor(() => expect(window.location.hash).toBe("#/invoice/i-new"));
    expect((calls.find((c) => c.name === "create_invoice")?.args as Record<string, unknown>).p_auto).toBe(
      false,
    );
  });
});

describe("deleting an invoice", () => {
  it("saving accounts settings leaves invoice numbering alone unless it was changed (review B5)", async () => {
    const opened = { prefix: "", next_number: 1002 };
    const settings = {
      accounts_app: "xero" as const,
      vat_registered: true,
      payment_days: 14,
      xero_account_code: "200",
      xero_tax_type: "",
      xero_tracking_name: "",
      xero_tracking_option: "",
      qb_item: "",
      qb_tax_code: "",
      sage_nominal: "",
      sage_tax_code: "",
      sage_no_vat_code: "",
    };
    const fake = fakeSupabase({ tables: { org_settings: [{ org_id: "org-a" }] } });
    const api = invoicesApi(fake.client, "org-a");

    await api.saveAccounts({ ...settings, ...opened }, opened);
    expect(
      fake.calls.some((c) => c.name === "invoice_counters.upsert" || c.name === "set_invoice_counter"),
    ).toBe(false);

    await api.saveAccounts({ ...settings, prefix: "INV-", next_number: 2000 }, opened);
    expect(fake.calls.find((c) => c.name === "set_invoice_counter")?.args).toEqual({
      p_org: "org-a",
      p_prefix: "INV-",
      p_next: 2000,
    });

    const refused = fakeSupabase({
      rpcErrors: {
        set_invoice_counter: "Invoice 1006 is already used. The next number must be 1007 or more.",
      },
    });
    await expect(
      invoicesApi(refused.client, "org-a").saveAccounts(
        { ...settings, prefix: "", next_number: 1005 },
        opened,
      ),
    ).rejects.toThrow("Invoice 1006 is already used");
  });

  it("a job that can't be drafted is reported and the rest are still tried (review B17)", async () => {
    const fake = fakeSupabase({
      tables: {
        jobs: [
          { id: "j1", type: "Annual service", date: "2026-11-03" },
          { id: "j2", type: "Repair", date: "2026-11-04" },
        ],
      },
    });
    const api = invoicesApi(fake.client, "org-a");
    let n = 0;
    Object.assign(api, {
      jobsBilled: () =>
        Promise.resolve([
          { id: "j1", type: "Annual service", date: "2026-11-03" },
          { id: "j2", type: "Repair", date: "2026-11-04" },
        ]),
      pricing: () => Promise.resolve(pricing),
      jobInputs: () => Promise.reject(new Error(++n === 1 ? "Install not found" : "Client not found")),
    });
    const r = await api.draftPending(() => Promise.reject(new Error("unused")), "2026-11-05");
    expect(r.failed).toEqual([
      { job: "Annual service, 3 Nov 2026", reason: "Install not found" },
      { job: "Repair, 4 Nov 2026", reason: "Client not found" },
    ]);
  });

  it("marks a job covered by the plan when there's nothing to charge", async () => {
    const { client: db, calls } = fakeSupabase({
      tables: {
        jobs: [job],
        systems: [system],
        clients: [{ ...client, on_service_plan: true }],
        units,
        client_billing: [{ client_id: "c1", plan_price: null, plan_billing: "separate" }],
        org_settings: [{ accounts_app: "xero", vat_registered: true, payment_days: 14 }],
      },
    });
    const made = await invoicesApi(db, "org-a").draftPending(
      () => Promise.resolve({ ...record, used: [] } as never),
      "2026-11-04",
    );
    expect(made).toEqual({ drafted: 0, covered: 1, failed: [] });
    expect(calls.find((c) => c.name === "jobs.update")?.args).toEqual([{ billing: "plan" }]);
    expect(calls.some((c) => c.name === "create_invoice")).toBe(false);
  });

  it("gives no file if the invoices can't be marked exported, so they can't go across twice", async () => {
    window.location.hash = "#/invoices";
    const fake = fakeSupabase({
      signedInAs: olivia,
      noRows: ["invoices.update"],
      tables: {
        members: [membership("owner")],
        org_settings: [{ accounts_app: "xero", vat_registered: true, payment_days: 14 }],
        clients: [client],
        invoices: [invoice],
      },
    });
    render(<App client={fake.client} />);
    fireEvent.click(await screen.findByRole("button", { name: "Export 1 to Xero" }));
    expect(await screen.findByText(/That wasn't saved/)).toBeTruthy();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("saves changed part prices in one request", async () => {
    const { client, calls } = fakeSupabase({});
    await invoicesApi(client, "org-a").saveMaterialPrices([
      { material_id: "m1", cost: 1, sell: 2, chargeable: true },
      { material_id: "m2", cost: null, sell: 3, chargeable: false },
    ]);
    const sent = calls.filter((c) => c.name === "material_prices.upsert");
    expect(sent).toHaveLength(1);
    expect((sent[0]?.args as unknown[])[0]).toHaveLength(2);
  });

  it("locks an invoice that's in Xero: changes are made there, so the two copies can't quietly differ", async () => {
    window.location.hash = "#/invoice/i1";
    const inXero = {
      ...invoice,
      status: "exported",
      external_system: "xero",
      external_id: "X-1",
      external_tenant: "t1",
    };
    const xero = {
      system: "xero",
      tenant_id: "t1",
      tenant_name: "Cool Co",
      connected_at: "2026-12-01",
      last_sync_at: null,
      last_error: "",
    };
    app("owner", { jobs: [], invoices: [inXero] }, { accounts_connection: [xero] });
    expect(await screen.findByText(/This invoice is in Xero/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    expect(screen.getByLabelText("Line 1 description").matches(":disabled")).toBe(true);
  });

  it("after switching to another Xero company, an invoice sent to the old one can be changed and sent again", async () => {
    window.location.hash = "#/invoice/i1";
    const inOld = {
      ...invoice,
      status: "exported",
      external_system: "xero",
      external_id: "X-1",
      external_tenant: "old",
    };
    const xero = {
      system: "xero",
      tenant_id: "new",
      tenant_name: "New Co",
      connected_at: "2026-12-01",
      last_sync_at: null,
      last_error: "",
    };
    app("owner", { jobs: [], invoices: [inOld] }, { accounts_connection: [xero] });
    expect(await screen.findByText(/isn't the one connected now \(New Co\)/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  });

  it("warns when an invoice has been paid twice", async () => {
    window.location.hash = "#/invoices?show=all";
    app("owner", {
      jobs: [],
      invoices: [{ ...invoice, amount_paid: 400, paid_at: "2026-12-01", overpaid: 200 }],
    });
    expect(await screen.findByText("Overpaid £200.00")).toBeTruthy();
  });

  it("explains that an invoice paid by card can't be deleted", async () => {
    const { client } = fakeSupabase({
      tableErrors: { "invoices.delete": { message: "violates foreign key constraint", code: "23503" } },
    });
    await expect(invoicesApi(client, "org-a").remove("i1")).rejects.toThrow(
      "This invoice has a card payment against it, so it can't be deleted.",
    );
  });
});
