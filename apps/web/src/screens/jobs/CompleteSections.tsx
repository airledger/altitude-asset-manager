// The parts of the complete-job form: each unit's checks, then commissioning or the leak check.
import { fgasKnown, isInstallType, type SystemInfo } from "@airledger/domain";
import { INDOOR_ONLY, LEAK_METHODS } from "../../checks";
import type { CommissioningRow, LeakCheckRow, UnitCheckRow } from "../../data/jobs";
import type { UnitRow } from "../../data/units";
import { Check, Pick, Text } from "../../fields";
import { cylinderName, pickable } from "../../refrigerant";
import { unitTitle } from "../../units";
import { checksFor } from "./completion";
import type { Ctx } from "./useJobContext";

/** Which cylinder gas came from or went into, for the refrigerant log. Hidden until the business adds one. */
function CylinderPick(p: {
  name: string;
  label: string;
  kind: "new" | "recovery";
  ctx: Ctx;
  value: string | null | undefined;
}) {
  const list = pickable(p.ctx.cylinders, p.kind, p.ctx.system.refrigerant, p.value);
  if (!list.length) return null;
  return (
    <label>
      {p.label}
      <select name={p.name} defaultValue={p.value ?? ""}>
        <option value="">Not recorded</option>
        {list.map((c) => (
          <option key={c.id} value={c.id}>
            {cylinderName(c)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Checks, readings and notes for each unit. A job being completed for the first time starts with every check ticked. */
export function UnitChecks(p: { units: UnitRow[]; type: string; saved: UnitCheckRow[]; wasDone: boolean }) {
  const { wasDone } = p;
  const install = isInstallType(p.type);
  const checks = checksFor(p.type);
  const prior = new Map(p.saved.map((c) => [c.unit_id, c]));
  return (
    <section className="card">
      <h2>Units</h2>
      {p.units.length === 0 && <p className="note">No units on this install yet.</p>}
      {p.units.map((u) => {
        const c = prior.get(u.id);
        const ticked = (k: string) => (c ? c.checks.includes(k) : !wasDone);
        // Fields reset only when the check set changes, not on every type change (review B10).
        return (
          <fieldset key={`${u.id}-${install ? "install" : "service"}`} className="unitcheck">
            <legend>
              <span className="assetno">#{u.asset_no}</span> {unitTitle(u)}
              {u.location && <span className="note"> · {u.location}</span>}
            </legend>
            <div className="ticks">
              {Object.entries(checks)
                .filter(([k]) => u.role === "indoor" || !INDOOR_ONLY.includes(k))
                .map(([k, label]) => (
                  <Check key={k} name={`ck-${u.id}-${k}`} label={label} value={ticked(k)} />
                ))}
            </div>
            <div className="grid2">
              {u.role === "indoor" ? (
                <>
                  <Text name={`off-${u.id}`} label="Off-coil temp (°C)" type="number" value={c?.off_coil} />
                  <Text
                    name={`on-${u.id}`}
                    label="On-coil / return temp (°C)"
                    type="number"
                    value={c?.on_coil}
                  />
                </>
              ) : (
                <>
                  <Text name={`amps-${u.id}`} label="Running current (A)" type="number" value={c?.amps} />
                  <Text
                    name={`pressure-${u.id}`}
                    label="Suction pressure (bar)"
                    type="number"
                    value={c?.pressure}
                  />
                </>
              )}
            </div>
            <Text name={`notes-${u.id}`} label="Notes or defects" value={c?.notes} />
          </fieldset>
        );
      })}
    </section>
  );
}

export function CommissioningSection({ cm, ctx }: { cm: CommissioningRow | null; ctx: Ctx }) {
  return (
    <section className="card">
      <h2>Commissioning</h2>
      <div className="grid2">
        <Text
          name="cm_pressure"
          label="Nitrogen pressure test (bar)"
          type="number"
          value={cm?.pressure_bar}
        />
        <Text name="cm_mins" label="Held for (minutes)" type="number" value={cm?.pressure_mins} />
        <Text name="cm_vacuum" label="Vacuum achieved (microns)" type="number" value={cm?.vacuum_microns} />
        <Text name="cm_pipe" label="Pipe run (m)" type="number" value={cm?.pipe_m} />
        <Text
          name="cm_added"
          label="Extra refrigerant charged (kg)"
          type="number"
          value={cm?.added_kg ?? ctx.system.added_charge_kg}
        />
        <CylinderPick
          name="cm_added_cyl"
          label="Charged from cylinder"
          kind="new"
          ctx={ctx}
          value={cm?.added_cylinder}
        />
        <Text name="cm_customer" label="Customer name (handover)" value={cm?.customer_name} />
      </div>
      <div className="ticks">
        <Check name="cm_held" label="Pressure test held" value={cm?.pressure_held ?? true} />
        <Check name="cm_decay" label="Vacuum decay test held" value={cm?.decay_held ?? true} />
        <Check
          name="cm_handover"
          label="Controls shown, manuals and warranty left with the customer"
          value={cm?.handover ?? true}
        />
      </div>
      <p className="note">Saving sets the install date, extra charge and who commissioned it.</p>
    </section>
  );
}

export function LeakCheckSection({
  lc,
  ctx,
  fgas,
  due,
}: {
  lc: LeakCheckRow | null;
  ctx: Ctx;
  fgas: SystemInfo["fgas"];
  /** A leak check is due on this visit, so it starts ticked. */
  due: boolean;
}) {
  return (
    <section className="card">
      <div className="row spread">
        <h2>Leak check</h2>
        {!fgasKnown(fgas) ? (
          <span className="pill">Can't tell if required: refrigerant or charge missing</span>
        ) : (
          fgas.required && <span className="pill amber">Required every {fgas.months} months</span>
        )}
      </div>
      <Check name="lc_performed" label="Leak check carried out" value={lc ? lc.performed : due} />
      <div className="grid2">
        <Pick name="lc_method" label="Method" value={lc?.method || LEAK_METHODS[0]} options={LEAK_METHODS} />
        <label>
          Result
          <select name="lc_result" defaultValue={lc?.result ?? "pass"}>
            <option value="pass">No leaks found</option>
            <option value="fail">Leak found</option>
          </select>
        </label>
        <Text name="lc_added" label="Refrigerant added (kg)" type="number" value={lc?.added_kg} />
        <Text name="lc_recovered" label="Refrigerant recovered (kg)" type="number" value={lc?.recovered_kg} />
        <CylinderPick
          name="lc_added_cyl"
          label="Added from cylinder"
          kind="new"
          ctx={ctx}
          value={lc?.added_cylinder}
        />
        <CylinderPick
          name="lc_recovered_cyl"
          label="Recovered into cylinder"
          kind="recovery"
          ctx={ctx}
          value={lc?.recovered_cylinder}
        />
      </div>
      <Text name="lc_notes" label="Leak notes" value={lc?.notes} />
    </section>
  );
}
