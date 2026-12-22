// Completing a job on site: checks, readings, leak check or commissioning, parts and photos.
import { addDays, isInstallType, JOB_TYPES, systemInfo, type MaterialLine } from "@airledger/domain";
import { useState, type FormEvent } from "react";
import { toDomain, type Assets } from "../../data/assets";
import { Area, Check, Pick, readForm, Text } from "../../fields";
import { Icon } from "../../icons";
import { CHECKS, INDOOR_ONLY, INSTALL_CHECKS, LEAK_METHODS } from "../../checks";
import {
  toJob,
  toPart,
  type JobListRow,
  type JobRecord,
  type JobsApi,
  type Completion,
} from "../../data/jobs";
import { enqueue, enqueuePhotos, sendOrSave } from "../../outbox";
import { shrinkPhoto } from "../../photos";
import { Loading } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import { cylinderName, pickable } from "../../refrigerant";
import type { CataloguePart } from "../../catalogue";
import { todayIso } from "../../dates";
import { useLoad } from "../../useLoad";
import { unitTitle } from "../../units";
import { type Ctx, partsFor } from "./useJobContext";

/** A part that isn't on the materials list: type it (or pick a common one) and add it to the job. */
function OtherPart(p: { names: string[]; add: (name: string) => void }) {
  const [name, setName] = useState("");
  const add = () => {
    if (!name.trim()) return;
    p.add(name.trim());
    setName("");
  };
  return (
    <div className="row">
      <label className="grow">
        Another part
        <input
          list="other-parts"
          autoComplete="off"
          value={name}
          placeholder="Type or pick a part"
          onChange={(e) => setName(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <datalist id="other-parts">
          {p.names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      </label>
      <button type="button" className="btn" disabled={!name.trim()} onClick={add}>
        Add
      </button>
    </div>
  );
}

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

export function CompleteJob(p: {
  assets: Assets;
  jobs: JobsApi;
  job: JobListRow;
  ctx: Ctx;
  record: JobRecord;
  done: (how: "sent" | "saved") => void;
}) {
  const { job: j, ctx, record } = p;
  const wasDone = j.status === "completed";
  const [type, setType] = useState(j.type);
  const install = isInstallType(type);
  const checks = install ? INSTALL_CHECKS : CHECKS;
  const info = systemInfo(toDomain(ctx.system), ctx.history.map(toJob), ctx.settings, todayIso());
  const leakDue =
    type === "Leak check" ||
    (info.fgas.required && !!info.nextLeakCheck && info.nextLeakCheck <= addDays(j.date || todayIso(), 31));
  const [parts, setParts] = useState<MaterialLine[]>(() => partsFor(j, ctx, record).map((m) => ({ ...m })));
  const [photos, setPhotos] = useState<File[]>([]);
  const { busy, error, run } = useAction();
  const prior = new Map(record.checks.map((c) => [c.unit_id, c]));
  const lc = record.leak;
  const cm = record.commissioning;
  const engineer = useLoad(() => p.jobs.defaultEngineer(), [p.jobs]);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = readForm(form);
    const data = new FormData(form);
    void run(async () => {
      const kept = record.report?.photo_file_ids ?? [];
      const completion: Completion = {
        date: f.text("date") || todayIso(),
        engineer: f.text("engineer"),
        type,
        duration_hrs: f.num("duration_hrs"),
        completion_notes: f.text("completion_notes"),
        photo_file_ids: kept,
        unit_checks: ctx.units.map((u) => ({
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
        parts_used: parts.map(toPart),
      };
      const label = [type, j.systems?.clients?.name].filter(Boolean).join(" · ");
      // Shrunk on the phone first (spec F15): full-size photos are 3–12 MB each on site signal (review B10).
      const shrunk: Blob[] = [];
      for (const file of photos) shrunk.push(await shrinkPhoto(file));
      const how = await sendOrSave(
        async () => {
          const uploaded: string[] = [];
          for (const file of shrunk) uploaded.push(await p.assets.uploadPhoto(file));
          await p.jobs.complete(j.id, { ...completion, photo_file_ids: [...kept, ...uploaded] });
        },
        async () => {
          // No signal: keep it on the phone and send it when the connection's back.
          const local = await enqueuePhotos(p.jobs.orgId, label, shrunk);
          await enqueue({
            kind: "complete",
            orgId: p.jobs.orgId,
            label,
            jobId: j.id,
            completion: { ...completion, photo_file_ids: [...kept, ...local] },
          });
        },
      );
      p.done(how);
    });
  }

  const addable = ctx.materials.filter((m) => m.active && !parts.some((x) => x.id === m.id));
  const common = useLoad(() => p.jobs.partCatalogue().catch((): CataloguePart[] => []), [p.jobs]);
  if (engineer.value === undefined && !engineer.error) return <Loading />;
  return (
    <form className="stack complete" onSubmit={submit}>
      <section className="card">
        <h2>Visit</h2>
        <div className="grid2">
          <Text name="date" label="Date" type="date" value={j.date ?? todayIso()} required />
          <Text name="engineer" label="Engineer" value={j.engineer || engineer.value} />
          <label>
            Job type
            <select name="type" value={type} onChange={(e) => setType(e.currentTarget.value)}>
              {JOB_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <Text name="duration_hrs" label="Time on site (hours)" type="number" value={j.duration_hrs} />
        </div>
      </section>

      <section className="card">
        <h2>Units</h2>
        {ctx.units.length === 0 && <p className="note">No units on this install yet.</p>}
        {ctx.units.map((u) => {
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

      {install ? (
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
            <Text
              name="cm_vacuum"
              label="Vacuum achieved (microns)"
              type="number"
              value={cm?.vacuum_microns}
            />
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
      ) : (
        <section className="card">
          <div className="row spread">
            <h2>Leak check</h2>
            {info.fgas.required && (
              <span className="pill amber">Required every {info.fgas.months} months</span>
            )}
          </div>
          <Check name="lc_performed" label="Leak check carried out" value={lc ? lc.performed : leakDue} />
          <div className="grid2">
            <Pick
              name="lc_method"
              label="Method"
              value={lc?.method || LEAK_METHODS[0]}
              options={LEAK_METHODS}
            />
            <label>
              Result
              <select name="lc_result" defaultValue={lc?.result ?? "pass"}>
                <option value="pass">No leaks found</option>
                <option value="fail">Leak found</option>
              </select>
            </label>
            <Text name="lc_added" label="Refrigerant added (kg)" type="number" value={lc?.added_kg} />
            <Text
              name="lc_recovered"
              label="Refrigerant recovered (kg)"
              type="number"
              value={lc?.recovered_kg}
            />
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
      )}

      <section className="card">
        <h2>Parts used</h2>
        {parts.length === 0 && <p className="note">No parts on the list.</p>}
        <ul className="rows parts">
          {parts.map((m, i) => (
            <li key={m.id + m.name + i}>
              <div className="item">
                <span className="main">
                  <span className="t">
                    {m.name} {m.extra && <span className="pill">Added</span>}
                  </span>
                  <span className="m">
                    {[m.supplier === "Unassigned" ? "" : m.supplier, m.sku].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <input
                  className="qtyin"
                  type="number"
                  min="0"
                  step="any"
                  aria-label={`Quantity of ${m.name}`}
                  value={m.qty}
                  onChange={(e) => {
                    const qty = Number(e.currentTarget.value);
                    setParts((ps) => ps.map((x, k) => (k === i ? { ...x, qty, raw: qty } : x)));
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
        <OtherPart
          names={[
            ...new Set([...ctx.materials.map((m) => m.name), ...(common.value ?? []).map((c) => c.name)]),
          ]}
          add={(name) =>
            setParts((ps) => [...ps, { id: "", name, sku: "", supplier: "", qty: 1, raw: 1, extra: true }])
          }
        />
        {addable.length > 0 && (
          <label>
            Add a part
            <select
              value=""
              onChange={(e) => {
                const m = ctx.materials.find((x) => x.id === e.currentTarget.value);
                if (m)
                  setParts((ps) => [
                    ...ps,
                    { id: m.id, name: m.name, sku: m.sku, supplier: m.supplier, qty: 1, raw: 1, extra: true },
                  ]);
              }}
            >
              <option value="">Choose from materials</option>
              {addable.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      <section className="card">
        <h2>Engineer's report</h2>
        <Area
          name="completion_notes"
          label="What was found and done"
          value={record.report?.text ?? j.completion_notes}
        />
        <label className="btn">
          <Icon name="plus" size={18} />
          {photos.length ? `${photos.length} photo${photos.length > 1 ? "s" : ""} added` : "Add photos"}
          <input
            type="file"
            accept="image/*"
            multiple
            hidden
            aria-label="Photos"
            onChange={(e) => setPhotos([...photos, ...Array.from(e.currentTarget.files ?? [])])}
          />
        </label>
        {!!record.report?.photo_file_ids.length && (
          <p className="note">{record.report.photo_file_ids.length} photo(s) already on this job are kept.</p>
        )}
      </section>

      <div className="card sticky-actions">
        <ErrorLine error={error} />
        <div className="row">
          <button className="btn pri" type="submit" disabled={busy}>
            <Icon name="check" size={18} />
            {busy ? "Saving…" : wasDone ? "Save record" : "Complete job"}
          </button>
          <a className="btn" href={`#/job/${j.id}`}>
            Cancel
          </a>
        </div>
      </div>
    </form>
  );
}
