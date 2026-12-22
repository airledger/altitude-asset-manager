// What was recorded on a completed job, and its parts list.
import type { MaterialLine } from "@airledger/domain";
import type { UnitRow } from "../../data/units";
import { ALL_CHECKS } from "../../checks";
import { toLine, type JobRecord, type JobRow } from "../../data/jobs";
import { unitTitle } from "../../units";
import { londonStamp } from "@airledger/domain";

export function PartsTable({ parts }: { parts: MaterialLine[] }) {
  if (!parts.length) return null;
  return (
    <ul className="rows">
      {parts.map((m, i) => (
        <li key={m.id + m.name + i}>
          <div className="item">
            <span className="qty">{m.qty}×</span>
            <span className="main">
              <span className="t">
                {m.name} {m.extra && <span className="pill">Added</span>}
              </span>
              <span className="m">
                {[m.supplier === "Unassigned" ? "" : m.supplier, m.sku].filter(Boolean).join(" · ")}
              </span>
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** What was recorded on a completed job. */
export function RecordView({ job, record, units }: { job: JobRow; record: JobRecord; units: UnitRow[] }) {
  const byUnit = new Map(record.checks.map((c) => [c.unit_id, c]));
  const lc = record.leak;
  const cm = record.commissioning;
  return (
    <>
      <section className="card">
        <h2>Work done</h2>
        <ul className="rows">
          {units.map((u) => {
            const c = byUnit.get(u.id);
            const readings = [
              c?.off_coil != null && `Off-coil ${c.off_coil} °C`,
              c?.on_coil != null && `On-coil ${c.on_coil} °C`,
              c?.amps != null && `${c.amps} A`,
              c?.pressure != null && `${c.pressure} bar`,
            ].filter(Boolean);
            return (
              <li key={u.id}>
                <div className="item">
                  <span className="assetno">#{u.asset_no}</span>
                  <span className="main">
                    <span className="t">{unitTitle(u)}</span>
                    <span className="m">
                      {c
                        ? [c.checks.map((k) => ALL_CHECKS[k] ?? k).join(", "), readings.join(", "), c.notes]
                            .filter(Boolean)
                            .join(" · ") || "Nothing ticked"
                        : "Not recorded"}
                    </span>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
        <dl className="facts">
          {lc && (
            <>
              <dt>Leak check</dt>
              <dd>
                {[
                  !lc.performed ? "Not carried out" : lc.result === "fail" ? "Leak found" : "No leaks found",
                  lc.performed && lc.method,
                  lc.added_kg ? `${lc.added_kg} kg added` : "",
                  lc.recovered_kg ? `${lc.recovered_kg} kg recovered` : "",
                  lc.notes,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </dd>
            </>
          )}
          {cm && (
            <>
              <dt>Commissioning</dt>
              <dd>
                {[
                  cm.pressure_bar != null &&
                    `Nitrogen test ${cm.pressure_bar} bar${cm.pressure_mins ? ` for ${cm.pressure_mins} min` : ""}, ${cm.pressure_held ? "held" : "did not hold"}`,
                  cm.vacuum_microns != null &&
                    `Vacuum ${cm.vacuum_microns} microns${cm.decay_held ? ", decay test held" : ""}`,
                  cm.pipe_m != null && `${cm.pipe_m} m pipe`,
                  cm.added_kg ? `${cm.added_kg} kg added` : "",
                  cm.handover && `Handed over${cm.customer_name ? ` to ${cm.customer_name}` : ""}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </dd>
            </>
          )}
          {record.report?.text && (
            <>
              <dt>Engineer's report</dt>
              <dd>{record.report.text}</dd>
            </>
          )}
          {job.completed_at && (
            <>
              <dt>Completed</dt>
              <dd>{londonStamp(job.completed_at)}</dd>
            </>
          )}
        </dl>
      </section>
      <section className="card">
        <h2>Parts used</h2>
        {record.used.length ? (
          <PartsTable parts={record.used.map(toLine)} />
        ) : (
          <p className="note">No parts recorded.</p>
        )}
      </section>
    </>
  );
}
