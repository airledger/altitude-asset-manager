import { assertEquals } from "jsr:@std/assert@1";
import { appOrigin, appUrl } from "./http.ts";

Deno.test("the app's own sites may call the functions", () => {
  for (const o of [
    "https://app.airledger.co.uk",
    "https://airledger-beta.lingering-grass-c687.workers.dev",
    "capacitor://localhost",
    "http://localhost:5173",
  ])
    assertEquals(appOrigin(o), true, o);
});

Deno.test("other sites can't, even ones that look alike", () => {
  for (const o of [
    null,
    "",
    "https://evil.workers.dev",
    "https://app.airledger.co.uk.evil.test",
    "https://airledger.co.uk.evil.test",
    "http://app.airledger.co.uk",
    "http://localhost.evil.test",
  ])
    assertEquals(appOrigin(o), false, String(o));
});

Deno.test("people are only sent back to the app's own web addresses", () => {
  assertEquals(appUrl("https://app.airledger.co.uk/#/pricing"), "https://app.airledger.co.uk/#/pricing");
  assertEquals(appUrl("https://evil.workers.dev/"), null);
  assertEquals(appUrl("capacitor://localhost/"), null);
  assertEquals(appUrl("javascript:alert(1)"), null);
  assertEquals(appUrl(42), null);
  assertEquals(appUrl("https://app.airledger.co.uk/" + "x".repeat(600)), null);
});
