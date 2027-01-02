import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { inflateSync } from "node:zlib";
import { reportPdf } from "../reportPdf";
import { fingerprint, nextRef, reportFileName, snapshot, type ReportRow } from "../reports";
import { fakeSupabase } from "../test/fakeSupabase";
import { todayIso } from "../dates";

const ed = { id: "u-ed", email: "ed@a.test" };
const member = { role: "member", orgs: { id: "org-a", name: "Business A", slug: "a", logo_url: null } };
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
  access_notes: "",
  notes: "",
  inactive: false,
};
const client = {
  id: "c1",
  name: "Harbour Dental",
  contact_name: "Pat Lee",
  phone: "",
  email: "",
  preferred_contact: "Email",
  billing_address: "1 Quay",
  postcode: "BH1 1AA",
  on_service_plan: false,
  reminders_opt_in: true,
  notes: "",
};
const units = [
  {
    id: "u1",
    asset_no: 1,
    sticker_code: "AC-AAAA1",
    system_id: "s1",
    role: "indoor",
    indoor_type: "Cassette",
    manufacturer: "Daikin",
    model: "X",
    serial: "S1",
    capacity_kw: 3.5,
    location: "Reception",
    filter_type: null,
    controller: null,
    condensate_pump: false,
    from_sticker: true,
    notes: "",
  },
];
const job = {
  id: "j1",
  system_id: "s1",
  type: "Annual service",
  status: "completed",
  date: todayIso(),
  time: null,
  duration_hrs: 1,
  engineer: "Ed Jones",
  engineer_id: "p-ed",
  notes: "",
  materials_ordered: false,
  completed_at: new Date().toISOString(),
  completion_notes: "All good",
  billing: "none",
  systems: { ...system, clients: { name: "Harbour Dental" } },
  job_leak_checks: null,
};
const record = { checks: [], leak: null, commissioning: null, ordered: [], used: [], report: null };
const report = (hash: string): ReportRow => ({
  id: "r1",
  job_id: "j1",
  ref: "SR-261103-ABCD",
  rev: 1,
  hash,
  pdf_file_id: "f1",
  issued_at: "2026-11-03T10:00:00Z",
  report_sends: [{ id: "x1", via: "email", sent_to: "pat@harbour.test", sent_at: "2026-11-03T10:01:00Z" }],
});

