import { describe, expect, it } from "vitest";
import { isTestVersion } from "./env";

describe("which version this is (review B9)", () => {
  it("only the live build hides the beta labels", () => {
    expect(isTestVersion("live")).toBe(false);
    expect(isTestVersion("beta")).toBe(true);
    expect(isTestVersion("test")).toBe(true);
  });
});
