// Jobs, the materials catalogue and completion records (stage 5). Rows keep the database's column names;
// the to*() helpers turn them into the shapes packages/domain's rules read.
import type { CataloguePart } from "./catalogue";
import type { Db, Row, Write } from "./supabase";
import type { Job, Material, MaterialLine, Unit } from "@airledger/domain";
import type { New, UnitRow } from "./assets";
import { appOrigin } from "./native";
import { all, changed, fail, maybe, one as only, rows } from "./db";

export const CHECKS = {
  filters: "Filters cleaned or replaced",
  coil: "Coils cleaned and sanitised",
  drain: "Condensate drain tested",
  fan: "Fans and louvres checked",
  electrical: "Electrical checks",
  operation: "Heat and cool operation tested",
} as const;
export const INSTALL_CHECKS = {
  mounted: "Mounted level and secure",
  pipework: "Pipework insulated and clipped",
  drain: "Condensate fall and drain tested",
  electrical: "Electrical tests and isolation",
  operation: "Heat and cool operation tested",
  sticker: "Asset label fitted",
  handoverU: "Controls shown to customer",
} as const;
export const ALL_CHECKS: Record<string, string> = { ...CHECKS, ...INSTALL_CHECKS };
/** Checks that only make sense on an indoor unit. */
export const INDOOR_ONLY = ["filters", "drain", "handoverU"];

export const LEAK_METHODS = [
  "Direct – electronic detector",
  "Direct – bubble solution",
  "Indirect – pressure/temperature analysis",
  "Automatic leak detection system",
] as const;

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

export type MaterialRow = Pick<
  Row<"materials">,
  "id" | "name" | "supplier" | "sku" | "applies_to" | "qty_per" | "needed_when" | "active"
>;

/** Someone who can be booked on jobs. user_id is empty until they've joined with their invite. */
/**
 * `sub`: A subcontractor: sees only the jobs booked to them.
 */
export type PersonRow = Pick<
  Row<"people">,
  "id" | "user_id" | "name" | "email" | "phone" | "fgas_cert" | "active" | "sub" | "company"
>;

/** Everyone, or the people a feed is for: the calendar app links for a calendar feed. */
export function calendarUrls(
  token: string,
  name: string,
  origin = appOrigin(),
  server = (import.meta.env.VITE_CALENDAR_URL as string | undefined)?.trim(),
) {
  // The live app is static files, so its links go to the calendar server function; beta's Worker answers /cal/.
  const https = server ? `${server.replace(/\/$/, "")}/${token}.ics` : `${origin}/cal/${token}.ics`;
  const webcal = https.replace(/^https?:/, "webcal:");
  return {
    https,
    apple: webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    outlook: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=${encodeURIComponent(name)}`,
    outlookWork: `https://outlook.office.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=${encodeURIComponent(name)}`,
  };
}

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

export type CylinderOption = Pick<Row<"cylinders">, "id" | "code" | "refrigerant" | "kind" | "status">;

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

