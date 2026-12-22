import { describe, expect, it } from "vitest";
import { londonDate, londonStamp } from "../src/format";

describe("UK clock time (review B19, B20)", () => {
  it("takes the date and time from the same UK moment", () => {
    // 23:30 UTC on 18 June is 00:30 on 19 June in BST.
    expect(londonStamp("2026-06-18T23:30:00Z")).toBe("19 Jun 2026, 00:30");
    expect(londonDate("2026-06-18T23:30:00Z")).toBe("2026-06-19");
  });
  it("is GMT in winter", () => {
    expect(londonStamp("2026-12-18T23:30:00Z")).toBe("18 Dec 2026, 23:30");
    expect(londonDate("2026-12-18T23:30:00Z")).toBe("2026-12-18");
  });
});
