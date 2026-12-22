// What booking, viewing and completing a job all need: the install, its units, rules, people and parts.
import { jobMaterials, materialsForJob, systemInfo, type MaterialLine } from "@airledger/domain";
import { toDomain, type Assets } from "../../data/assets";
import { toSettings } from "../../data/orgSettings";
import { toJob, toLine, toUnit, type JobRecord, type JobRow, type JobsApi } from "../../data/jobs";
import { toMaterial } from "../../data/materials";
import { type CylinderOption } from "../../data/cylinders";
import { todayIso } from "../../dates";
import { useLoad } from "../../useLoad";

export function useJobContext(assets: Assets, jobs: JobsApi, systemId: string | null | undefined) {
  return useLoad(async () => {
    if (!systemId) return null;
    const [system, units, history, materials, settings, cylinders] = await Promise.all([
      assets.system(systemId),
      assets.units(systemId),
      jobs.systemJobs(systemId),
      jobs.materials(),
      assets.ruleSettings(),
      // Not needed to complete a job, so a failure (no signal, nothing cached) just hides the cylinder picker.
      jobs.cylinders().catch((): CylinderOption[] => []),
    ]);
    if (!system) return null;
    return { system, units, history, materials, settings: toSettings(settings), cylinders };
  }, [assets, jobs, systemId]);
}

export type Ctx = NonNullable<ReturnType<typeof useJobContext>["value"]>;

/** The parts list: frozen when ordered, what was used once completed, otherwise worked out from the catalogue. */
export function partsFor(j: JobRow, ctx: Ctx, record: JobRecord | undefined): MaterialLine[] {
  const job = {
    ...toJob(j),
    materialsSnapshot: record?.ordered.length ? record.ordered.map(toLine) : null,
    ...(record && j.status === "completed" ? { materialsUsed: record.used.map(toLine) } : {}),
  };
  return jobMaterials(job, () =>
    materialsForJob(
      job,
      ctx.units.map(toUnit),
      systemInfo(toDomain(ctx.system), ctx.history.map(toJob), ctx.settings, todayIso()),
      ctx.materials.map(toMaterial),
      todayIso(),
    ),
  );
}
