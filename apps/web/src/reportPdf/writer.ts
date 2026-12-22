// Writing on the report's pages: colours, text, and the pieces every section is made of. The writer keeps the
// current position down the page (y) and starts a new page when something won't fit.
import type { jsPDF } from "jspdf";

export type Rgb = [number, number, number];
export const NAVY: Rgb = [15, 34, 56];
export const AIR: Rgb = [63, 193, 217];
export const SLATE: Rgb = [91, 108, 127];
export const LINE: Rgb = [225, 232, 239];
export const MIST: Rgb = [244, 247, 250];
export const RED: Rgb = [200, 64, 47];
export const GREEN: Rgb = [30, 138, 90];
/** The PDF's built-in font only has Latin-1, so swap or drop anything else. */
export const T = (v: unknown) =>
  String(v ?? "")
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/₂/g, "2")
    .replace(/…/g, "...")
    // eslint-disable-next-line no-control-regex
    .replace(/[^\x00-\xFF]/g, "");
export const num = (n: number | null | undefined, dp: number) =>
  n == null ? "" : String(+Number(n).toFixed(dp));
export interface Img {
  data: string;
  w: number;
  h: number;
}
/** Draws an image onto a white canvas so the PDF can hold it. Null where the browser can't (or in tests). */
export async function toImage(blob: Blob | null, type: "JPEG" | "PNG", max = 1200): Promise<Img | null> {
  if (!blob || typeof createImageBitmap === "undefined") return null;
  try {
    const bmp = await createImageBitmap(blob);
    const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const cv = document.createElement("canvas");
    cv.width = Math.round(bmp.width * sc);
    cv.height = Math.round(bmp.height * sc);
    const g = cv.getContext("2d");
    if (!g) return null;
    if (type === "JPEG") {
      g.fillStyle = "#fff";
      g.fillRect(0, 0, cv.width, cv.height);
    }
    g.drawImage(bmp, 0, 0, cv.width, cv.height);
    return {
      data: cv.toDataURL(type === "JPEG" ? "image/jpeg" : "image/png", 0.8),
      w: cv.width,
      h: cv.height,
    };
  } catch {
    return null;
  }
}

/** A4 in millimetres: page width and height, margin, printable width, and where the footer begins. */
export const PW = 210;
export const PH = 297;
export const M = 15;
export const W = PW - 2 * M;
export const BOTTOM = PH - 22;

