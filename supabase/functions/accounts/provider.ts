// Xero and QuickBooks: their addresses, tokens (kept encrypted) and how to call them.
import { adminClient } from "../_shared/caller.ts";
import { apiError, type System } from "./map.ts";

export const env = (k: string) => Deno.env.get(k) ?? "";
export const REDIRECT = `${env("SUPABASE_URL")}/functions/v1/accounts`;
export const admin = adminClient();

export class Problem extends Error {}

export const PROVIDER = {
  xero: {
    label: "Xero",
    id: () => env("XERO_CLIENT_ID"),
    secret: () => env("XERO_CLIENT_SECRET"),
    authorize: "https://login.xero.com/identity/connect/authorize",
    token: "https://identity.xero.com/connect/token",
    revoke: "https://identity.xero.com/connect/revocation",
    // Granular scopes: apps made after 2 March 2026 can't ask for the old broad ones.
    scope: "offline_access accounting.contacts accounting.invoices",
  },
  quickbooks: {
    label: "QuickBooks",
    id: () => env("QB_CLIENT_ID"),
    secret: () => env("QB_CLIENT_SECRET"),
    authorize: "https://appcenter.intuit.com/connect/oauth2",
    token: "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer",
    revoke: "https://developer.api.intuit.com/v2/oauth2/tokens/revoke",
    scope: "com.intuit.quickbooks.accounting",
  },
} as const;
export const qbBase = () =>
  env("QB_ENV") === "sandbox" ? "https://sandbox-quickbooks.api.intuit.com" : "https://quickbooks.api.intuit.com";

type Tokens = { access: string; refresh: string };

export async function tokenRequest(system: System, form: Record<string, string>) {
  const p = PROVIDER[system];
  const res = await fetch(p.token, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${p.id()}:${p.secret()}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams(form),
  });
  const b = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || typeof b.access_token !== "string")
    throw new Problem(`${p.label} sign-in failed (${String(b.error ?? res.status)}). Connect again.`);
  return {
    tokens: { access: b.access_token, refresh: String(b.refresh_token ?? "") } as Tokens,
    expiresAt: new Date(Date.now() + (Number(b.expires_in) || 1800) * 1000),
  };
}

let keyPromise: Promise<CryptoKey> | null = null;
function key() {
  keyPromise ??= (async () => {
    const raw = env("ACCOUNTS_TOKEN_KEY") || `accounts-tokens:${env("SUPABASE_SERVICE_ROLE_KEY")}`;
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
  })();
  return keyPromise;
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export async function seal(t: Tokens): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), new TextEncoder().encode(JSON.stringify(t)));
  return `${b64(iv)}.${b64(new Uint8Array(data))}`;
}
export async function open(s: string): Promise<Tokens> {
  try {
    const [iv, data] = s.split(".");
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await key(), unb64(data));
    return JSON.parse(new TextDecoder().decode(plain)) as Tokens;
  } catch (e) {
    // The key has changed (ACCOUNTS_TOKEN_KEY, or the service key it falls back to) since these were kept.
    console.error("Couldn't read the stored accounts tokens", e);
    throw new Problem("The connection to your accounts software needs renewing. Disconnect it, then connect again.");
  }
}

export type Connection = {
  org_id: string;
  system: System;
  tenant_id: string;
  tenant_name: string;
  tokens: string;
  expires_at: string;
};

/** A working access token, refreshing it (and storing the new refresh token) when it's about to run out. */
export async function accessFor(c: Connection): Promise<string> {
  const t = await open(c.tokens);
  if (new Date(c.expires_at).getTime() - Date.now() > 60_000) return t.access;
  const { tokens, expiresAt } = await tokenRequest(c.system, { grant_type: "refresh_token", refresh_token: t.refresh });
  if (!tokens.refresh) tokens.refresh = t.refresh;
  // Xero and Intuit replace the refresh token each time: if the new one isn't stored, the connection dies once
  // the old one stops working, so a failed save stops the sync here (review B13).
  const { error } = await admin
    .from("accounts_connections")
    .update({ tokens: await seal(tokens), expires_at: expiresAt.toISOString() })
    .eq("org_id", c.org_id);
  if (error) throw error;
  return tokens.access;
}

/** Calls the accounts system's API, turning its error replies into a readable reason. */
export function apiFor(c: Connection, access: string) {
  return async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url =
      c.system === "xero"
        ? `https://api.xero.com/api.xro/2.0/${path}`
        : `${qbBase()}/v3/company/${c.tenant_id}/${path}${path.includes("?") ? "&" : "?"}minorversion=75`;
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${access}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(c.system === "xero" ? { "xero-tenant-id": c.tenant_id } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const b = await res.json().catch(() => ({}));
    if (!res.ok) throw new Problem(apiError(c.system, res.status, b));
    return b as T;
  };
}

/** Tells Xero or QuickBooks to forget the connection. Best effort: the tokens are being thrown away either way. */
export async function revoke(c: Pick<Connection, "system" | "tokens">): Promise<void> {
  try {
    const t = await open(c.tokens);
    const p = PROVIDER[c.system];
    const xero = c.system === "xero";
    const res = await fetch(p.revoke, {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${p.id()}:${p.secret()}`)}`,
        "Content-Type": xero ? "application/x-www-form-urlencoded" : "application/json",
        Accept: "application/json",
      },
      body: xero ? new URLSearchParams({ token: t.refresh }) : JSON.stringify({ token: t.refresh }),
    });
    if (!res.ok) console.warn("revoke refused", c.system, res.status);
  } catch (e) {
    console.warn("revoke failed", e);
  }
}
