// The whole business at a glance: every install with its client, units, jobs, contacts, due status and
// F-gas figures. Home, Reminders, Orders and the asset register all read this one load.
import {
  addDays,
  aggregateOrder,
  dueStatus,
  formatDate,
  jobMaterials,
  materialsForJob,
  siteShort,
  systemInfo,
  unitsSummary,
  type DueStatus,
  type MaterialLine,
  type SystemInfo,
} from "@airledger/domain";
import { fillTemplate, toSettings, type ReminderSettings } from "./data/orgSettings";
import { toDomain, type Assets, type ClientRow, type SystemRow } from "./data/assets";
import { type ContactLogRow } from "./data/contactLog";
import { type UnitRow, unitWarrantyEnd } from "./data/units";
import { toJob, toUnit, type JobListRow, type JobsApi } from "./data/jobs";
import { toMaterial, type MaterialRow } from "./data/materials";

export type SiteView = {
  system: SystemRow;
  client: ClientRow | null;
  units: UnitRow[];
  jobs: JobListRow[];
  contacts: ContactLogRow[];
  info: SystemInfo;
  status: DueStatus;
};

export type Overview = {
  sites: SiteView[];
  jobs: JobListRow[];
  materials: MaterialRow[];
  templates: ReminderSettings;
  /** How many days before a service is due it shows as coming up. */
  leadDays: number;
  today: string;
};

export async function loadOverview(assets: Assets, jobs: JobsApi, today: string): Promise<Overview> {
  const [systems, clients, jobRows, contacts, rules, units, materials, templates] = await Promise.all([
    assets.allSystems(),
    assets.clients(),
    jobs.jobs(),
    assets.contactLogs(),
    assets.ruleSettings(),
    assets.allUnits(),
    jobs.materials(),
    assets.reminderSettings(),
  ]);
  const settings = toSettings(rules);
  const group = <T>(rows: T[], key: (r: T) => string) => {
    const m = new Map<string, T[]>();
    for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
    return m;
  };
  const unitsBy = group(units, (u) => u.system_id);
  const jobsBy = group(jobRows, (j) => j.system_id);
  const contactsBy = group(contacts, (c) => c.system_id);
  const clientsById = new Map(clients.map((c) => [c.id, c as ClientRow]));
  const sites = systems.map((system) => {
    const sysContacts = contactsBy.get(system.id) ?? [];
    const sys = {
      ...toDomain(system),
      contactLog: sysContacts.map((c) => ({ date: c.date, method: c.method, note: c.note })),
    };
    const sysJobs = jobsBy.get(system.id) ?? [];
    const info = systemInfo(sys, sysJobs.map(toJob), settings, today);
    return {
      system,
      client: clientsById.get(system.client_id) ?? null,
      units: unitsBy.get(system.id) ?? [],
      jobs: sysJobs,
      contacts: sysContacts,
      info,
      status: dueStatus(sys, info, settings, today),
    };
  });
  return {
    sites,
    jobs: jobRows,
    materials,
    templates,
    leadDays: Number.isFinite(Number(settings.reminderLeadDays)) ? Number(settings.reminderLeadDays) : 30,
    today,
  };
}

/** The reminder email and text for an install, from the business's templates. */
export function reminderMessages(
  site: SiteView,
  t: ReminderSettings,
  businessName: string,
  engineer: string,
) {
  const c = site.client;
  const map = {
    contact: (c?.contact_name || c?.name || "").split(" ")[0] || "there",
    client: c?.name ?? "",
    site: siteShort(toDomain(site.system)),
    dueDate: formatDate(site.info.nextDue),
    units: unitsSummary(site.units.map(toUnit)),
    phone: t.phone || "[your number]",
    engineer: engineer || t.default_engineer,
    business: t.trading_as || businessName,
  };
  return {
    subject: fillTemplate(t.email_subject, map),
    email: fillTemplate(t.email_body, map),
    sms: fillTemplate(t.sms_body, map),
  };
}

export type OrderJob = {
  job: JobListRow;
  site: SiteView;
  lines: MaterialLine[];
};

/** Booked jobs from today to `days` ahead whose parts aren't ordered yet, each with its parts list. */
export function jobsToOrder(o: Overview, days: number): OrderJob[] {
  const until = addDays(o.today, days);
  const byId = new Map(o.sites.map((s) => [s.system.id, s]));
  const catalogue = o.materials.map(toMaterial);
  return o.jobs
    .filter(
      (j) => j.status === "booked" && !j.materials_ordered && j.date && j.date >= o.today && j.date <= until,
    )
    .flatMap((j) => {
      const site = byId.get(j.system_id);
      if (!site) return [];
      const job = toJob(j);
      const lines = jobMaterials(job, () =>
        materialsForJob(job, site.units.map(toUnit), site.info, catalogue, o.today),
      );
      return lines.length ? [{ job: j, site, lines }] : [];
    });
}

/** The order for a set of jobs, one list per supplier. */
export function bySupplier(list: OrderJob[]): [string, MaterialLine[]][] {
  const total = aggregateOrder(list.map((x) => x.lines));
  const m = new Map<string, MaterialLine[]>();
  for (const l of total) m.set(l.supplier || "Unassigned", [...(m.get(l.supplier || "Unassigned") ?? []), l]);
  return [...m.entries()].sort(([a], [b]) =>
    a === "Unassigned" ? 1 : b === "Unassigned" ? -1 : a.localeCompare(b),
  );
}

export type WarrantyAlert = {
  unit: UnitRow;
  site: SiteView;
  end: string;
  why: "ending" | "unregistered";
};

/**
 * Warranties to act on: ones running out in the next 60 days, and units installed in the last 60 days that
 * haven't been registered with the manufacturer (most want it within 30 days, or the extended warranty is lost).
 */
export function warrantyAlerts(o: Pick<Overview, "sites" | "today">, days = 60): WarrantyAlert[] {
  const soon = addDays(o.today, days);
  const since = addDays(o.today, -days);
  const out: WarrantyAlert[] = [];
  for (const site of o.sites)
    for (const unit of site.units) {
      const end = unitWarrantyEnd(unit, site.info.warrantyEnd);
      if (!end || end < o.today) continue;
      const fitted = site.system.install_date ?? unit.created_at?.slice(0, 10) ?? "";
      if (end <= soon) out.push({ unit, site, end, why: "ending" });
      else if (!unit.warranty_registered && fitted >= since)
        out.push({ unit, site, end, why: "unregistered" });
    }
  return out.sort((a, b) =>
    a.why === b.why ? a.end.localeCompare(b.end) : a.why === "unregistered" ? -1 : 1,
  );
}