/** Starts writing on `doc`; `runningHead` is repeated at the top of every page after the first. */
export function createWriter(doc: jsPDF, runningHead: string) {
  let y = M;

  const font = (size: number, style = "normal", col: Rgb = NAVY) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(...col);
  };
  const lh = (size: number) => size * 0.42;
  const newPage = () => {
    doc.addPage();
    y = M;
    font(8, "normal", SLATE);
    doc.text(T(runningHead), M, y);
    y += 6;
  };
  const ensure = (h: number) => {
    if (y + h > BOTTOM) newPage();
  };
  const wrap = (t: string, w: number) => doc.splitTextToSize(T(t), w) as string[];
  /**
   * Draws a row (its columns' wrapped lines) in pieces that each fit on a page, starting a new page (and
   * calling `onNewPage`, to repeat a table head) between them. A row that fits on one page is never split.
   */
  function pieces(
    cols: string[][],
    lineH: number,
    pad: number,
    draw: (part: string[][], n: number) => void,
    onNewPage?: () => void,
  ) {
    let n = 0;
    const tall = (n: number) => n * lineH + pad;
    const fresh = () => {
      newPage();
      onNewPage?.();
    };
    let rest = cols;
    const longest = () => Math.max(...rest.map((c) => c.length));
    if (y + tall(longest()) > BOTTOM && tall(longest()) <= BOTTOM - M - 6) fresh();
    for (;;) {
      if (y + tall(longest()) <= BOTTOM) {
        draw(rest, n);
        return;
      }
      const fit = Math.floor((BOTTOM - y - pad) / lineH);
      if (fit < 2) {
        fresh();
        continue;
      }
      draw(
        rest.map((c) => c.slice(0, fit)),
        n++,
      );
      rest = rest.map((c) => c.slice(fit));
      fresh();
    }
  }

  function heading(t: string, keep = 16) {
    ensure(keep);
    y += 4;
    doc.setFillColor(...AIR);
    doc.rect(M, y - 3.6, 1.4, 5, "F");
    font(11.5, "bold");
    doc.text(T(t), M + 4, y);
    y += 4;
  }
  function para(t: string, size = 9.5, style = "normal", col: Rgb = NAVY) {
    font(size, style, col);
    for (const l of wrap(t, W)) {
      ensure(lh(size) + 1);
      doc.text(l, M, y + lh(size));
      y += lh(size) + 0.9;
    }
    y += 1.5;
  }
  /** Label and value rows; rows with no value are left out. */
  function kv(rows: [string, string, boolean?][], labelW = 52) {
    font(9);
    for (const [k, v, warn] of rows) {
      if (v === "") continue;
      const kl = wrap(k, labelW - 4);
      const vl = wrap(v, W - labelW - 4);
      // A value too long for one page carries on over the next, never over the footer (review B19).
      pieces([kl, vl], lh(9) * 1.2, 2.8, ([kp = [], vp = []], part) => {
        const h = Math.max(kp.length, vp.length) * lh(9) * 1.2 + 2.8;
        doc.setDrawColor(...LINE);
        doc.setFillColor(...MIST);
        doc.rect(M, y, labelW, h, "FD");
        doc.rect(M + labelW, y, W - labelW, h, "D");
        font(9, "bold", SLATE);
        doc.text(part ? [] : kp, M + 2, y + 3 + lh(9) * 0.6, { lineHeightFactor: 1.2 });
        font(9, warn ? "bold" : "normal", warn ? RED : NAVY);
        doc.text(vp, M + labelW + 2, y + 3 + lh(9) * 0.6, { lineHeightFactor: 1.2 });
        y += h;
      });
    }
    y += 2;
  }
  function checks(items: [string, boolean][]) {
    const cw = W / 2;
    const rh = 6.2;
    for (let i = 0; i < items.length; i += 2) {
      ensure(rh);
      items.slice(i, i + 2).forEach(([label, done], k) => {
        const x = M + k * cw;
        doc.setDrawColor(...LINE);
        doc.rect(x, y, cw, rh, "D");
        const bx = x + 2.2;
        const by = y + 1.6;
        doc.setDrawColor(...(done ? GREEN : RED));
        doc.setLineWidth(0.35);
        doc.rect(bx, by, 3, 3, "D");
        if (done) {
          doc.line(bx + 0.6, by + 1.6, bx + 1.3, by + 2.4);
          doc.line(bx + 1.3, by + 2.4, bx + 2.5, by + 0.6);
        } else {
          doc.line(bx + 0.6, by + 0.6, bx + 2.4, by + 2.4);
          doc.line(bx + 2.4, by + 0.6, bx + 0.6, by + 2.4);
        }
        doc.setLineWidth(0.2);
        font(8.5, done ? "normal" : "bold", done ? NAVY : RED);
        doc.text(T(label + (done ? "" : " - not completed")), bx + 5, y + 4.2);
      });
      y += rh;
    }
    y += 1.5;
  }
  function table(head: string[], rows: string[][], widths: number[]) {
    const drawHead = () => {
      ensure(8);
      doc.setFillColor(...NAVY);
      doc.rect(M, y, W, 7, "F");
      font(8.5, "bold", [255, 255, 255]);
      let x = M;
      head.forEach((h, i) => {
        doc.text(T(h), x + 2, y + 4.8);
        x += widths[i] ?? 0;
      });
      y += 7;
    };
    drawHead();
    for (const row of rows) {
      font(8.5);
      const cells = row.map((v, i) => wrap(v || "-", (widths[i] ?? 20) - 4));
      pieces(
        cells,
        lh(8.5) * 1.2,
        3.4,
        (part) => {
          const h = Math.max(...part.map((x) => x.length)) * lh(8.5) * 1.2 + 3.4;
          let x = M;
          doc.setDrawColor(...LINE);
          part.forEach((cl, i) => {
            const w = widths[i] ?? 20;
            doc.rect(x, y, w, h, "D");
            font(8.5);
            doc.text(cl, x + 2, y + 3.2 + lh(8.5) * 0.6, { lineHeightFactor: 1.2 });
            x += w;
          });
          y += h;
        },
        drawHead,
      );
    }
    y += 3;
  }
  return {
    doc,
    get y() {
      return y;
    },
    set y(to: number) {
      y = to;
    },
    font,
    lh,
    ensure,
    wrap,
    heading,
    para,
    kv,
    checks,
    table,
  };
}

export type Writer = ReturnType<typeof createWriter>;
