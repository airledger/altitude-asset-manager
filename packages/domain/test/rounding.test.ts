import { describe, expect, it } from "vitest";
import { parseMoney, roundPence } from "../src/format";

// Postgres round(numeric, 2): the exact decimal, half away from zero. The server's invoice_gross() and the
// amount Stripe charges use it, so the app must agree to the penny (review B2).
describe("roundPence matches the server", () => {
  it.each([
    [0.5 * 2.01, 1.01],
    [2.5 * 0.41, 1.03],
    [1.005, 1.01],
    [1.004, 1.0],
    [0.125, 0.13],
    [-1.005, -1.01],
    [-0.125, -0.13],
    [83.333333, 83.33],
    [1234567.895, 1234567.9],
    [0, 0],
  ])("%s → %s", (raw, want) => expect(roundPence(raw)).toBe(want));

  it("never gives -0", () => expect(Object.is(roundPence(-0.001), 0)).toBe(true));
});

describe("parseMoney (review B17)", () => {
  it.each([
    ["5", 5],
    ["£5", 5],
    ["£ 5.50", 5.5],
    ["5,50", 5.5],
    ["£1,200.00", 1200],
    ["", null],
    ["five", "bad"],
    ["-3", "bad"],
  ] as const)("%j → %j", (raw, want) => expect(parseMoney(raw)).toBe(want));
});
