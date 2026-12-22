// A box to sign in with a finger or mouse.
import { useEffect, useEffectEvent, useRef, useState } from "react";

export interface Pad {
  isEmpty(): boolean;
  clear(): void;
  png(): Promise<Blob | null>;
}

/** A box to sign with a finger, stylus or mouse. */
export function SignaturePad({ label, pad }: { label: string; pad: (p: Pad) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  /** The pad's controls, made once with the canvas: Clear uses the same ones the form holds. */
  const controls = useRef<Pad | null>(null);
  // Hands the controls to the form; always the form's latest callback, without re-making the canvas.
  const report = useEffectEvent((p: Pad) => pad(p));
  const [inked, setInked] = useState(false);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ratio = window.devicePixelRatio || 1;
    const fit = () => {
      cv.width = Math.round(cv.clientWidth * ratio) || 600;
      cv.height = Math.round(cv.clientHeight * ratio) || 200;
      const g = cv.getContext("2d");
      if (g) {
        g.lineWidth = 2.2 * ratio;
        g.lineCap = "round";
        g.lineJoin = "round";
        g.strokeStyle = "#0F2238";
      }
    };
    fit();
    let drawing = false;
    let ink = false;
    const at = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      return [(e.clientX - r.left) * ratio, (e.clientY - r.top) * ratio] as const;
    };
    const down = (e: PointerEvent) => {
      e.preventDefault();
      drawing = true;
      cv.setPointerCapture?.(e.pointerId);
      const g = cv.getContext("2d");
      const [x, y] = at(e);
      g?.beginPath();
      g?.moveTo(x, y);
    };
    const move = (e: PointerEvent) => {
      if (!drawing) return;
      const g = cv.getContext("2d");
      const [x, y] = at(e);
      g?.lineTo(x, y);
      g?.stroke();
      if (!ink) {
        ink = true;
        setInked(true);
      }
    };
    const up = () => (drawing = false);
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    controls.current = {
      isEmpty: () => !ink,
      clear: () => {
        cv.getContext("2d")?.clearRect(0, 0, cv.width, cv.height);
        ink = false;
        setInked(false);
      },
      png: () =>
        ink
          ? new Promise<Blob | null>((ok) => {
              try {
                cv.toBlob(ok, "image/png");
              } catch {
                ok(null);
              }
            })
          : Promise.resolve(null),
    };
    report(controls.current);
    return () => {
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);
  return (
    <div className="sigpad">
      <div className="row spread">
        <span className="lbl">{label}</span>
        {inked && (
          <button type="button" className="link" onClick={() => controls.current?.clear()}>
            Clear
          </button>
        )}
      </div>
      <canvas ref={ref} aria-label={label} role="img" />
      {!inked && <span className="sig-hint">Sign here</span>}
    </div>
  );
}
