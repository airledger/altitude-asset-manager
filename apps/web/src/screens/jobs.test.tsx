import { addDays } from "@airledger/domain";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { fakeSupabase } from "../test/fakeSupabase";
import { todayIso } from "../dates";
import { jobsApi } from "../data/jobs";
import { defaultPerson, type PersonRow } from "../data/team";
import { nearestBooked } from "./jobs/SystemJobs";
import { resetDraftsForTests } from "../drafts";

const ed = { id: "u-ed", email: "ed@a.test" };
const member = { role: "member", orgs: { id: "org-a", name: "Business A", slug: "a", logo_url: null } };
const owner = { ...member, role: "owner" };
const system = {
  id: "s1",
  client_id: "c1",
  name: "Surgery heat pumps",
  site_address: "12 High St",
  site_postcode: "BH1 1AA",
  install_date: "2025-03-01",
  commissioned_by: "",
  service_interval_months: null,
  warranty_years: null,
  refrigerant: "R410A",
  gwp: null,
  factory_charge_kg: 3,
  added_charge_kg: 0,
  hermetic: false,
  leak_detection: false,
  access_notes: "Key at reception",
  notes: "",
  inactive: false,
  clients: { name: "Harbour Dental" },
};
const unit = (id: string, n: number, role: "indoor" | "outdoor") => ({
  id,
  asset_no: n,
  sticker_code: `AC-AAAA${n}`,
  system_id: "s1",
  role,
  indoor_type: role === "indoor" ? "Cassette" : null,
  manufacturer: "Daikin",
  model: "X",
  serial: "",
  capacity_kw: null,
  location: role === "indoor" ? "Reception" : "Yard",
  filter_type: null,
  controller: null,
  condensate_pump: false,
  from_sticker: true,
  notes: "",
});
const units = [unit("u1", 1, "indoor"), unit("u2", 2, "outdoor")];
const job = {
  id: "j1",
  system_id: "s1",
  type: "Annual service",
  status: "booked",
  date: todayIso(),
  time: "09:30:00",
  duration_hrs: 1,
  engineer: "Ed",
  notes: "Bring ladders",
  materials_ordered: false,
  completed_at: null,
  completion_notes: "",
  billing: "none",
  systems: { ...system, clients: { name: "Harbour Dental" } },
  job_leak_checks: null,
};
const materials = [
  {
    id: "m1",
    name: "Coil cleaner",
    supplier: "Refcom",
    sku: "CC1",
    applies_to: "indoor",
    qty_per: 1,
    needed_when: "service",
    active: true,
  },
  {
    id: "m2",
    name: "Fuse",
    supplier: "",
    sku: "",
    applies_to: "visit",
    qty_per: 1,
    needed_when: "pick",
    active: true,
  },
];

function app(m: unknown, tables: Record<string, unknown[]> = {}) {
  const fake = fakeSupabase({
    signedInAs: ed,
    tables: {
      members: [m],
      org_settings: [{ default_engineer: "Ed Jones", default_interval_months: 12 }],
      people: [
        {
          id: "p-ed",
          user_id: "u-ed",
          name: "Ed Jones",
          email: "ed@a.test",
          phone: "",
          fgas_cert: "",
          active: true,
        },
      ],
      systems: [system],
      units,
      jobs: [job],
      materials,
      ...tables,
    },
  });
  render(<App client={fake.client} />);
  return fake.calls;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  resetDraftsForTests();
  cleanup();
  window.location.hash = "";
});

