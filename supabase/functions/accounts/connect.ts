// Connecting a business to its accounts software, and disconnecting it.
import { approvedTenant, type System, type XeroTenant } from "./map.ts";
import { appUrl } from "../_shared/http.ts";
import { admin, env, Problem, PROVIDER, qbBase, REDIRECT, revoke, seal, tokenRequest, type Connection } from "./provider.ts";

export async function startConnect(orgId: string, userId: string, system: System, returnTo: string) {
  const p = PROVIDER[system];
  if (!p.id() || !p.secret())
    throw new Problem(`${p.label} isn't set up on this server yet (its developer app keys are missing).`);
  const state = crypto.randomUUID() + crypto.randomUUID().slice(0, 8);
  await admin.from("accounts_oauth_states").delete().lt("created_at", new Date(Date.now() - 3600_000).toISOString());
  const { error } = await admin
    .from("accounts_oauth_states")
    .insert({ state, org_id: orgId, user_id: userId, system, return_to: returnTo });
  if (error) throw error;
  const q = new URLSearchParams({
    response_type: "code",
    client_id: p.id(),
    redirect_uri: REDIRECT,
    scope: p.scope,
    state,
  });
  return `${p.authorize}?${q}`;
}

// Xero or Intuit sends the browser back here. Nothing is connected yet: the code is kept against the state,
// and the browser goes back to the app, where the owner who started it finishes it with their own sign-in.
// That way an approval link sent to someone else can't link their company to this business (review S5).
export async function connectCallback(url: URL): Promise<Response> {
  const state = url.searchParams.get("state") ?? "";
  const { data: st } = await admin.from("accounts_oauth_states").select("*").eq("state", state).maybeSingle();
  const base = String(appUrl(st?.return_to) || env("APP_URL") || "https://app.airledger.co.uk").replace(/#.*$/, "");
  const back = (q: string) => Response.redirect(`${base}#/pricing?accounts=${q}`, 302);
  if (!st || st.called_back_at || Date.now() - new Date(st.created_at).getTime() > 3600_000) return back("expired");
  if (url.searchParams.get("error") || !url.searchParams.get("code")) {
    await admin.from("accounts_oauth_states").delete().eq("state", state);
    return back("declined");
  }
  const { error } = await admin
    .from("accounts_oauth_states")
    .update({
      code: url.searchParams.get("code"),
      realm_id: url.searchParams.get("realmId"),
      called_back_at: new Date().toISOString(),
    })
    .eq("state", state);
  if (error) {
    console.error("Couldn't keep the accounts code", error);
    return back("failed");
  }
  return back(`finish&s=${encodeURIComponent(state)}`);
}

/** The owner's app finishes the connection it started. Returns "connected", or why it didn't. */
export async function finishConnect(orgId: string, userId: string, state: string): Promise<string> {
  const { data: st } = await admin.from("accounts_oauth_states").select("*").eq("state", state).maybeSingle();
  if (!st || st.org_id !== orgId || st.user_id !== userId || !st.code) return "expired";
  await admin.from("accounts_oauth_states").delete().eq("state", state);
  if (Date.now() - new Date(st.created_at).getTime() > 3600_000) return "expired";
  const system = st.system as System;
  try {
    const { tokens, expiresAt } = await tokenRequest(system, {
      grant_type: "authorization_code",
      code: st.code,
      redirect_uri: REDIRECT,
    });
    let tenantId = "";
    let tenantName = "";
    if (system === "xero") {
      const res = await fetch("https://api.xero.com/connections", {
        headers: { Authorization: `Bearer ${tokens.access}`, Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`Xero wouldn't list the organisations (${res.status})`);
      const org = approvedTenant((await res.json()) as XeroTenant[], tokens.access);
      if (!org) return "no-organisation";
      tenantId = org.tenantId;
      tenantName = org.tenantName;
    } else {
      tenantId = st.realm_id ?? "";
      if (!tenantId) return "no-organisation";
      const res = await fetch(`${qbBase()}/v3/company/${tenantId}/companyinfo/${tenantId}?minorversion=75`, {
        headers: { Authorization: `Bearer ${tokens.access}`, Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`QuickBooks wouldn't give the company's details (${res.status})`);
      const b = (await res.json().catch(() => ({}))) as { CompanyInfo?: { CompanyName?: string } };
      tenantName = b.CompanyInfo?.CompanyName ?? "";
    }
    const { data: prev, error: prevError } = await admin
      .from("accounts_connections")
      .select("system, tenant_id")
      .eq("org_id", st.org_id)
      .maybeSingle();
    if (prevError) throw prevError;
    // A different company: customer ids from the old one mean nothing there.
    if (prev && (prev.system !== system || prev.tenant_id !== tenantId)) {
      const { error } = await admin
        .from("client_billing")
        .update({ external_system: null, external_id: null })
        .eq("org_id", st.org_id);
      if (error) throw error;
    }
    const { error } = await admin.from("accounts_connections").upsert({
      org_id: st.org_id,
      system,
      tenant_id: tenantId,
      tenant_name: tenantName,
      tokens: await seal(tokens),
      expires_at: expiresAt.toISOString(),
      connected_by: st.user_id,
      connected_at: new Date().toISOString(),
      last_error: "",
    });
    if (error) throw error;
    // Remember which accounts software the business uses, so exports and the Invoices page match.
    const app = await admin.from("org_settings").update({ accounts_app: system }).eq("org_id", st.org_id);
    if (app.error) console.error("Connected, but the accounts app setting wasn't saved", st.org_id, app.error);
    return "connected";
  } catch (e) {
    console.error("connect failed", e);
    return "failed";
  }
}

export async function disconnect(orgId: string) {
  const { data, error } = await admin.from("accounts_connections").select("*").eq("org_id", orgId).maybeSingle();
  if (error) throw error;
  if (!data) return;
  await revoke(data as Connection);
  const gone = await admin.from("accounts_connections").delete().eq("org_id", orgId);
  if (gone.error) throw gone.error;
  const ids = await admin.from("client_billing").update({ external_system: null, external_id: null }).eq("org_id", orgId);
  if (ids.error) throw ids.error;
}
