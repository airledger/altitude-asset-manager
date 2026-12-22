// Turning the complete-job form into the record that's saved.
import { isInstallType, type MaterialLine } from "@airledger/domain";
import { CHECKS, INSTALL_CHECKS } from "../../checks";
import { toPart, type Completion } from "../../data/jobs";
import type { UnitRow } from "../../data/units";
import { todayIso } from "../../dates";
import { readForm } from "../../fields";

/** What's ticked on each unit: installs have their own list. */
export const checksFor = (type: string) => (isInstallType(type) ? INSTALL_CHECKS : CHECKS);

/** Reads the form as filled in. `photos` are the ones already saved with the job; new ones are added once uploaded. */
export function buildCompletion(
  form: HTMLFormElement,
  a: { type: string; units: Pick<UnitRow, "id">[]; parts: MaterialLine[]; photos: string[] },
): Completion {
  const f = readForm(form);
  const data = new FormData(form);
  const install = isInstallType(a.type);
  const checks = checksFor(a.type);
  return {
    date: f.text("date") || todayIso(),
    engineer: f.text("engineer"),
    type: a.type,
    duration_hrs: f.num("duration_hrs"),
    completion_notes: f.text("completion_notes"),
    photo_file_ids: a.photos,
    unit_checks: a.units.map((u) => ({
      unit_id: u.id,
      checks: Object.keys(checks).filter((k) => data.get(`ck-${u.id}-${k}`) === "on"),
      off_coil: f.num(`off-${u.id}`),
      on_coil: f.num(`on-${u.id}`),
      amps: f.num(`amps-${u.id}`),
      pressure: f.num(`pressure-${u.id}`),
      notes: f.text(`notes-${u.id}`),
    })),
    // A check that wasn't carried out has no method or result (review B10). Gas is kept either way: what
    // left or went into a cylinder is an F-gas record, and is billed, with or without a leak check.
    leak_check: install
      ? null
      : {
          performed: f.bool("lc_performed"),
          method: f.bool("lc_performed") ? f.text("lc_method") : "",
          result: !f.bool("lc_performed") ? null : f.text("lc_result") === "fail" ? "fail" : "pass",
          added_kg: f.num("lc_added"),
          recovered_kg: f.num("lc_recovered"),
          notes: f.text("lc_notes"),
          added_cylinder: f.orNull("lc_added_cyl"),
          recovered_cylinder: f.orNull("lc_recovered_cyl"),
        },
    commissioning: install
      ? {
          pressure_bar: f.num("cm_pressure"),
          pressure_mins: f.num("cm_mins"),
          pressure_held: f.bool("cm_held"),
          vacuum_microns: f.num("cm_vacuum"),
          decay_held: f.bool("cm_decay"),
          pipe_m: f.num("cm_pipe"),
          added_kg: f.num("cm_added"),
          customer_name: f.text("cm_customer"),
          handover: f.bool("cm_handover"),
          added_cylinder: f.orNull("cm_added_cyl"),
        }
      : null,
    parts_used: a.parts.map(toPart),
  };
}
