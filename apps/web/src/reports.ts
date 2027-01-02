// Service reports (stage 6, spec F10): sign-off, the issued PDFs, and every time one was sent.
// A report is issued once and never changed. Editing the job afterwards means issuing the next revision
// under the same reference; the database refuses anything else.
import type { Db, Row } from "./supabase";
import { readAnswers, readFields, type FormField } from "./forms";
import { newReportRef, reportFingerprint, type IsoDate } from "@airledger/domain";
import type { ClientRow, SystemRow } from "./data/assets";
import type { UnitRow } from "./data/units";
import { toJob, type JobListRow, type JobRecord } from "./data/jobs";
import { all, changed, fail, invoke, one, rows } from "./db";

export type SignoffRow = Pick<
  Row<"job_signoffs">,
  | "job_id"
  | "engineer_name"
  | "engineer_cert"
  | "engineer_person_id"
  | "engineer_signature_file_id"
  | "customer_name"
  | "client_email"
  | "customer_absent"
  | "absent_note"
  | "customer_signature_file_id"
  | "signed_at"
>;

export type SendRow = Pick<Row<"report_sends">, "id" | "via" | "sent_to" | "sent_at">;

export type ReportRow = Pick<
  Row<"service_reports">,
  "id" | "job_id" | "ref" | "rev" | "hash" | "pdf_file_id" | "issued_at"
> & {
  report_sends: SendRow[];
};

export type ReportListRow = ReportRow & {
  jobs: {
    id: string;
    type: string;
    date: string | null;
    engineer: string;
    systems: { id: string; name: string; site_postcode: string; clients: { name: string } | null } | null;
  } | null;
};

/**
 * `report_email`: The office copy (Cc).
 * `email`: Replies go to the business.
 * `review_link`: The business's Google review link; blank means no review requests.
 * `review_gap_months`: A customer is asked at most once in this many months.
 */
export type ReportSettings = Pick<
  Row<"org_settings">,
  "report_email" | "auto_email_reports" | "email" | "review_link" | "review_requests" | "review_gap_months"
>;

/** "SR-261103-ABCD", or "SR-261103-ABCD rev 2" once it's been reissued. */
export const refLabel = (r: Pick<ReportRow, "ref" | "rev">) => `${r.ref}${r.rev > 1 ? ` rev ${r.rev}` : ""}`;

/** Each time a report was sent, latest first. */
export const sendsNewestFirst = (r: Pick<ReportRow, "report_sends">) =>
  [...(r.report_sends ?? [])].sort((a, b) => b.sent_at.localeCompare(a.sent_at));

/** The latest revision first. */
export const latest = (reports: ReportRow[]) => [...reports].sort((a, b) => b.rev - a.rev)[0] ?? null;

/** Database bookkeeping that isn't on the report and changes when a row is saved again. */
const BOOKKEEPING = new Set(["id", "org_id", "job_id", "created_at", "updated_at", "position"]);
const facts = <T extends object>(row: T | null) =>
  row && Object.fromEntries(Object.entries(row).filter(([k]) => !BOOKKEEPING.has(k)));

/**
 * What the report prints, and only that, in a fixed order (spec 02 §Service report), so editing anything on it
 * changes the fingerprint and re-saving it unchanged doesn't (review B12). Unit checks are sorted by unit, the
 * parts ordered list (not printed, and re-made with new ids by "mark ordered") is left out, and rows lose their
 * ids and timestamps. Reports issued before this definition may show "edited" once.
 */
