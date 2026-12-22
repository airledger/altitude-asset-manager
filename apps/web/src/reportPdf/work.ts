// The visit: what was done, the equipment, warranty and each unit's checks.
import { formatDate, isInstallType } from "@airledger/domain";
import { unitWarrantyEnd } from "../data/units";
import { ALL_CHECKS, CHECKS, INDOOR_ONLY, INSTALL_CHECKS } from "../checks";
import { unitKind } from "../units";
import { type ReportPdfInput } from "./input";
import { SLATE, T, M, type Writer } from "./writer";

export function work(page: Writer, r: ReportPdfInput) {
  const { doc } = page;
  const s = r.system;
  const j = r.job;
  const inst = isInstallType(r.job.type);
  // ---------- the visit ----------
  const indoor = r.units.filter((u) => u.role === "indoor").length;
  const outdoor = r.units.length - indoor;
  const summary = [outdoor && `${outdoor} outdoor`, indoor && `${indoor} indoor`]
    .filter(Boolean)
    .join(" and ");
  page.heading("Visit");
  page.kv([
    ["Job type", j.type],
    ["Date completed", formatDate(j.date)],
    ["Time on site", j.duration_hrs ? `${j.duration_hrs} hours` : ""],
    ["Engineer", r.signoff.engineer_name || j.engineer],
    ["Engineer F-gas cert no.", r.signoff.engineer_cert],
    ["Units attended", r.units.length ? `${summary} unit${r.units.length === 1 ? "" : "s"}` : ""],
  ]);

  page.heading("Work completed");
  page.para(
    inst
      ? `Installation and commissioning of ${s.refrigerant || ""} air conditioning system "${s.name}" (${summary} unit${r.units.length === 1 ? "" : "s"}) was completed on ${formatDate(j.date)}. Pressure, vacuum and operational checks are recorded below.`
      : `${j.type} carried out on ${formatDate(j.date)} on ${summary || "the"} unit${r.units.length === 1 ? "" : "s"}. The checks completed on each unit, readings taken and any defects found are recorded below.`,
  );
  if (j.completion_notes) {
    page.font(9, "bold", SLATE);
    page.ensure(6);
    doc.text("Engineer's notes", M, page.y + 3);
    page.y += 5;
    page.para(j.completion_notes);
  }

  if (r.units.length) {
    page.heading("Equipment");
    page.table(
      ["Asset", "Type", "Make / model", "Serial no.", "Location"],
      r.units.map((u) => [
        `#${u.asset_no} ${u.sticker_code}`,
        unitKind(u),
        [u.manufacturer, u.model].filter(Boolean).join(" ") + (u.capacity_kw ? ` (${u.capacity_kw} kW)` : ""),
        u.serial,
        u.location,
      ]),
      [30, 30, 50, 34, 36],
    );
    // An install's report is the customer's warranty record: when it runs to and whether it's registered.
    if (inst)
      page.kv(
        r.units.map((u) => {
          const end = unitWarrantyEnd(u, r.info.warrantyEnd);
          return [
            `Warranty #${u.asset_no}`,
            [
              end ? `Until ${formatDate(end)}` : "",
              u.warranty_registered
                ? `registered with ${u.manufacturer || "the manufacturer"}${u.warranty_ref ? ` (ref ${u.warranty_ref})` : ""}`
                : "",
            ]
              .filter(Boolean)
              .join(", "),
          ] as [string, string];
        }),
      );

    page.heading(inst ? "Installation checks by unit" : "Service checks by unit");
    const list = inst ? INSTALL_CHECKS : CHECKS;
    const byUnit = new Map(r.record.checks.map((x) => [x.unit_id, x]));
    for (const u of r.units) {
      const ck = byUnit.get(u.id);
      const done = new Set(ck?.checks ?? []);
      page.ensure(14);
      page.font(9.5, "bold");
      doc.text(
        T(`#${u.asset_no}  ·  ${unitKind(u)}${u.location ? "  ·  " + u.location : ""}`),
        M,
        page.y + 3.5,
      );
      page.y += 6;
      page.checks(
        Object.entries(list)
          .filter(([k]) => u.role === "indoor" || !INDOOR_ONLY.includes(k))
          .map(([k, l]) => [l, done.has(k)]),
      );
      // Anything ticked that isn't on this job type's list (the type changed) still shows.
      const extra = [...done].filter((k) => !(k in list) && ALL_CHECKS[k]);
      if (extra.length) page.checks(extra.map((k) => [ALL_CHECKS[k] ?? k, true]));
      page.kv(
        [
          ["Off-coil temperature", ck?.off_coil != null ? `${ck.off_coil} °C` : ""],
          ["On-coil / return temperature", ck?.on_coil != null ? `${ck.on_coil} °C` : ""],
          ["Running current", ck?.amps != null ? `${ck.amps} A` : ""],
          ["Suction pressure", ck?.pressure != null ? `${ck.pressure} bar` : ""],
          ["Notes / defects", ck?.notes ?? ""],
        ],
        70,
      );
    }
  }
}
