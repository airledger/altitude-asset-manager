// Parts, the engineer's report, photos, risk assessments, forms and the next service.
import { addMonths, formatDate, isInstallType, londonStamp } from "@airledger/domain";
import { type ReportPdfInput } from "./input";
import { SLATE, toImage, M, W, type Img, type Writer } from "./writer";

export async function extras(page: Writer, r: ReportPdfInput) {
  const { doc } = page;
  const j = r.job;
  const inst = isInstallType(r.job.type);
  // ---------- parts (never prices) ----------
  const used = r.record.used.filter((m) => m.qty);
  if (used.length) {
    page.heading("Parts & materials used");
    page.table(
      ["Item", "Qty"],
      used.map((m) => [m.name, String(m.qty)]),
      [W - 25, 25],
    );
  }

  const report = r.record.report?.text;
  if (report && report !== j.completion_notes) {
    page.heading("Engineer's report");
    page.para(report);
  }

  // ---------- photos ----------
  const photos = (await Promise.all(r.images.photos.map((b) => toImage(b, "JPEG")))).filter(
    (x): x is Img => !!x,
  );
  if (photos.length) {
    page.heading("Photos", 90);
    const pw = (W - 6) / 2;
    const maxH = 72;
    let col = 0;
    let rowH = 0;
    photos.forEach((im, i) => {
      let w = pw;
      let h = (w * im.h) / im.w;
      if (h > maxH) {
        h = maxH;
        w = (h * im.w) / im.h;
      }
      if (col === 0) page.ensure(maxH + 8);
      doc.addImage(im.data, "JPEG", M + col * (pw + 6) + (pw - w) / 2, page.y, w, h);
      page.font(7.5, "normal", SLATE);
      doc.text(`Photo ${i + 1}`, M + col * (pw + 6), page.y + h + 3.6);
      rowH = Math.max(rowH, h + 7);
      if (col === 1) {
        page.y += rowH;
        rowH = 0;
        col = 0;
      } else col = 1;
    });
    if (col === 1) page.y += rowH;
    page.y += 2;
  }

  // ---------- risk assessments ----------
  if (r.rams?.length) {
    page.heading("Risk assessments");
    page.kv(
      r.rams.map((x) => [
        x.name,
        x.signed.length
          ? x.signed.map((s) => `Read and signed by ${s.name}, ${londonStamp(s.signed_at)}`).join("; ")
          : "Not signed",
        !x.signed.length,
      ]),
      70,
    );
  }

  // ---------- forms and checklists ----------
  for (const f of r.forms ?? []) {
    if (!f.rows.length) continue;
    page.heading(f.name);
    page.kv(f.rows, 80);
  }

  // ---------- next service ----------
  page.heading(inst ? "First service" : "Next service");
  if (j.date)
    page.para(
      `${inst ? "First service" : "Next service"} due ${formatDate(addMonths(j.date, r.info.intervalMonths))}. Servicing at the interval recommended by the manufacturer is normally a condition of the manufacturer's warranty; please keep this report as your record of the work.`,
    );
}
