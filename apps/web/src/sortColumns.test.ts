// @vitest-environment node
// Every .from("table")...order("column") must name a column the table or view has. Supabase's types accept any
// string there and the fake answers regardless, so a wrong one only fails against a real database: paging the
// refrigerant log by an "id" its view doesn't have stopped the screen loading on beta.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = new URL("./", import.meta.url);
const types = readFileSync(
  new URL("../../../supabase/functions/_shared/database.types.ts", import.meta.url),
  "utf8",
);
const columns = new Map(
  [...types.matchAll(/"(\w+)": \{\s*Row: \{(.*?)\n\s*\}/gs)].map((m) => [
    m[1] ?? "",
    new Set([...(m[2] ?? "").matchAll(/"(\w+)":/g)].map((c) => c[1] ?? "")),
  ]),
);

const sorts = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
  .flatMap((file) =>
    [
      ...readFileSync(new URL(file, src), "utf8").matchAll(/\.from\("(\w+)"\)(.*?)(?=\.from\(|;\n)/gs),
    ].flatMap((q) =>
      [...(q[2] ?? "").matchAll(/\.order\("(\w+)"/g)].map((o) => ({
        file,
        table: q[1] ?? "",
        column: o[1] ?? "",
      })),
    ),
  );

describe("sorting by real columns", () => {
  it("finds the queries and the tables to check them against", () => {
    expect(sorts.length).toBeGreaterThan(20);
    expect(columns.get("refrigerant_log")?.has("job_id")).toBe(true);
  });

  it("only sorts by columns the table has", () => {
    expect(sorts.filter((s) => !columns.get(s.table)?.has(s.column))).toEqual([]);
  });
});