export function snapshot(a: {
  job: JobListRow;
  record: JobRecord;
  system: SystemRow;
  client: ClientRow | null;
  units: UnitRow[];
}) {
  const j = a.job;
  const r = a.record;
  return {
    job: {
      type: j.type,
      date: j.date,
      engineer: j.engineer,
      duration: j.duration_hrs,
      notes: j.completion_notes,
    },
    record: {
      checks: [...r.checks]
        .sort((x, y) => x.unit_id.localeCompare(y.unit_id))
        .map((c) => ({
          unit: c.unit_id,
          checks: [...c.checks].sort(),
          off_coil: c.off_coil,
          on_coil: c.on_coil,
          amps: c.amps,
          pressure: c.pressure,
          notes: c.notes,
        })),
      leak: facts(r.leak),
      commissioning: facts(r.commissioning),
      used: r.used.map((m) => ({ name: m.name, sku: m.sku, qty: m.qty, extra: m.extra })),
      report: r.report,
    },
    system: [
      a.system.name,
      a.system.site_address,
      a.system.site_postcode,
      a.system.refrigerant,
      a.system.access_notes,
    ],
    charge: [a.system.factory_charge_kg, a.system.added_charge_kg],
    client: a.client
      ? [
          a.client.name,
          a.client.contact_name,
          a.client.phone,
          a.client.email,
          a.client.billing_address,
          a.client.postcode,
        ]
      : null,
    units: a.units.map((u) => [
      u.id,
      u.asset_no,
      u.sticker_code,
      u.role,
      u.indoor_type,
      u.manufacturer,
      u.model,
      u.serial,
      u.capacity_kw,
      u.location,
      u.warranty_end,
      u.warranty_ref,
      u.warranty_registered,
    ]),
  };
}

export const fingerprint = (s: ReturnType<typeof snapshot>) => reportFingerprint(s);

/** The reference for a new report, or the existing one for a revision. */
export function nextRef(job: JobListRow, reports: ReportRow[], today: IsoDate) {
  const prev = latest(reports);
  return prev ? { ref: prev.ref, rev: prev.rev + 1 } : { ref: newReportRef(toJob(job), today), rev: 1 };
}

export const reportFileName = (r: { ref: string; rev: number }, client: string) =>
  `${r.ref}${r.rev > 1 ? `-rev${r.rev}` : ""}${
    client
      ? "-" +
        client
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
      : ""
  }.pdf`;

const VIA_LABEL: Record<SendRow["via"], string> = {
  email: "Emailed",
  share: "Shared",
  download: "Downloaded",
  "mail-app": "Drafted in Mail",
};
export const viaLabel = (v: SendRow["via"]) => VIA_LABEL[v] ?? v;

