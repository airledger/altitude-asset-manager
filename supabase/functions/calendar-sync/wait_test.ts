import { assertEquals } from "jsr:@std/assert@1";
import { finished, settled, type Reading } from "./wait.ts";

const AT = "2026-12-22T17:22:50.000Z", LATER = "2026-12-22T17:22:52.000Z";
const reading: Reading = { claimed_at: AT, synced_at: null };
const done: Reading = { claimed_at: AT, synced_at: LATER };

Deno.test("a calendar being read isn't finished until its read is saved", () => {
  assertEquals(finished(reading), false);
  assertEquals(finished({ claimed_at: LATER, synced_at: AT }), false); // read before, being read again
  assertEquals(finished(done), true);
  assertEquals(finished({ claimed_at: AT, synced_at: AT }), true);
});

Deno.test("someone connecting waits for a read that's already under way", async () => {
  const seen = [reading, reading, done];
  let pauses = 0;
  assertEquals(await settled(() => Promise.resolve(seen.shift()!), 5, () => { pauses++; return Promise.resolve(); }), done);
  assertEquals(pauses, 2);
});

Deno.test("but not for ever, or once it's disconnected", async () => {
  const quick = () => Promise.resolve();
  assertEquals(await settled(() => Promise.resolve(reading), 3, quick), null);
  assertEquals(await settled(() => Promise.resolve(null), 3, quick), null);
});
