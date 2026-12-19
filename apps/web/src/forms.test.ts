import { describe, expect, it } from "vitest";
import { readAnswers, readFields } from "./forms";

describe("reading stored forms", () => {
  it("keeps the fields as written", () => {
    expect(
      readFields([
        { id: "a", kind: "number", label: "Suction pressure", unit: "bar", required: true },
        { id: "b", kind: "choice", label: "Filter", options: ["Clean", "Dirty"] },
      ]),
    ).toEqual([
      { id: "a", kind: "number", label: "Suction pressure", unit: "bar", required: true },
      { id: "b", kind: "choice", label: "Filter", options: ["Clean", "Dirty"] },
    ]);
  });

  it("leaves out anything that isn't a field, so one bad row can't break the form", () => {
    expect(readFields([{ id: "a", kind: "dance", label: "?" }, "x", null, { kind: "text" }])).toEqual([]);
    expect(readFields({ id: "a" })).toEqual([]);
    expect(readFields([{ id: "a", kind: "choice", label: "Pick", options: ["One", 2] }])).toEqual([
      { id: "a", kind: "choice", label: "Pick", options: ["One"] },
    ]);
  });

  it("keeps text answers only", () => {
    expect(readAnswers({ a: "pass", b: 3, c: null })).toEqual({ a: "pass" });
    expect(readAnswers(["pass"])).toEqual({});
  });
});
