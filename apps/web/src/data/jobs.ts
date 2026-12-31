// Jobs, the materials catalogue and completion records (stage 5). Rows keep the database's column names;
// the to*() helpers turn them into the shapes packages/domain's rules read.
import type { Db, Row, Write } from "../supabase";
import type { Job, MaterialLine, Unit } from "@airledger/domain";
import type { UnitRow } from "./units";
import { all, changed, fail, maybe, one as only } from "../db";
import { materialsApi } from "./materials";
import { cylinderOptions } from "./cylinders";
import { teamApi } from "./team";

/**
 * `engineer_id`: Whose diary the job is in. engineer stays as the name printed on reports.
 * `customer_response`: The customer's answer in the portal: accepted, or asked for another time (with a note).
 * `sub_reply`: A subcontractor's answer to a job booked to them.
 */
export type JobRow = Pick<
  Row<"jobs">,
  | "id"
  | "system_id"
  | "type"
  | "status"
  | "date"
  | "time"
  | "duration_hrs"
  | "engineer"
  | "engineer_id"
  | "notes"
  | "materials_ordered"
  | "completed_at"
  | "completion_notes"
  | "billing"
  | "customer_response"
  | "customer_note"
  | "sub_reply"
  | "sub_reply_note"
>;

export type JobListRow = JobRow & {
  systems: {
    id: string;
    name: string;
    site_address: string;
    site_postcode: string;
    access_notes: string;
    client_id: string;
    clients: { name: string; contact_name?: string; phone?: string } | null;
  } | null;
  job_leak_checks: { performed: boolean } | { performed: boolean }[] | null;
  /** Who it's booked to, and whether they're a subcontractor. */
  people?: { name: string; sub?: boolean } | null;
};

export type PartRow = Pick<
  Row<"job_parts">,
  "material_id" | "name" | "sku" | "supplier" | "qty" | "raw_qty" | "extra"
>;

export type UnitCheckRow = Pick<
  Row<"job_unit_checks">,
  "unit_id" | "checks" | "off_coil" | "on_coil" | "amps" | "pressure" | "notes"
>;

/**
 * `added_cylinder`: Which cylinder the gas came from and went into (refrigerant log).
 */
export type LeakCheckRow = Pick<
  Row<"job_leak_checks">,
  | "performed"
  | "method"
  | "result"
  | "added_kg"
  | "recovered_kg"
  | "notes"
  | "added_cylinder"
  | "recovered_cylinder"
>;

export type CommissioningRow = Pick<
  Row<"job_commissioning">,
  | "pressure_bar"
  | "pressure_mins"
  | "pressure_held"
  | "vacuum_microns"
  | "decay_held"
  | "pipe_m"
  | "added_kg"
  | "customer_name"
  | "handover"
  | "added_cylinder"
>;

export type Completion = {
  date: string;
  engineer: string;
  type: string;
  duration_hrs: number | null;
  completion_notes: string;
  photo_file_ids: string[];
  unit_checks: UnitCheckRow[];
  leak_check: LeakCheckRow | null;
  commissioning: CommissioningRow | null;
  parts_used: PartRow[];
};

export type JobRecord = {
  checks: UnitCheckRow[];
  leak: LeakCheckRow | null;
  commissioning: CommissioningRow | null;
  ordered: PartRow[];
  used: PartRow[];
  /** The engineer's report and photos (a site record linked to the job). */
  report: { text: string; photo_file_ids: string[] } | null;
};

const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

export function toJob(r: JobRow & { job_leak_checks?: JobListRow["job_leak_checks"] }): Job {
  return {
    id: r.id,
    systemId: r.system_id,
    type: r.type,
    status: r.status,
    date: r.date ?? "",
    time: r.time?.slice(0, 5) ?? "",
    durationHrs: r.duration_hrs,
    notes: r.notes,
    materialsOrdered: r.materials_ordered,
    leakCheck: { performed: !!one(r.job_leak_checks)?.performed },
  };
}

