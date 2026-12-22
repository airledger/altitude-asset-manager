import { assert, assertEquals } from "jsr:@std/assert@1";
import { fold, ics, londonToUtc, type Job } from "./ics.ts";

const bytes = (s: string) => new TextEncoder().encode(s).length;

Deno.test("lines fold at 75 bytes without breaking a character, and unfold to the original", () => {
  const line = "DESCRIPTION:" + "Boiler room – 2nd floor 🔧 ".repeat(20);
  const folded = fold(line);
  for (const l of folded.split("\r\n")) assert(bytes(l) <= 75, `${bytes(l)} bytes`);
  assert(!folded.includes("\uFFFD"));
  assertEquals(folded.replace(/\r\n /g, ""), line);
  assertEquals(fold("SHORT:1"), "SHORT:1");
});

Deno.test("UK times allow for summer time", () => {
  assertEquals(londonToUtc("2026-07-01", "09:00").toISOString(), "2026-07-01T08:00:00.000Z");
  assertEquals(londonToUtc("2026-12-22", "09:00").toISOString(), "2026-12-22T09:00:00.000Z");
});

Deno.test("an invite and its cancellation share the job's id, with text escaped", () => {
  const job: Job = {
    id: "j1", org_id: "o1", type: "Repair", status: "booked", date: "2026-12-22", time: "09:00", duration_hrs: 2,
    notes: "Bring ladder; ring, then wait", deleted_at: null, people: { name: "Ed", email: "ed@a.test" }, systems: null,
    orgs: { name: "Altitude" },
  };
  const invite = ics("REQUEST", job, 1, "ed@a.test", "jobs@airledger.co.uk", "https://app.test").replace(/\r\n /g, "");
  assert(invite.includes("UID:j1@airledger.co.uk") && invite.includes("DTSTART:20261222T090000Z") && invite.includes("DTEND:20261222T110000Z"));
  assert(invite.includes("Bring ladder\\; ring\\, then wait"));
  assert(ics("CANCEL", job, 2, "ed@a.test", "x", "y").includes("STATUS:CANCELLED"));
});
