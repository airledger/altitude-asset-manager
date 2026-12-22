// The signed service report as an A4 PDF (spec F10). Same layout as the live app's report, built from
// the new typed records. Loaded only when a report is issued.
import { titleOf, type ReportPdfInput } from "./input";
import { header, clientAndSite } from "./header";
import { work } from "./work";
import { fgas } from "./fgas";
import { extras } from "./extras";
import { signOff, footer } from "./signOff";
import { createWriter } from "./writer";

export async function reportPdf(r: ReportPdfInput): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const page = createWriter(doc, `${r.business} · ${titleOf(r)} · ${r.meta.ref}`);
  await header(page, r);
  clientAndSite(page, r);
  work(page, r);
  fgas(page, r);
  await extras(page, r);
  await signOff(page, r);
  footer(page, r);
  return doc.output("blob");
}