export const toUnit = (u: UnitRow): Unit => ({
  id: u.id,
  systemId: u.system_id,
  role: u.role,
  indoorType: u.indoor_type ?? "",
  filterType: u.filter_type ?? "",
  controller: u.controller ?? "",
  condensatePump: u.condensate_pump,
});

export const toLine = (p: PartRow): MaterialLine => ({
  id: p.material_id ?? "",
  name: p.name,
  sku: p.sku,
  supplier: p.supplier,
  qty: Number(p.qty),
  raw: p.raw_qty ?? Number(p.qty),
  extra: p.extra,
});

export const toPart = (l: MaterialLine): PartRow => ({
  material_id: l.id || null,
  name: l.name,
  sku: l.sku ?? "",
  supplier: l.supplier === "Unassigned" ? "" : (l.supplier ?? ""),
  qty: l.qty,
  raw_qty: l.raw ?? null,
  extra: !!l.extra,
});

const JOB_LIST =
  "id, system_id, type, status, date, time, duration_hrs, engineer, engineer_id, notes, materials_ordered, completed_at, completion_notes, billing, customer_response, customer_note, sub_reply, sub_reply_note, job_leak_checks(performed), systems(id, name, site_address, site_postcode, access_notes, client_id, clients(name, contact_name, phone)), people(name, sub)";

