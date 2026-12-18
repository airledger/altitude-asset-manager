import { describe, expect, it } from "vitest";
import { toCsv } from "../src/exports";

describe("toCsv", () => {
  it("quotes cells with commas, quotes or line breaks", () => {
    expect(toCsv([["a,b", 'say "hi"', "two\nlines", 3]])).toBe('"a,b","say ""hi""","two\nlines",3\r\n');
  });

  it("stops text a spreadsheet would run as a formula", () => {
    expect(toCsv([['=HYPERLINK("x")', "+44 7700", "@SUM(A1)", "-cmd", "\tx"]])).toBe(
      '"\'=HYPERLINK(""x"")",\'+44 7700,\'@SUM(A1),\'-cmd,\'\tx\r\n',
    );
  });

  it("leaves amounts and ordinary text alone", () => {
    expect(toCsv([["-12.50", -3, "-.5", "Harbour Dental", "", null]])).toBe(
      "-12.50,-3,-.5,Harbour Dental,,\r\n",
    );
  });
});
