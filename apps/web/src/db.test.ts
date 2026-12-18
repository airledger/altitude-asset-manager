import { describe, expect, it } from "vitest";
import { changed, maybe, one, rows } from "./db";

const ok = <T>(data: T) => ({ data, error: null });
const failed = { data: null, error: { message: "permission denied for table jobs" } };

describe("database replies", () => {
  it("passes on the database's message when a call fails", () => {
    for (const read of [rows, one, maybe, changed]) expect(() => read(failed)).toThrow("permission denied");
  });

  it("treats no rows as an empty list", () => {
    expect(rows(ok(null))).toEqual([]);
    expect(rows(ok([1, 2]))).toEqual([1, 2]);
  });

  it("insists on a value only where there must be one", () => {
    expect(one(ok("JOINME"))).toBe("JOINME");
    expect(() => one(ok(null))).toThrow("Nothing came back");
    expect(maybe(ok(null))).toBeNull();
  });

  it("says so when a change reached no row, instead of reporting success", () => {
    expect(() => changed(ok([]))).toThrow("That wasn't saved");
    expect(() => changed(ok(null))).toThrow("That wasn't saved");
    expect(() => changed(ok([{ id: "j1" }]))).not.toThrow();
  });
});