/** userId is the signed-in user, for "my" jobs and calendar. */
export function jobsApi(sb: Db, orgId: string, userId = "") {
  /**
   * Emails the engineer a calendar invite, an update or a cancellation for the job, so it's in their own
   * calendar without any setup. Runs in the background: a failed email never stops the booking.
   */
  function invite(jobId: string) {
    void Promise.resolve()
      .then(() => sb.functions.invoke("job-invite", { body: { job: jobId } }))
      .then((r) => r?.error && console.warn("Calendar invite not sent", r.error))
      .catch((e: unknown) => console.warn("Calendar invite not sent", e));
    // Customers with portal access get the visit by email too, with a link to accept it.
    void Promise.resolve()
      .then(() => sb.functions.invoke("portal-notify", { body: { job: jobId } }))
      .then((r) => r?.error && console.warn("Customer email not sent", r.error))
      .catch((e: unknown) => console.warn("Customer email not sent", e));
  }
  return {
    ...materialsApi(sb, orgId),
    ...teamApi(sb, orgId, userId),
    ...cylinderOptions(sb, orgId),
    userId,
    orgId,
    /** Every job in the business, soonest first, with its install and client. */
    async jobs(): Promise<JobListRow[]> {
      return all((from, to) =>
        sb
          .from("jobs")
          .select(JOB_LIST)
          .eq("org_id", orgId)
          .is("deleted_at", null)
          .order("date", { ascending: true })
          .order("time", { ascending: true })
          .order("id")
          .range(from, to),
      );
    },

    async systemJobs(systemId: string): Promise<JobListRow[]> {
      return all((from, to) =>
        sb
          .from("jobs")
          .select(JOB_LIST)
          .eq("org_id", orgId)
          .eq("system_id", systemId)
          .is("deleted_at", null)
          .order("date", { ascending: false })
          .order("id")
          .range(from, to),
      );
    },

    /** Every live job on these installs, newest first: what a client's due dates need (review B4). */
    async jobsForSystems(systemIds: string[]): Promise<JobListRow[]> {
      if (!systemIds.length) return [];
      return all((from, to) =>
        sb
          .from("jobs")
          .select(JOB_LIST)
          .eq("org_id", orgId)
          .in("system_id", systemIds)
          .is("deleted_at", null)
          .order("date", { ascending: false })
          .order("id")
          .range(from, to),
      );
    },

    async job(id: string): Promise<JobListRow | null> {
      return maybe(await sb.from("jobs").select(JOB_LIST).eq("org_id", orgId).eq("id", id).maybeSingle());
    },

    async saveJob(row: Write<"jobs">) {
      const { id, ...fields } = row;
      const q = id
        ? sb.from("jobs").update(fields).eq("id", id).eq("org_id", orgId).select("id").single()
        : sb
            .from("jobs")
            .insert({ ...fields, org_id: orgId })
            .select("id")
            .single();
      const saved = only(await q).id;
      invite(saved);
      return saved;
    },

    /** Marks the customer's portal request this job was booked from as booked; one withdrawn or dealt with meanwhile is left as it is (review B16). */
    async linkRequest(requestId: string, jobId: string): Promise<void> {
      const { data, error } = await sb
        .from("service_requests")
        .update({ status: "booked", job_id: jobId })
        .eq("id", requestId)
        .eq("org_id", orgId)
        .eq("status", "requested")
        .select("id");
      fail(error);
      if (!data?.length)
        throw new Error(
          "The job is booked, but the customer's request had already been withdrawn or dealt with, so it isn't linked.",
        );
    },

    /** Reschedule: a new date, and optionally a new engineer (from dragging on the schedule). */
    async move(id: string, date: string, engineer?: { id: string | null; name: string }): Promise<void> {
      const fields = engineer ? { date, engineer_id: engineer.id, engineer: engineer.name } : { date };
      changed(await sb.from("jobs").update(fields).eq("id", id).eq("org_id", orgId).select("id"));
      invite(id);
    },

    async setStatus(id: string, status: JobRow["status"]): Promise<void> {
      changed(await sb.from("jobs").update({ status }).eq("id", id).eq("org_id", orgId).select("id"));
      invite(id);
    },

    /** Owner only (the database refuses anyone else). */
    async deleteJob(id: string): Promise<void> {
      const { data, error } = await sb
        .from("jobs")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", id)
        .eq("org_id", orgId)
        .select("id");
      fail(error);
      if (Array.isArray(data) && data.length === 0) throw new Error("Only an owner can delete a job.");
      invite(id);
    },

    /** What was recorded on a job: unit checks, leak check or commissioning, and parts. */
    async record(jobId: string): Promise<JobRecord> {
      const [checks, leak, comm, parts, report] = await Promise.all([
        sb.from("job_unit_checks").select("*").eq("org_id", orgId).eq("job_id", jobId),
        sb.from("job_leak_checks").select("*").eq("org_id", orgId).eq("job_id", jobId).maybeSingle(),
        sb.from("job_commissioning").select("*").eq("org_id", orgId).eq("job_id", jobId).maybeSingle(),
        sb.from("job_parts").select("*").eq("org_id", orgId).eq("job_id", jobId).order("position"),
        sb
          .from("site_records")
          .select("text, photo_file_ids")
          .eq("org_id", orgId)
          .eq("job_id", jobId)
          .in("kind", ["Service report", "Install / commissioning report"])
          .order("created_at")
          .range(0, 0),
      ]);
      for (const r of [checks, leak, comm, parts, report]) fail(r.error);
      const all = (parts.data ?? []) as (PartRow & { list: string })[];
      return {
        checks: checks.data ?? [],
        leak: leak.data ?? null,
        commissioning: comm.data ?? null,
        ordered: all.filter((p) => p.list === "ordered"),
        used: all.filter((p) => p.list === "used"),
        report: ((report.data ?? []) as JobRecord["report"][])[0] ?? null,
      };
    },

    async complete(jobId: string, c: Completion): Promise<void> {
      const { error } = await sb.rpc("complete_job", { p_job: jobId, p: c });
      fail(error);
    },

    async markPartsOrdered(jobId: string, parts: PartRow[]): Promise<void> {
      const { error } = await sb.rpc("mark_parts_ordered", { p_job: jobId, p_parts: parts });
      fail(error);
    },
  };
}

export type JobsApi = ReturnType<typeof jobsApi>;
