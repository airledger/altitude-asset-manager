// The sign-off boxes, and the footer on every page.
import { formatDate, londonStamp } from "@airledger/domain";
import { titleOf, type ReportPdfInput } from "./input";
import { AIR, SLATE, LINE, T, toImage, PW, PH, M, W, type Writer } from "./writer";

export async function signOff(page: Writer, r: ReportPdfInput) {
  const { doc } = page;
  const j = r.job;
  const half = (W - 6) / 2;
  // ---------- sign-off ----------
  page.heading("Sign-off", 62);
  page.para(`I confirm the work recorded in this report was carried out on ${formatDate(j.date)}.`, 9);
  page.ensure(48);
  const so = r.signoff;
  const sigBox = async (
    x: number,
    head: string,
    name: string,
    sig: Blob | null,
    note: string,
    when: string,
  ) => {
    doc.setDrawColor(...LINE);
    doc.rect(x, page.y, half, 38, "D");
    page.font(8, "bold", SLATE);
    doc.text(head.toUpperCase(), x + 3, page.y + 5);
    const im = await toImage(sig, "PNG", 900);
    if (im) {
      let h = 20;
      let w = (h * im.w) / im.h;
      if (w > half - 8) {
        w = half - 8;
        h = (w * im.h) / im.w;
      }
      doc.addImage(im.data, "PNG", x + 3, page.y + 7, w, h);
    } else {
      page.font(9, "italic", SLATE);
      // Three lines fit above the signature line; a longer note is cut short rather than run out of the box.
      const lines = page.wrap(note || (sig ? "Signed" : "Not signed"), half - 6);
      doc.text(
        lines.length > 3 ? [...lines.slice(0, 2), `${(lines[2] ?? "").slice(0, -3)}...`] : lines,
        x + 3,
        page.y + 14,
      );
    }
    doc.setDrawColor(...SLATE);
    doc.line(x + 3, page.y + 29, x + half - 3, page.y + 29);
    page.font(9, "bold");
    doc.text(T(name || "-"), x + 3, page.y + 33.5);
    page.font(7.5, "normal", SLATE);
    doc.text(T(when), x + 3, page.y + 36.8);
  };
  await sigBox(
    M,
    "Engineer",
    so.engineer_name,
    r.images.engineerSig,
    "",
    `Signed ${londonStamp(so.signed_at)}`,
  );
  await sigBox(
    M + half + 6,
    "Customer",
    so.customer_name,
    so.customer_absent ? null : r.images.customerSig,
    so.customer_absent ? `Customer not available to sign${so.absent_note ? ": " + so.absent_note : ""}` : "",
    // The customer didn't sign, so the box mustn't say they did (review B19).
    so.customer_absent ? "Not signed" : `Signed ${londonStamp(so.signed_at)}`,
  );
  page.y += 42;
}

export function footer(page: Writer, r: ReportPdfInput) {
  const { doc } = page;
  const p = r.profile;
  const s = r.system;
  const c = r.client;
  const title = titleOf(r);
  // ---------- footer on every page ----------
  const n = doc.getNumberOfPages();
  const legal = [
    r.business + (p.trading_as ? ` - part of ${p.trading_as}` : ""),
    p.company_no ? `Company no. ${p.company_no}` : "",
    p.vat_no ? `VAT no. ${p.vat_no}` : "",
  ]
    .filter(Boolean)
    .join("  ·  ");
  const credit = "Produced with Air Ledger · airledger.co.uk";
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINE);
    doc.line(M, PH - 15, PW - M, PH - 15);
    page.font(7.5, "normal", SLATE);
    doc.text(T(legal), M, PH - 11);
    doc.text(T(`Ref ${r.meta.ref} · Page ${i} of ${n}`), PW - M, PH - 11, { align: "right" });
    page.font(6.5, "normal", SLATE);
    doc.text(
      T(
        `Record fingerprint ${r.meta.hash.slice(0, 24)} · Original held by ${r.business}; quote the reference to verify.`,
      ),
      M,
      PH - 7.5,
    );
    doc.setTextColor(...AIR);
    doc.textWithLink(credit, PW - M - doc.getTextWidth(credit), PH - 7.5, { url: "https://airledger.co.uk" });
  }
  doc.setProperties({
    title: `${title} ${r.meta.ref}`,
    subject: T(`${c?.name ?? ""} - ${s.name}`),
    author: T(r.business),
    creator: "Air Ledger",
  });
}
