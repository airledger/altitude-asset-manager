// The top of the report: the business, the title and reference, then the client and the site.
import { formatDate, londonStamp } from "@airledger/domain";
import { titleOf, type ReportPdfInput } from "./input";
import { NAVY, AIR, SLATE, T, toImage, PW, M, W, type Writer } from "./writer";

export async function header(page: Writer, r: ReportPdfInput) {
  const { doc } = page;
  const p = r.profile;
  const j = r.job;
  const title = titleOf(r);
  // ---------- header: business details, report title and reference ----------
  const logo = await toImage(r.images.logo, "PNG", 800);
  let ly = M;
  if (logo) {
    const h = Math.min(24, (70 * logo.h) / logo.w);
    doc.addImage(logo.data, "PNG", M, ly, (h * logo.w) / logo.h, h);
    ly += h + 3;
  }
  page.font(logo ? 12 : 16, "bold");
  doc.text(T(r.business), M, ly + (logo ? 3 : 5));
  ly += logo ? 5 : 8;
  page.font(8.5, "normal", SLATE);
  const coLines = [
    p.trading_as ? `Part of ${p.trading_as}` : "",
    ...p.address
      .split(/\n/)
      .map((x) => x.trim())
      .filter(Boolean),
    [p.phone, p.email].filter(Boolean).join("  ·  "),
    p.website,
    p.fgas_cert ? `F-gas company certificate: ${p.fgas_cert}` : "",
  ].filter(Boolean);
  for (const l of coLines) {
    doc.text(T(l), M, ly + 1.5);
    ly += 3.8;
  }
  const rx = PW - M;
  page.font(16, "bold");
  doc.text(T(title), rx, M + 6, { align: "right" });
  (
    [
      ["Report ref", r.meta.ref + (r.meta.rev > 1 ? ` (rev ${r.meta.rev})` : "")],
      ["Visit date", formatDate(j.date)],
      ["Issued", londonStamp(r.meta.issuedAt)],
    ] as const
  ).forEach(([k, v], i) => {
    page.font(9, "bold");
    const vw = doc.getTextWidth(T(v));
    doc.text(T(v), rx, M + 13 + i * 4.6, { align: "right" });
    page.font(9, "normal", SLATE);
    doc.text(T(`${k}: `), rx - vw - 0.5, M + 13 + i * 4.6, { align: "right" });
  });
  page.y = Math.max(ly, M + 26) + 2;
  doc.setFillColor(...NAVY);
  doc.rect(M, page.y, W, 1.2, "F");
  doc.setFillColor(...AIR);
  doc.rect(M, page.y + 1.2, W, 0.6, "F");
  page.y += 7;
}

export function clientAndSite(page: Writer, r: ReportPdfInput) {
  const { doc } = page;
  const s = r.system;
  const c = r.client;
  // ---------- client and site ----------
  const half = (W - 6) / 2;
  const box = (x: number, head: string, lines: string[]) => {
    let yy = page.y;
    page.font(8, "bold", SLATE);
    doc.text(head.toUpperCase(), x, yy);
    yy += 4.5;
    lines.filter(Boolean).forEach((l, i) => {
      page.font(i ? 9 : 10, i ? "normal" : "bold");
      for (const w of page.wrap(l, half)) {
        doc.text(w, x, yy);
        yy += 4.2;
      }
    });
    return yy;
  };
  const join = (...parts: string[]) =>
    parts
      .flatMap((x) => x.split(/\n/))
      .map((x) => x.trim())
      .filter(Boolean)
      .join(", ");
  const y1 = box(M, "Client", [
    c?.name ?? "",
    c?.contact_name && c.contact_name !== c.name ? `Contact: ${c.contact_name}` : "",
    join(c?.billing_address ?? "", c?.postcode ?? ""),
    c?.phone ? `Tel: ${c.phone}` : "",
    c?.email ? `Email: ${c.email}` : "",
  ]);
  const y2 = box(M + half + 6, "Site", [
    s.name || "Site",
    join(s.site_address, s.site_postcode),
    s.access_notes ? `Access: ${s.access_notes.replace(/\n/g, ", ")}` : "",
  ]);
  page.y = Math.max(y1, y2) + 3;
}