export const toMaterial = (m: MaterialRow): Material => ({
  id: m.id,
  name: m.name,
  supplier: m.supplier,
  sku: m.sku,
  appliesTo: m.applies_to,
  qtyPer: m.qty_per,
  when: m.needed_when,
  active: m.active,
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
  "*, job_leak_checks(performed), systems(id, name, site_address, site_postcode, access_notes, client_id, clients(name, contact_name, phone)), people(name, sub)";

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
          .in("system_id", systemIds)
          .is("deleted_at", null)
          .order("date", { ascending: false })
          .order("id")
          .range(from, to),
      );
    },

    async job(id: string): Promise<JobListRow | null> {
      return maybe(await sb.from("jobs").select(JOB_LIST).eq("id", id).maybeSingle());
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

    /** A customer's portal request that this job was booked from. */
    /** Marks a waiting request booked; one withdrawn or dealt with meanwhile is left as it is (review B16). */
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
        sb.from("job_unit_checks").select("*").eq("job_id", jobId),
        sb.from("job_leak_checks").select("*").eq("job_id", jobId).maybeSingle(),
        sb.from("job_commissioning").select("*").eq("job_id", jobId).maybeSingle(),
        sb.from("job_parts").select("*").eq("job_id", jobId).order("position"),
        sb
          .from("site_records")
          .select("text, photo_file_ids")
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

    /** Common AC parts, to pick from when adding to the materials list or a job. */
    async partCatalogue(): Promise<CataloguePart[]> {
      const parts = await all((from, to) =>
        sb
          .from("part_catalogue")
          .select("name, applies_to, qty_per, needed_when")
          .order("name")
          .range(from, to),
      );
      return parts.map((x) => ({ ...x, qty_per: Number(x.qty_per) }));
    },
    /** The business's cylinders, to pick which one gas came from or went into. */
    async cylinders(): Promise<CylinderOption[]> {
      return rows(
        await sb
          .from("cylinders")
          .select("id, code, refrigerant, kind, status")
          .eq("org_id", orgId)
          .order("code"),
      );
    },
    async materials(): Promise<MaterialRow[]> {
      return all((from, to) =>
        sb
          .from("materials")
          .select("id, name, supplier, sku, applies_to, qty_per, needed_when, active")
          .eq("org_id", orgId)
          .is("deleted_at", null)
          .order("name")
          .order("id")
          .range(from, to),
      );
    },

    /** Owner only. */
    async saveMaterial(row: Write<"materials">): Promise<void> {
      const { id, ...fields } = row;
      const q = id
        ? sb.from("materials").update(fields).eq("id", id).eq("org_id", orgId).select("id")
        : sb
            .from("materials")
            .insert({ ...fields, org_id: orgId })
            .select("id");
      const { data, error } = await q;
      fail(error);
      if (Array.isArray(data) && data.length === 0) throw new Error("Only an owner can change materials.");
    },

    async deleteMaterial(id: string): Promise<void> {
      changed(
        await sb
          .from("materials")
          .update({ deleted_at: new Date().toISOString() })
          .eq("id", id)
          .eq("org_id", orgId)
          .select("id"),
      );
    },

    /** The team: everyone who can be booked on a job, active first, then by name. */
    async people(): Promise<PersonRow[]> {
      return rows(
        await sb
          .from("people")
          .select("id, user_id, name, email, phone, fgas_cert, active, sub, company")
          .eq("org_id", orgId)
          .order("active", { ascending: false })
          .order("name"),
      );
    },

    /** The signed-in user's own row in the team, if they have one. */
    async me(): Promise<PersonRow | null> {
      return (await this.people()).find((x) => x.active && x.user_id === userId) ?? null;
    },

    /** Owners add and edit anyone; people can edit their own phone and F-gas certificate. */
    async savePerson(
      row: New<Omit<PersonRow, "user_id" | "sub" | "company">> & Partial<Pick<PersonRow, "sub" | "company">>,
    ): Promise<string> {
      const { id, name, email, phone, fgas_cert, active, sub, company } = row;
      const fields = {
        name,
        email,
        phone,
        fgas_cert,
        active,
        ...(sub === undefined ? {} : { sub }),
        ...(company === undefined ? {} : { company }),
      };
      const q = id
        ? sb.from("people").update(fields).eq("id", id).eq("org_id", orgId).select("id")
        : sb
            .from("people")
            .insert({ ...fields, org_id: orgId })
            .select("id");
      const { data, error } = await q;
      if (error?.message.includes("people_org_email"))
        throw new Error("Someone in the team already has that email address.");
      fail(error);
      const rows = (Array.isArray(data) ? data : data ? [data] : []) as { id: string }[];
      if (!rows[0]) throw new Error("Only an owner can change someone else's details.");
      return rows[0].id;
    },

    /** Owner: an invite link locked to the person's email. A new one replaces any unused one. */
    async invitePerson(personId: string): Promise<string> {
      return only(await sb.rpc("invite_person", { p_person: personId }));
    },

    /** The private calendar feed token for a person, or for every job (null, owners only). */
    async calendarToken(personId: string | null, renew = false): Promise<string> {
      return only(
        await sb.rpc("calendar_link", {
          p_org: orgId,
          p_person: personId,
          p_new: renew,
        }),
      );
    },

    async defaultEngineer(): Promise<string> {
      const { data, error } = await sb
        .from("org_settings")
        .select("default_engineer")
        .eq("org_id", orgId)
        .maybeSingle();
      fail(error);
      return data?.default_engineer ?? "";
    },
  };
}

export type JobsApi = ReturnType<typeof jobsApi>;
