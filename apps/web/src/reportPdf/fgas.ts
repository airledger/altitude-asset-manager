// Refrigerant: the F-gas summary, then commissioning or the leak check.
import { fgasKnown, isInstallType } from "@airledger/domain";
import { type ReportPdfInput } from "./input";
import { num, type Writer } from "./writer";

export function fgas(page: Writer, r: ReportPdfInput) {
  const s = r.system;
  const inst = isInstallType(r.job.type);
  // ---------- F-gas ----------
  const f = r.info.fgas;
  page.heading("Refrigerant (F-gas)");
  page.kv([
    ["Refrigerant", s.refrigerant ? `${s.refrigerant} (GWP ${f.gwp})` : ""],
    ["Total system charge", f.kg ? `${num(f.kg, 3)} kg` : ""],
    ["CO2 equivalent", f.kg ? `${num(f.tonnesCo2e, 2)} tonnes` : ""],
    [
      "Leak check frequency",
      !fgasKnown(f)
        ? "Not known (refrigerant or charge missing)"
        : f.required
          ? `Required every ${f.months} months`
          : "Not mandatory (below threshold)",
    ],
  ]);
  const cm = r.record.commissioning;
  const lc = r.record.leak;
  if (inst && cm)
    page.kv([
      [
        "Nitrogen pressure test",
        cm.pressure_bar != null
          ? `${cm.pressure_bar} bar for ${cm.pressure_mins ?? "-"} min - ${cm.pressure_held === false ? "FAILED" : "held"}`
          : "",
        cm.pressure_held === false,
      ],
      [
        "Vacuum achieved",
        cm.vacuum_microns != null
          ? `${cm.vacuum_microns} microns${cm.decay_held ? " - decay test held" : ""}`
          : "",
      ],
      ["Pipe run", cm.pipe_m != null ? `${cm.pipe_m} m` : ""],
      ["Additional refrigerant charged", cm.added_kg != null ? `${num(cm.added_kg, 3)} kg` : ""],
      [
        "Handover",
        cm.handover
          ? `Controls demonstrated, manuals and warranty information left with ${cm.customer_name || "the customer"}`
          : "",
      ],
    ]);
  else if (!inst)
    page.kv([
      ["Leak check carried out", lc?.performed ? `Yes - ${lc.method}` : "No"],
      [
        "Leak check result",
        lc?.performed ? (lc.result === "fail" ? "LEAK FOUND" : "No leaks found") : "",
        lc?.result === "fail",
      ],
      ["Refrigerant added", lc?.added_kg ? `${num(lc.added_kg, 3)} kg` : ""],
      ["Refrigerant recovered", lc?.recovered_kg ? `${num(lc.recovered_kg, 3)} kg` : ""],
      ["Leak check notes", lc?.notes ?? ""],
    ]);
}