function app(
  tables: Record<string, unknown[]> = {},
  opts: { rpcErrors?: Record<string, string>; rpc?: Record<string, unknown>; role?: string } = {},
) {
  const fake = fakeSupabase({
    signedInAs: ed,
    rpcErrors: opts.rpcErrors ?? {},
    rpc: opts.rpc ?? {},
    tables: {
      members: [opts.role ? { ...member, role: opts.role } : member],
      org_settings: [{ default_interval_months: 12, report_email: "office@a.test", email: "hello@a.test" }],
      people: [
        {
          id: "p-ed",
          user_id: "u-ed",
          name: "Ed Jones",
          email: "ed@a.test",
          phone: "",
          fgas_cert: "F123",
          active: true,
        },
      ],
      systems: [system],
      clients: [client],
      units,
      jobs: [job],
      files: [{ id: "f1", path: "org-a/reports/SR-261103-ABCD-rev1.pdf" }],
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
  vi.restoreAllMocks();
});

describe("report rules", () => {
  it("keeps the reference for a revision", () => {
    expect(nextRef(job as never, [report("h")], "2026-11-04")).toEqual({ ref: "SR-261103-ABCD", rev: 2 });
    expect(nextRef(job as never, [], "2026-11-04").ref).toMatch(/^SR-261104-[A-Z0-9]{4}$/);
    expect(reportFileName({ ref: "SR-1", rev: 2 }, "Harbour Dental Ltd")).toBe(
      "SR-1-rev2-harbour-dental-ltd.pdf",
    );
  });

  it("changes the fingerprint when the record is edited", async () => {
    const base = {
      job: job as never,
      record,
      system: system as never,
      client: client as never,
      units: units as never,
    };
    const a = await fingerprint(snapshot(base));
    expect(await fingerprint(snapshot(base))).toBe(a);
    expect(
      await fingerprint(snapshot({ ...base, job: { ...job, completion_notes: "Changed" } as never })),
    ).not.toBe(a);
  });

  it("builds the PDF", async () => {
    const pdf = await reportPdf(pdfInput());
    expect(pdf.type).toBe("application/pdf");
    expect(pdf.size).toBeGreaterThan(2000);
  });

  it("doesn't say an absent customer signed, and prints UK time (review B19)", async () => {
    const text = await pdfText(await reportPdf(pdfInput({ signed_at: "2026-06-18T23:30:00Z" })));
    expect(text).toContain("(Not signed)");
    expect(text.match(/\(Signed 19 Jun 2026, 00:30\)/g)).toHaveLength(1); // the engineer's box only
  });

  it("carries a note longer than a page onto the next page, above the footer (review B19)", async () => {
    const notes = Array.from({ length: 160 }, (_, i) => `Defect line ${i + 1} needs attention.`).join(" ");
    const text = await pdfText(await reportPdf(pdfInput({}, notes)));
    // jsPDF writes "x y Td" then a line per "(text) Tj", each later one after "T*" (down one leading, "n TL").
    // y is in points from the bottom of the page; the footer sits below 62pt.
    const ys: number[] = [];
    let lead = 0;
    let cur = 0;
    for (const line of text.split("\n")) {
      const tl = /^([\d.]+) TL$/.exec(line);
      const td = /^[\d.-]+ ([\d.-]+) Td$/.exec(line);
      if (tl) lead = Number(tl[1]);
      else if (td) cur = Number(td[1]);
      else if (line.startsWith("T* ")) cur -= lead;
      if (/\(.*Defect line.*\) Tj$/.test(line)) ys.push(cur);
    }
    expect(ys.length).toBeGreaterThan(20);
    expect(Math.min(...ys)).toBeGreaterThan(62);
    expect(text).toContain("Defect line 160");
  });
});

/** The PDF's page contents, decompressed, to read what it prints. */
async function pdfText(pdf: Blob): Promise<string> {
  const raw = Buffer.from(await pdf.arrayBuffer());
  const out: string[] = [];
  let at = 0;
  for (;;) {
    const start = raw.indexOf("stream", at);
    if (start < 0) break;
    const from = start + (raw[start + 6] === 0x0d ? 8 : 7);
    const end = raw.indexOf("endstream", from);
    try {
      out.push(inflateSync(raw.subarray(from, end)).toString("latin1"));
    } catch {
      // not a compressed stream (an image, say)
    }
    at = end + 9;
  }
  return out.join("\n");
}

function pdfInput(signoff: { signed_at?: string } = {}, notes = "") {
  return {
    business: "Business A",
    profile: {
      trading_as: "",
      phone: "01202 000000",
      email: "hello@a.test",
      website: "",
      address: "1 Road\nTown",
      company_no: "123",
      vat_no: "",
      fgas_cert: "REF1",
      app_url: "",
      sticker_design: {},
    },
    client: client as never,
    system: system as never,
    units: units as never,
    job: job as never,
    record: {
      ...record,
      checks: [
        {
          unit_id: "u1",
          checks: ["filters"],
          off_coil: 12,
          on_coil: null,
          amps: null,
          pressure: null,
          notes,
        },
      ],
      used: [
        {
          material_id: "m1",
          name: "Coil cleaner",
          sku: "",
          supplier: "",
          qty: 1,
          raw_qty: null,
          extra: false,
        },
      ],
    },
    info: {
      intervalMonths: 12,
      fgas: { gwp: 2088, kg: 3, tonnesCo2e: 6.26, months: 12, required: true, threshold: 5 },
    } as never,
    signoff: {
      engineer_name: "Ed Jones",
      engineer_cert: "F123",
      customer_name: "",
      client_email: "",
      customer_absent: true,
      absent_note: "Site closed",
      signed_at: signoff.signed_at ?? new Date().toISOString(),
    },
    images: { logo: null, engineerSig: null, customerSig: null, photos: [] },
    meta: { ref: "SR-261103-ABCD", rev: 1, issuedAt: new Date().toISOString(), hash: "abc" },
  } as Parameters<typeof reportPdf>[0];
}

describe("service reports", () => {
  it("asks for sign-off on a completed job with no report", async () => {
    window.location.hash = "#/job/j1";
    app();
    expect(await screen.findByRole("link", { name: /Sign off and make report/ })).toBeTruthy();
  });

  it("signs off with the customer away, stores the report and opens sending", async () => {
    // jsdom has no canvas: draw onto a stand-in and hand back a PNG.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      beginPath: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      stroke: () => undefined,
      clearRect: () => undefined,
    } as never);
    HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback) {
      cb(new Blob(["png"], { type: "image/png" }));
    };
    window.location.hash = "#/job/j1?do=signoff";
    const calls = app({}, { rpc: { issue_report: { ...report("h"), report_sends: undefined } } });
    const form = await screen.findByRole("form", { name: "Sign off" });
    // The job's engineer, with their own certificate from their details (never one left on the phone).
    expect((screen.getByLabelText("Engineer who did the job") as HTMLSelectElement).value).toBe("p-ed");
    expect((screen.getByLabelText("Their F-gas certificate number") as HTMLInputElement).value).toBe("F123");
    fireEvent.click(screen.getByRole("button", { name: "Sign and make report" }));
    expect(await screen.findByText("The engineer needs to sign in the box.")).toBeTruthy();
    const pad = screen.getByRole("img", { name: "Engineer's signature" });
    fireEvent.pointerDown(pad);
    fireEvent.pointerMove(pad);
    fireEvent.click(screen.getByLabelText("The customer wasn't available to sign"));
    fireEvent.change(screen.getByLabelText("Why couldn't they sign?"), { target: { value: "Site closed" } });
    fireEvent.change(screen.getByLabelText("Send the report to"), { target: { value: "Pat@Harbour.test" } });
    fireEvent.submit(form);
    await waitFor(() => expect(window.location.hash).toBe("#/job/j1?do=send"), { timeout: 4000 });
    const signoff = calls.find((c) => c.name === "job_signoffs.upsert")?.args as unknown[];
    expect(signoff[0]).toMatchObject({
      job_id: "j1",
      engineer_person_id: "p-ed",
      engineer_name: "Ed Jones",
      engineer_cert: "F123",
      customer_absent: true,
      absent_note: "Site closed",
      client_email: "pat@harbour.test",
      customer_signature_file_id: null,
    });
    // The client had no email, so the one typed at sign-off is kept.
    expect((calls.find((c) => c.name === "clients.update")?.args as unknown[])[0]).toEqual({
      email: "pat@harbour.test",
    });
    const uploads = calls
      .filter((c) => c.name === "storage.photos.upload")
      .map((c) => (c.args as string[])[0]);
    expect(uploads[0]).toMatch(/^org-a\/signatures\/.+\.png$/);
    expect(uploads[1]).toMatch(/^org-a\/reports\/SR-\d{6}-[A-Z0-9]{4}-rev1-.+\.pdf$/);
    // The file record and the report are saved together, in one step.
    expect(calls.find((c) => c.name === "issue_report")?.args).toMatchObject({
      p_job: "j1",
      p_rev: 1,
      p_path: uploads[1],
    });
  });

  it("names the job's engineer on sign-off, not whoever is signed in, and asks for a missing certificate", async () => {
    localStorage.setItem("airledger.engineerCert", "LEFT-ON-PHONE");
    window.location.hash = "#/job/j1?do=signoff";
    app({
      jobs: [{ ...job, engineer: "Dee New", engineer_id: "p-dee" }],
      people: [
        {
          id: "p-ed",
          user_id: "u-ed",
          name: "Ed Jones",
          email: "ed@a.test",
          phone: "",
          fgas_cert: "F123",
          active: true,
        },
        {
          id: "p-dee",
          user_id: null,
          name: "Dee New",
          email: "dee@a.test",
          phone: "",
          fgas_cert: "",
          active: true,
        },
      ],
    });
    await screen.findByRole("form", { name: "Sign off" });
    expect((screen.getByLabelText("Engineer who did the job") as HTMLSelectElement).value).toBe("p-dee");
    const cert = screen.getByLabelText(/Dee New's F-gas certificate number/) as HTMLInputElement;
    expect(cert.value).toBe("");
    expect(screen.getByText(/You're signed in as Ed Jones. The report names Dee New/)).toBeTruthy();
    expect(localStorage.getItem("airledger.engineerCert")).toBeNull();
  });

  it("shows the issued report, who it went to, and when it's out of date", async () => {
    window.location.hash = "#/job/j1";
    app({ service_reports: [report("old-hash")] });
    expect(await screen.findByText("SR-261103-ABCD")).toBeTruthy();
    expect(screen.getByText(/emailed to pat@harbour.test/)).toBeTruthy();
    expect(screen.getByText(/edited since this report was made/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Re-issue as revision 2" }).getAttribute("href")).toBe(
      "#/job/j1?do=signoff",
    );
  });

  it("emails the report to the customer with the office copied; the server records the send", async () => {
    window.location.hash = "#/job/j1?do=send";
    const calls = app({
      service_reports: [report("h")],
      job_signoffs: [{ job_id: "j1", engineer_name: "Ed Jones", client_email: "pat@harbour.test" }],
    });
    expect(((await screen.findByLabelText("To")) as HTMLInputElement).value).toBe("pat@harbour.test");
    expect((screen.getByLabelText("Copy to (office)") as HTMLInputElement).value).toBe("office@a.test");
    expect((screen.getByLabelText("Subject") as HTMLInputElement).value).toBe(
      "Service report SR-261103-ABCD – BH1 1AA",
    );
    fireEvent.click(screen.getByRole("button", { name: "Email it" }));
    expect(await screen.findByText("Emailed to pat@harbour.test and office@a.test.")).toBeTruthy();
    const sent = calls.find((c) => c.name === "fn.send-report")?.args as { body: Record<string, unknown> };
    // The app names the report, never a file: the function finds the issued PDF itself.
    expect(sent.body).toEqual({
      reportId: "r1",
      filename: "SR-261103-ABCD-harbour-dental.pdf",
      to: ["pat@harbour.test"],
      cc: ["office@a.test"],
      subject: "Service report SR-261103-ABCD – BH1 1AA",
      message: expect.any(String) as unknown,
      replyTo: "hello@a.test",
    });
    // send-report logs it once the email has gone, so the app doesn't log it again.
    expect(calls.some((c) => c.name === "report_sends.insert")).toBe(false);
  });

  it("Open in Mail downloads the PDF to attach and logs a draft, not a send", async () => {
    window.location.hash = "#/job/j1?do=send";
    const calls = app({
      service_reports: [report("h")],
      job_signoffs: [{ job_id: "j1", engineer_name: "Ed Jones", client_email: "pat@harbour.test" }],
    });
    await screen.findByLabelText("To");
    fireEvent.click(screen.getByRole("button", { name: "Open in Mail" }));
    expect(await screen.findByText(/attach it before you press send/)).toBeTruthy();
    expect(calls.some((c) => c.name === "storage.photos.download")).toBe(true);
    expect(calls.find((c) => c.name === "report_sends.insert")?.args).toEqual([
      expect.objectContaining({ via: "mail-app" }),
    ]);
  });

  it("says when the customer was also asked for a Google review", async () => {
    window.location.hash = "#/job/j1?do=send";
    app(
      {
        service_reports: [report("h")],
        job_signoffs: [{ job_id: "j1", engineer_name: "Ed Jones", client_email: "pat@harbour.test" }],
      },
      { rpc: { "fn.send-report": { id: "e1", reviewAsked: true } } },
    );
    await screen.findByLabelText("To");
    fireEvent.click(screen.getByRole("button", { name: "Email it" }));
    expect(await screen.findByText(/They've also been asked for a Google review/)).toBeTruthy();
  });

  it("owners set their Google review link and how often to ask", async () => {
    window.location.hash = "#/business";
    const calls = app({}, { role: "owner" });
    fireEvent.change(await screen.findByLabelText(/Your Google review link/), {
      target: { value: "https://g.page/r/abc/review" },
    });
    fireEvent.change(screen.getByLabelText("Ask the same customer at most once every (months)"), {
      target: { value: "12" },
    });
    fireEvent.click(
      within(screen.getByRole("form", { name: "Service reports" })).getByRole("button", { name: "Save" }),
    );
    await waitFor(() => expect(calls.some((c) => c.name === "org_settings.update")).toBe(true));
    expect((calls.find((c) => c.name === "org_settings.update")?.args as unknown[])[0]).toMatchObject({
      review_link: "https://g.page/r/abc/review",
      review_requests: true,
      review_gap_months: 12,
    });
  });

  it("says why an email couldn't be sent", async () => {
    window.location.hash = "#/job/j1?do=send";
    app({ service_reports: [report("h")] }, { rpcErrors: { "fn.send-report": "Email isn't set up yet" } });
    fireEvent.change(await screen.findByLabelText("To"), { target: { value: "pat@harbour.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Email it" }));
    expect(await screen.findByText("Email isn't set up yet")).toBeTruthy();
  });

  it("lists every report, to download or send again", async () => {
    window.location.hash = "#/reports";
    const calls = app({
      service_reports: [
        {
          ...report("h"),
          jobs: {
            id: "j1",
            type: "Annual service",
            date: "2026-11-03",
            engineer: "Ed",
            systems: { ...system, clients: { name: "Harbour Dental" } },
          },
        },
      ],
    });
    expect(await screen.findByText("Harbour Dental · Surgery heat pumps")).toBeTruthy();
    expect(screen.getByText(/SR-261103-ABCD · Annual service/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Download SR-261103-ABCD" }));
    await waitFor(() => expect(calls.some((c) => c.name === "storage.photos.download")).toBe(true));
    expect(screen.getByRole("link", { name: "Send SR-261103-ABCD" }).getAttribute("href")).toBe(
      "#/job/j1?do=send&report=r1",
    );
  });
});