export function reportsApi(sb: Db, orgId: string) {
  async function upload(blob: Blob, path: string, kind: "signature"): Promise<string> {
    const up = await sb.storage.from("photos").upload(path, blob, { contentType: blob.type });
    fail(up.error);
    const { data, error } = await sb
      .from("files")
      .insert({ org_id: orgId, bucket: "photos", path, kind, content_type: blob.type, size_bytes: blob.size })
      .select("id")
      .single();
    return one({ data, error }).id;
  }

  return {
    orgId,

    /** Completed forms and checklists for the report. */
    async jobForms(
      jobId: string,
    ): Promise<{ name: string; fields: FormField[]; answers: Record<string, string> }[]> {
      const { data, error } = await sb
        .from("job_forms")
        .select("name, fields, answers")
        .eq("org_id", orgId)
        .eq("job_id", jobId)
        .not("completed_at", "is", null)
        .order("updated_at");
      fail(error);
      return (data ?? []).map((f) => ({
        name: f.name,
        fields: readFields(f.fields),
        answers: readAnswers(f.answers),
      }));
    },
    async signoff(jobId: string): Promise<SignoffRow | null> {
      const { data, error } = await sb.from("job_signoffs").select("*").eq("job_id", jobId).maybeSingle();
      fail(error);
      return data ?? null;
    },

    async saveSignoff(row: Omit<SignoffRow, "signed_at">): Promise<void> {
      const { error } = await sb
        .from("job_signoffs")
        .upsert({ ...row, org_id: orgId, signed_at: new Date().toISOString() }, { onConflict: "job_id" });
      fail(error);
    },

    uploadSignature: (png: Blob) =>
      upload(png, `${orgId}/signatures/${crypto.randomUUID()}.png`, "signature"),

    /** Stores the PDF and records the report. Neither can be changed afterwards. If recording it fails, the
     * uploaded PDF is removed again, so a failed attempt leaves nothing behind. */
    async issue(r: { jobId: string; ref: string; rev: number; hash: string; pdf: Blob }): Promise<ReportRow> {
      const path = `${orgId}/reports/${r.ref}-rev${r.rev}-${crypto.randomUUID().slice(0, 8)}.pdf`;
      const up = await sb.storage.from("photos").upload(path, r.pdf, { contentType: "application/pdf" });
      fail(up.error);
      const made = await sb.rpc("issue_report", {
        p_job: r.jobId,
        p_ref: r.ref,
        p_rev: r.rev,
        p_hash: r.hash,
        p_path: path,
        p_size: r.pdf.size,
      });
      if (made.error) {
        await sb.storage
          .from("photos")
          .remove([path])
          .catch(() => undefined);
        fail(made.error);
      }
      if (!made.data) throw new Error("The report wasn't saved. Try again.");
      // A new report hasn't been sent anywhere yet.
      return { ...made.data, report_sends: [] };
    },

    /** A job's reports, newest revision first, with their sends. */
    async reports(jobId: string): Promise<ReportRow[]> {
      return rows(
        await sb
          .from("service_reports")
          .select("*, report_sends(*)")
          .eq("job_id", jobId)
          .order("rev", { ascending: false }),
      );
    },

    /** Every report the business has issued, newest first. */
    async allReports(): Promise<ReportListRow[]> {
      return all((from, to) =>
        sb
          .from("service_reports")
          .select(
            "*, report_sends(*), jobs(id, type, date, engineer, systems(id, name, site_postcode, clients(name)))",
          )
          .eq("org_id", orgId)
          .order("issued_at", { ascending: false })
          .order("id")
          .range(from, to),
      );
    },

    async pdf(r: Pick<ReportRow, "pdf_file_id">): Promise<{ blob: Blob; path: string }> {
      const f = await sb.from("files").select("path").eq("id", r.pdf_file_id).single();
      fail(f.error);
      const path = one(f).path;
      const { data, error } = await sb.storage.from("photos").download(path);
      fail(error);
      return { blob: one({ data, error }), path };
    },

    /** Any stored image (photos, signatures), or null if it can't be read. */
    async fileBlob(fileId: string): Promise<Blob | null> {
      const f = await sb.from("files").select("path").eq("id", fileId).maybeSingle();
      const path = f.data?.path;
      if (!path) return null;
      const { data } = await sb.storage.from("photos").download(path);
      return data ?? null;
    },

    async logSend(reportId: string, via: SendRow["via"], to: string[] = []): Promise<void> {
      const { error } = await sb
        .from("report_sends")
        .insert({ org_id: orgId, report_id: reportId, via, sent_to: to.join(", ") });
      fail(error);
    },

    /**
     * Emails the report's PDF from "<business> <reports@airledger.co.uk>" through the send-report function, which
     * finds the PDF from the report itself and records the send once the email has gone.
     */
    async email(m: {
      report: ReportRow;
      filename: string;
      to: string[];
      cc: string[];
      subject: string;
      message: string;
      replyTo: string;
    }): Promise<{ reviewAsked: boolean }> {
      const data = await invoke<{ reviewAsked?: boolean }>(sb, "send-report", {
        reportId: m.report.id,
        filename: m.filename,
        to: m.to,
        cc: m.cc,
        subject: m.subject,
        message: m.message,
        replyTo: m.replyTo,
      });
      return { reviewAsked: !!data?.reviewAsked };
    },

    async settings(): Promise<ReportSettings> {
      const { data, error } = await sb
        .from("org_settings")
        .select("report_email, auto_email_reports, email, review_link, review_requests, review_gap_months")
        .eq("org_id", orgId)
        .maybeSingle();
      fail(error);
      const r = (data ?? {}) as Partial<ReportSettings>;
      return {
        report_email: r.report_email ?? "",
        auto_email_reports: !!r.auto_email_reports,
        email: r.email ?? "",
        review_link: r.review_link ?? "",
        review_requests: r.review_requests ?? true,
        review_gap_months: r.review_gap_months ?? 6,
      };
    },

    /** Owner only (the database refuses anyone else). */
    async saveSettings(s: Partial<Omit<ReportSettings, "email">>): Promise<void> {
      const { data, error } = await sb.from("org_settings").update(s).eq("org_id", orgId).select("org_id");
      fail(error);
      if (Array.isArray(data) && data.length === 0) throw new Error("Only an owner can change this.");
    },

    /** A customer email typed at sign-off is kept on the client if they had none. */
    async keepClientEmail(client: ClientRow | null, email: string): Promise<void> {
      if (!client || client.email || !email) return;
      changed(
        await sb.from("clients").update({ email }).eq("id", client.id).eq("org_id", orgId).select("id"),
      );
    },
  };
}

export type ReportsApi = ReturnType<typeof reportsApi>;
