import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SignaturePad, type Pad } from "./reports/SignaturePad";

afterEach(cleanup);

const sign = (canvas: HTMLElement) => {
  fireEvent.pointerDown(canvas, { clientX: 10, clientY: 10, pointerId: 1 });
  fireEvent.pointerMove(canvas, { clientX: 40, clientY: 30, pointerId: 1 });
  fireEvent.pointerUp(window, { pointerId: 1 });
};

describe("signature pad", () => {
  it("can be signed again after Clear (review B1)", () => {
    let pad: Pad | null = null;
    render(<SignaturePad label="Customer signature" pad={(p) => (pad = p)} />);
    const empty = () => {
      if (!pad) throw new Error("The pad never handed over its controls");
      return pad.isEmpty();
    };
    const canvas = screen.getByRole("img", { name: "Customer signature" });

    sign(canvas);
    expect(empty()).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(empty()).toBe(true);
    expect(screen.getByText("Sign here")).toBeTruthy();

    sign(canvas);
    expect(empty()).toBe(false);
    expect(screen.getByRole("button", { name: "Clear" })).toBeTruthy();
  });
});
