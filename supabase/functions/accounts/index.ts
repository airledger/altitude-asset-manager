// Live accounts sync with Xero and QuickBooks Online (part 2). One function, deployed without the gateway's
// sign-in check because Xero and Intuit send the browser back here (GET) after the owner approves; every POST
// checks the caller's sign-in itself and that they own the business, and (except to disconnect) that its plan
// includes the live link.
//
// POST { action: "connect", orgId, system, returnTo }  → { url } to send the owner to Xero/Intuit
// GET  ?code&state from Xero/Intuit → keeps the code, back to the app with #/pricing?accounts=finish&s=<state>
// POST { action: "finish", orgId, state }  → { result: "connected" | why not }, only by the owner who started it
// POST { action: "sync", orgId, invoices?: [ids] }     → sends those invoices (and their customers) across, then
//                                                        brings back what's been paid on invoices already sent
// POST { action: "disconnect", orgId }
//
// Tokens are encrypted (AES-GCM) before they're stored, and only this function can read the table.
// Secrets: XERO_CLIENT_ID, XERO_CLIENT_SECRET, QB_CLIENT_ID, QB_CLIENT_SECRET, optional QB_ENV=sandbox,
// optional ACCOUNTS_TOKEN_KEY (otherwise a key is derived from the service key;
// changing either means each business has to connect again).
import { caller } from "../_shared/caller.ts";
import { appUrl, json, serve, UUID } from "../_shared/http.ts";
import { admin, Problem } from "./provider.ts";
import { startConnect, connectCallback, finishConnect, disconnect } from "./connect.ts";
import { sync } from "./sync.ts";

serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET") return connectCallback(url);
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const { user } = await caller(req);
  if (!user) return json({ error: "Please sign in again" }, 401);
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  const orgId = String(b.orgId ?? "");
  if (!UUID.test(orgId)) return json({ error: "Bad request" }, 400);
  const { data: m } = await admin
    .from("members")
    .select("role")
    .eq("org_id", orgId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (m?.role !== "owner") return json({ error: "Only business owners can connect the accounts." }, 403);
  // A business that has moved to a smaller plan can still disconnect.
  if (b.action !== "disconnect") {
    const { error } = await admin.rpc("require_feature", { p_org: orgId, p_feature: "accounts_sync" });
    // P0001 is the database's own message, which says which plan has it.
    if (error?.code === "P0001") return json({ error: error.message }, 403);
    if (error) throw error;
  }

  try {
    switch (b.action) {
      case "connect": {
        const system = b.system === "quickbooks" ? "quickbooks" : b.system === "xero" ? "xero" : null;
        if (!system) return json({ error: "Bad request" }, 400);
        return json({ url: await startConnect(orgId, user.id, system, appUrl(b.returnTo) ?? "") });
      }
      case "finish":
        return json({ result: await finishConnect(orgId, user.id, String(b.state ?? "")) });
      case "sync": {
        const ids = Array.isArray(b.invoices) ? b.invoices.map(String).filter((x) => UUID.test(x)) : [];
        return json(await sync(orgId, ids));
      }
      case "disconnect":
        await disconnect(orgId);
        return json({ ok: true });
      default:
        return json({ error: "Bad request" }, 400);
    }
  } catch (e) {
    if (e instanceof Problem) {
      const { error } = await admin.from("accounts_connections").update({ last_error: e.message }).eq("org_id", orgId);
      if (error) console.error("Couldn't note the accounts error", orgId, error);
      return json({ error: e.message }, 422);
    }
    console.error(e);
    return json({ error: "Something went wrong talking to the accounts software." }, 500);
  }
});
