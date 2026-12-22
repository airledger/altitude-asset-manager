import { assertEquals } from "jsr:@std/assert@1";
import { approvedTenant, type XeroTenant } from "./map.ts";

const org = (tenantId: string, authEventId: string, updatedDateUtc: string): XeroTenant => ({
  tenantId, tenantName: tenantId, tenantType: "ORGANISATION", authEventId, updatedDateUtc,
});
const token = (claims: unknown) => `h.${btoa(JSON.stringify(claims)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.s`;

Deno.test("the Xero company approved in this sign-in is chosen, not one updated more recently", () => {
  const list = [org("other", "e1", "2026-12-22"), org("approved", "e2", "2026-12-01")];
  assertEquals(approvedTenant(list, token({ authentication_event_id: "e2" }))?.tenantId, "approved");
  assertEquals(approvedTenant(list, "not a token")?.tenantId, "other");
  assertEquals(approvedTenant([{ ...list[0]!, tenantType: "PRACTICE" }], "x"), undefined);
});
