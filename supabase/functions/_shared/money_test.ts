import { assertEquals } from "jsr:@std/assert@1";
import { pence, round2 } from "./money.ts";

Deno.test("money rounds like Postgres round(numeric, 2)", () => {
  assertEquals(round2(0.5 * 2.01), 1.01);
  assertEquals(round2(2.5 * 0.41), 1.03);
  assertEquals(round2(1.005), 1.01);
  assertEquals(round2(-1.005), -1.01);
  assertEquals(pence(1.01), 101);
  assertEquals(pence(19.99), 1999);
  assertEquals(Object.is(round2(-0.001), 0), true);
});