describe("jobs", () => {
  it("lists booked jobs with today's count", async () => {
    window.location.hash = "#/jobs";
    app(member);
    expect(await screen.findByText(/Annual service · Harbour Dental/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Booked" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("link", { name: /Jobs/ }).getAttribute("aria-current")).toBe("page");
  });

  it("shows each job's own day on a device set west of the UK (review B20)", async () => {
    const tz = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      window.location.hash = "#/jobs";
      app(member);
      await screen.findByText(/Annual service · Harbour Dental/);
      const day = document.querySelector(".datebox b")?.textContent;
      expect(day).toBe(String(Number(todayIso().slice(8, 10))));
    } finally {
      process.env.TZ = tz;
    }
  });

  it("books a service a week ahead from an install, sized for its units", async () => {
    window.location.hash = "#/job/new?system=s1";
    const calls = app(member);
    await waitFor(() => expect((screen.getByLabelText("Allow (hours)") as HTMLInputElement).value).toBe("1"));
    expect((screen.getByLabelText("Engineer") as HTMLSelectElement).value).toBe("p-ed");
    fireEvent.click(screen.getByRole("button", { name: "Book job" }));
    await waitFor(() => expect(calls.some((c) => c.name === "jobs.insert")).toBe(true));
    const insert = calls.find((c) => c.name === "jobs.insert");
    expect((insert?.args as unknown[])[0]).toMatchObject({
      system_id: "s1",
      type: "Annual service",
      status: "booked",
      date: addDays(todayIso(), 7),
      duration_hrs: 1,
      engineer: "Ed Jones",
      engineer_id: "p-ed",
      org_id: "org-a",
    });
    // The engineer gets a calendar invite for it.
    await waitFor(() =>
      expect(calls.find((c) => c.name === "fn.job-invite")?.args).toEqual({ body: { job: "new-jobs" } }),
    );
  });

  it("shows the job with its units and the parts to take", async () => {
    window.location.hash = "#/job/j1";
    app(member);
    expect(await screen.findByText("Key at reception")).toBeTruthy();
    expect(await screen.findByText("Coil cleaner")).toBeTruthy();
    expect(screen.queryByText("Fuse")).toBeNull();
    expect(screen.getAllByText("#1").length).toBeGreaterThan(0);
  });

  it("choosing another install keeps the customer's request and the notes typed so far", async () => {
    window.location.hash = "#/job/new?system=s1&request=r1&date=2027-01-05";
    app(owner, { systems: [system, { ...system, id: "s2", name: "Office" }] });
    fireEvent.change(await screen.findByLabelText("Notes for the engineer"), {
      target: { value: "Ring first" },
    });
    fireEvent.change(screen.getByLabelText("Install"), { target: { value: "s2" } });
    const q = new URLSearchParams(window.location.hash.split("?")[1]);
    expect(Object.fromEntries(q)).toEqual({
      system: "s2",
      request: "r1",
      date: "2027-01-05",
      notes: "Ring first",
    });
  });

  it("a part's quantity can be emptied to type a new one", async () => {
    window.location.hash = "#/job/j1?do=complete";
    app(member);
    const qty = (await screen.findByLabelText("Quantity of Coil cleaner")) as HTMLInputElement;
    fireEvent.change(qty, { target: { value: "" } });
    expect(qty.value).toBe("");
    fireEvent.change(qty, { target: { value: "2" } });
    expect(qty.value).toBe("2");
    fireEvent.change(qty, { target: { value: "" } });
    fireEvent.blur(qty);
    expect(qty.value).toBe("0");
  });

  it("needs a job's required forms before it can be completed", async () => {
    window.location.hash = "#/job/j1?do=complete";
    app(member, {
      form_templates: [
        {
          id: "f1",
          name: "Site safety",
          active: true,
          required: true,
          job_types: [],
          fields: [],
          version: 1,
        },
      ],
      job_forms: [],
    });
    expect(await screen.findByText(/Before completing this job, fill in: Site safety/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Complete job/ })).toBeNull();
  });

  it("an owner adds and removes materials", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    window.location.hash = "#/materials";
    const calls = app(owner);
    fireEvent.click(await screen.findByRole("button", { name: /Add material/ }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Drain tablets" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.some((c) => c.name === "materials.insert")).toBe(true));
    expect(calls.find((c) => c.name === "materials.insert")?.args).toMatchObject([
      { name: "Drain tablets", qty_per: 1, active: true, org_id: "org-a" },
    ]);
    fireEvent.click((await screen.findAllByRole("button", { name: "Edit" }))[0] as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(calls.some((c) => c.name === "materials.update")).toBe(true));
    vi.restoreAllMocks();
  });

  it("only reads jobs of the business that's open", async () => {
    const { client, calls } = fakeSupabase({});
    const api = jobsApi(client, "org-a", "u-ed");
    await Promise.all([api.job("j1"), api.systemJobs("s1"), api.jobsForSystems(["s1"]), api.record("j1")]);
    const reads = calls.filter((c) => c.name.endsWith(".select")).length;
    const scoped = calls.filter(
      (c) => c.name.endsWith(".eq") && JSON.stringify(c.args) === '["org_id","org-a"]',
    ).length;
    expect(reads).toBe(8);
    expect(scoped).toBe(reads);
  });

  it("starts today's service on the nearest booking within a week", () => {
    const on = (date: string | null) => ({ date });
    expect(nearestBooked([on("2026-12-20"), on("2026-12-29"), on(null)], "2026-12-27")?.date).toBe(
      "2026-12-29",
    );
    expect(nearestBooked([on("2027-01-04")], "2026-12-27")).toBeUndefined();
  });

  it("books new jobs to the default engineer if they're in the team, otherwise to you", () => {
    const person = (id: string, name: string, active = true) =>
      ({ id, name, active, user_id: `u-${id}` }) as unknown as PersonRow;
    const team = [person("ed", "Ed Jones"), person("sam", "Sam"), person("old", "Pat", false)];
    expect(defaultPerson(team, " ed jones ", "u-sam")?.id).toBe("ed");
    expect(defaultPerson(team, "Pat", "u-sam")?.id).toBe("sam");
    expect(defaultPerson(team, "", "u-nobody")).toBeNull();
  });

  it("moving a booking keeps an engineer who is only named, not linked (review B11)", async () => {
    window.location.hash = "#/job/j1?do=edit";
    const calls = app(member, { jobs: [{ ...job, engineer: "Dave (old system)", engineer_id: null }] });
    const pick = (await screen.findByLabelText("Engineer")) as HTMLSelectElement;
    expect(pick.selectedOptions[0]?.textContent).toMatch(/Dave \(old system\)/);
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-30" } });
    fireEvent.click(screen.getByRole("button", { name: /Save/ }));
    await waitFor(() => expect(calls.some((c) => c.name === "jobs.update")).toBe(true));
    const saved = calls.find((c) => c.name === "jobs.update")?.args as [Record<string, unknown>];
    expect(saved[0]).toMatchObject({ engineer: "Dave (old system)", engineer_id: null, date: "2026-12-30" });
  });

  it("keeps what's been typed on the phone, so a reload before Complete loses nothing", async () => {
    window.location.hash = "#/job/j1?do=complete";
    app(member);
    const notes = await screen.findByLabelText("What was found and done");
    fireEvent.change(notes, { target: { value: "Cleaned filters, drain blocked" } });
    fireEvent.input(notes);
    await new Promise((r) => setTimeout(r, 500));
    cleanup();
    const calls = app(member);
    expect(await screen.findByText(/Carried on from what you'd already filled in/)).toBeTruthy();
    await waitFor(() =>
      expect((screen.getByLabelText("What was found and done") as HTMLTextAreaElement).value).toBe(
        "Cleaned filters, drain blocked",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: /Complete job/ }));
    await waitFor(() => expect(calls.some((c) => c.name === "complete_job")).toBe(true));
    cleanup();
    window.location.hash = "#/job/j1?do=complete";
    app(member);
    await screen.findByLabelText("What was found and done");
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(/Carried on from what you'd already filled in/)).toBeNull();
  });

  it("correcting the job type keeps the readings already typed in (review B10)", async () => {
    window.location.hash = "#/job/j1?do=complete";
    app(member);
    const reception = await screen.findByRole("group", { name: /Cassette/ });
    fireEvent.change(within(reception).getByLabelText("Off-coil temp (°C)"), { target: { value: "12.5" } });
    fireEvent.change(screen.getByLabelText("Job type"), { target: { value: "Service + repair" } });
    const after = screen.getByRole("group", { name: /Cassette/ });
    expect((within(after).getByLabelText("Off-coil temp (°C)") as HTMLInputElement).value).toBe("12.5");
  });

  it("a leak check that wasn't carried out is saved with no result, but gas used is kept (review B10)", async () => {
    window.location.hash = "#/job/j1?do=complete";
    const calls = app(member);
    const done = (await screen.findByLabelText("Leak check carried out")) as HTMLInputElement;
    if (done.checked) fireEvent.click(done);
    fireEvent.change(screen.getByLabelText("Refrigerant added (kg)"), { target: { value: "0.5" } });
    fireEvent.change(screen.getByLabelText("What was found and done"), {
      target: { value: "No access to roof" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Complete job/ }));
    await waitFor(() => expect(calls.some((c) => c.name === "complete_job")).toBe(true));
    const args = calls.find((c) => c.name === "complete_job")?.args as { p: Record<string, unknown> };
    expect(args.p.leak_check).toMatchObject({
      performed: false,
      method: "",
      result: null,
      added_kg: 0.5, // gas that left a cylinder is an F-gas record whether or not a leak check was done
      recovered_kg: null,
    });
  });

  it("completes a job with ticked checks, readings, the leak check and parts", async () => {
    window.location.hash = "#/job/j1?do=complete";
    const calls = app(member);
    const reception = await screen.findByRole("group", { name: /Cassette/ });
    expect(
      (within(reception).getByLabelText("Filters cleaned or replaced") as HTMLInputElement).checked,
    ).toBe(true);
    // Outdoor units don't get indoor-only checks.
    const yard = screen.getByRole("group", { name: /Outdoor unit/ });
    expect(within(yard).queryByLabelText("Filters cleaned or replaced")).toBeNull();
    fireEvent.click(within(reception).getByLabelText("Coils cleaned and sanitised"));
    fireEvent.change(within(reception).getByLabelText("Off-coil temp (°C)"), { target: { value: "12.5" } });
    fireEvent.change(screen.getByLabelText("Quantity of Coil cleaner"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Add a part"), { target: { value: "m2" } });
    fireEvent.change(screen.getByLabelText("What was found and done"), { target: { value: "All good" } });
    fireEvent.click(screen.getByRole("button", { name: /Complete job/ }));
    await waitFor(() => expect(calls.some((c) => c.name === "complete_job")).toBe(true));
    const args = calls.find((c) => c.name === "complete_job")?.args as {
      p_job: string;
      p: Record<string, unknown>;
    };
    expect(args.p_job).toBe("j1");
    expect(args.p).toMatchObject({
      type: "Annual service",
      engineer: "Ed",
      completion_notes: "All good",
      commissioning: null,
      leak_check: { performed: true, result: "pass" },
      parts_used: [
        { material_id: "m1", name: "Coil cleaner", qty: 2, extra: false },
        { material_id: "m2", name: "Fuse", qty: 1, extra: true },
      ],
    });
    const checks = args.p.unit_checks as { unit_id: string; checks: string[]; off_coil: number | null }[];
    expect(checks[0]).toMatchObject({ unit_id: "u1", off_coil: 12.5 });
    expect(checks[0]?.checks).not.toContain("coil");
    expect(checks[0]?.checks).toContain("filters");
    expect(checks[1]?.checks).not.toContain("filters");
  });

  it("a job finished before its booked day is dated today, but editing an old record keeps its date", async () => {
    window.location.hash = "#/job/j1?do=complete";
    app(member, { jobs: [{ ...job, date: addDays(todayIso(), 3) }] });
    expect(((await screen.findByLabelText("Date")) as HTMLInputElement).value).toBe(todayIso());
    cleanup();
    app(member, { jobs: [{ ...job, status: "completed", date: "2026-11-03" }] });
    expect(((await screen.findByLabelText("Date")) as HTMLInputElement).value).toBe("2026-11-03");
    cleanup();
    // Written up late: the day it was booked for.
    app(member, { jobs: [{ ...job, date: "2026-11-03" }] });
    expect(((await screen.findByLabelText("Date")) as HTMLInputElement).value).toBe("2026-11-03");
  });

  it("switches to commissioning for an install", async () => {
    window.location.hash = "#/job/j1?do=complete";
    const calls = app(member, { jobs: [{ ...job, type: "Installation" }] });
    expect(await screen.findByRole("heading", { name: "Commissioning" })).toBeTruthy();
    expect(screen.queryByText("Leak check carried out")).toBeNull();
    fireEvent.change(screen.getByLabelText("Nitrogen pressure test (bar)"), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: /Complete job/ }));
    await waitFor(() => expect(calls.some((c) => c.name === "complete_job")).toBe(true));
    const args = calls.find((c) => c.name === "complete_job")?.args as { p: Record<string, unknown> };
    expect(args.p).toMatchObject({ leak_check: null, commissioning: { pressure_bar: 40, handover: true } });
  });

  it("lets only an owner delete a cancelled job", async () => {
    window.location.hash = "#/job/j1";
    app(member, { jobs: [{ ...job, status: "cancelled" }] });
    expect(await screen.findByRole("button", { name: "Re-open" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete job" })).toBeNull();
    cleanup();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const calls = app(owner, { jobs: [{ ...job, status: "cancelled" }] });
    fireEvent.click(await screen.findByRole("button", { name: "Delete job" }));
    await waitFor(() => expect(calls.some((c) => c.name === "jobs.update")).toBe(true));
    expect((calls.find((c) => c.name === "jobs.update")?.args as unknown[])[0]).toHaveProperty("deleted_at");
    // ...and it comes out of the engineer's calendar.
    await waitFor(() => expect(calls.some((c) => c.name === "fn.job-invite")).toBe(true));
  });

  it("marks parts ordered, freezing the list", async () => {
    window.location.hash = "#/job/j1";
    const calls = app(member);
    fireEvent.click(await screen.findByRole("button", { name: "Mark parts ordered" }));
    await waitFor(() => expect(calls.some((c) => c.name === "mark_parts_ordered")).toBe(true));
    expect(calls.find((c) => c.name === "mark_parts_ordered")?.args).toMatchObject({
      p_job: "j1",
      p_parts: [{ material_id: "m1", name: "Coil cleaner", qty: 1 }],
    });
  });
});

describe("asset numbers", () => {
  it("shows the unit's asset number", async () => {
    window.location.hash = "#/u/AC-AAAA1";
    app(member);
    expect(await screen.findByText("Asset #1")).toBeTruthy();
  });
});

describe("refrigerant on a job", () => {
  const cyl = (id: string, code: string, kind: string, refrigerant = "R410A", status = "in_use") => ({
    id,
    code,
    refrigerant,
    kind,
    status,
  });

  it("records which cylinder gas came from and went into", async () => {
    window.location.hash = "#/job/j1?do=complete";
    const calls = app(member, {
      cylinders: [
        cyl("y1", "BOC 1", "new"),
        cyl("y2", "BOC 2", "new", "R32"),
        cyl("y3", "REC 1", "recovery"),
        cyl("y4", "OLD", "new", "R410A", "empty"),
      ],
    });
    const from = (await screen.findByLabelText("Added from cylinder")) as HTMLSelectElement;
    // In-use new-gas cylinders only, the install's own gas first.
    expect([...from.options].map((o) => o.text)).toEqual([
      "Not recorded",
      "BOC 1 · R410A new gas",
      "BOC 2 · R32 new gas",
    ]);
    fireEvent.change(screen.getByLabelText("Refrigerant added (kg)"), { target: { value: "1.5" } });
    fireEvent.change(from, { target: { value: "y1" } });
    fireEvent.change(screen.getByLabelText("Recovered into cylinder"), { target: { value: "y3" } });
    fireEvent.click(screen.getByRole("button", { name: /Complete job/ }));
    await waitFor(() => expect(calls.some((c) => c.name === "complete_job")).toBe(true));
    const args = calls.find((c) => c.name === "complete_job")?.args as { p: Record<string, unknown> };
    expect(args.p.leak_check).toMatchObject({
      added_kg: 1.5,
      added_cylinder: "y1",
      recovered_cylinder: "y3",
    });
  });

  it("hides the cylinder picker until the business adds a cylinder", async () => {
    window.location.hash = "#/job/j1?do=complete";
    app(member);
    expect(await screen.findByLabelText("Refrigerant added (kg)")).toBeTruthy();
    expect(screen.queryByLabelText("Added from cylinder")).toBeNull();
  });
});
