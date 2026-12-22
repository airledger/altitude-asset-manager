// Lists past the server's 1,000-row reply limit come back whole (review B3). The fake caps replies at 1,000 rows
// as the real server does, so these fail if a list is read in one go.
import { describe, expect, it } from "vitest";
import { assets } from "./data/assets";
import { all } from "./db";
import { jobsApi } from "./data/jobs";
import { fakeSupabase } from "./test/fakeSupabase";
import { todayIso } from "./dates";

const many = <T>(n: number, row: (i: number) => T) => Array.from({ length: n }, (_, i) => row(i));

describe("lists longer than one server reply", () => {
  it("all() reads every page and stops at the short one", async () => {
    const { client } = fakeSupabase({ tables: { units: many(2345, (i) => ({ id: `u${i}` })) } });
    const got = await all((from, to) => client.from("units").select("id").order("id").range(from, to));
    expect(got).toHaveLength(2345);
    expect(new Set(got.map((u) => u.id)).size).toBe(2345);
  });

  it("a busy business still sees today's job, which sorts after 1,200 older ones", async () => {
    const old = many(1200, (i) => ({
      id: `j${i}`,
      system_id: "s1",
      type: "Annual service",
      status: "completed",
      date: "2024-01-01",
    }));
    const today = { id: "j-today", system_id: "s1", type: "Breakdown", status: "booked", date: todayIso() };
    const { client } = fakeSupabase({ tables: { jobs: [...old, today] } });
    const jobs = await jobsApi(client, "org-a").jobs();
    expect(jobs).toHaveLength(1201);
    expect(jobs.some((j) => j.id === "j-today")).toBe(true);
  });

  it("the asset register gets every unit and install", async () => {
    const { client } = fakeSupabase({
      tables: { units: many(1500, (i) => ({ id: `u${i}` })), systems: many(1100, (i) => ({ id: `s${i}` })) },
    });
    const a = assets(client, "org-a");
    expect(await a.allUnits()).toHaveLength(1500);
    expect(await a.allSystems()).toHaveLength(1100);
  });
});
