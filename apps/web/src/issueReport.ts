// Makes a signed-off job's report: builds the PDF, fingerprints the record and stores both.
import { systemInfo } from "@airledger/domain";
import { formRows } from "./forms";
import type { Business } from "./api";
import { toDomain, type Assets, type ClientRow, type SystemRow } from "./data/assets";
import { type UnitRow } from "./data/units";
import { toJob, type JobListRow, type JobRecord } from "./data/jobs";
import { fingerprint, nextRef, snapshot, type ReportRow, type ReportsApi, type SignoffRow } from "./reports";
import { todayIso } from "./dates";

/** What a report is built from. The job page loads most of it already. */
export interface ReportCtx {
  job: JobListRow;
  record: JobRecord;
  system: SystemRow;
  units: UnitRow[];
  history: JobListRow[];
  settings: Parameters<typeof systemInfo>[2];
}

export async function buildAndIssue(a: {
  reports: ReportsApi;
  assets: Assets;
  business: Business;
  ctx: ReportCtx;
  client: ClientRow | null;
  signoff: Omit<SignoffRow, "job_id">;
  previous: ReportRow[];
}): Promise<ReportRow> {
  const { ctx } = a;
  const hash = await fingerprint(snapshot({ ...ctx, client: a.client }));
  const { ref, rev } = nextRef(ctx.job, a.previous, todayIso());
  const info = systemInfo(toDomain(ctx.system), ctx.history.map(toJob), ctx.settings, todayIso());
  const [profile, logo, engineerSig, customerSig, photos, rams, forms] = await Promise.all([
    a.assets.profile(),
    a.business.logoUrl
      ? fetch(a.business.logoUrl)
          .then((r) => (r.ok ? r.blob() : null))
          .catch(() => null)
      : Promise.resolve(null),
    a.reports.fileBlob(a.signoff.engineer_signature_file_id),
    a.signoff.customer_signature_file_id
      ? a.reports.fileBlob(a.signoff.customer_signature_file_id)
      : Promise.resolve(null),
    Promise.all((ctx.record.report?.photo_file_ids ?? []).map((id) => a.reports.fileBlob(id))),
    a.assets.jobRams(ctx.job.id, ctx.system.id).catch(() => []),
    a.reports.jobForms(ctx.job.id).catch(() => []),
  ]);
  const { reportPdf } = await import("./reportPdf");
  const pdf = await reportPdf({
    business: a.business.name,
    profile,
    client: a.client,
    system: ctx.system,
    units: ctx.units,
    job: ctx.job,
    record: ctx.record,
    info,
    signoff: a.signoff,
    images: { logo, engineerSig, customerSig, photos: photos.filter((b): b is Blob => !!b) },
    meta: { ref, rev, issuedAt: new Date().toISOString(), hash },
    rams: rams.map((x) => ({ name: x.doc.name, signed: x.signed })),
    forms: forms.map((f) => ({ name: f.name, rows: formRows(f) })),
  });
  return a.reports.issue({ jobId: ctx.job.id, ref, rev, hash, pdf });
}
