import { describe, expect, it } from "vitest";
import { fgas, refrigerantName } from "../src/fgas";

// Imported and typed names are matched to the F-gas table whatever their case, spaces or hyphens, so their GWP
// and leak-check interval are known (review B7).
describe("refrigerantName", () => {
  it.each([
    ["R32", "R32"],
    ["r32", "R32"],
    ["R-32", "R32"],
    ["R 410A", "R410A"],
    ["r410a", "R410A"],
    ["R134A", "R134a"],
    ["R-134a", "R134a"],
    ["R1234ZE", "R1234ze"],
    ["  R454B ", "R454B"],
    ["R-1233zd", "R-1233zd"],
    ["", ""],
  ])("%j → %j", (raw, want) => expect(refrigerantName(raw)).toBe(want));

  it("an imported R-134A counts as R134a for F-gas", () => {
    expect(fgas({ refrigerant: refrigerantName("R-134A"), factoryChargeKg: 4 }).gwp).toBe(1430);
  });
});
