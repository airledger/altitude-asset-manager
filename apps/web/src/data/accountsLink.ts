// The live link to Xero or QuickBooks, through the accounts function.
import type { Db } from "../supabase";
import { appOrigin } from "../native";
import { fail, invoke, one } from "../db";

/** The live link to Xero or QuickBooks, as owners see it (never the tokens). */
export type AccountsConnection = {
  system: "xero" | "quickbooks";
  tenant_name: string;
  connected_at: string;
  last_sync_at: string | null;
  last_error: string;
};

export type SyncResult = {
  system: "xero" | "quickbooks";
  sent: number;
  paid: number;
  errors: { number: string; error: string }[];
};

export const SYSTEM_LABEL = { xero: "Xero", quickbooks: "QuickBooks" } as const;

export function accountsLinkApi(sb: Db, orgId: string) {
  async function accountsCall<T>(body: Record<string, unknown>): Promise<T> {
    return one({ data: await invoke<T>(sb, "accounts", { ...body, orgId }), error: null });
  }

  return {
    /** The live connection to Xero or QuickBooks, if there is one. */
    async connection(): Promise<AccountsConnection | null> {
      const { data, error } = await sb.rpc("accounts_connection", { p_org: orgId });
      fail(error);
      const c = (data ?? [])[0];
      return c && (c.system === "xero" || c.system === "quickbooks") ? { ...c, system: c.system } : null;
    },
    /** Asks the server where to send the owner to approve the connection. */
    async connectUrl(system: "xero" | "quickbooks"): Promise<string> {
      const out = await accountsCall<{ url: string }>({
        action: "connect",
        system,
        returnTo: `${appOrigin()}/`,
      });
      return out.url;
    },
    /**
     * Finishes a connection this owner started: Xero or Intuit sent them back with a state, and only the owner who
     * pressed Connect, signed in, can turn it into a connection. Returns "connected" or why it didn't.
     */
    async finishConnect(state: string): Promise<string> {
      return (await accountsCall<{ result: string }>({ action: "finish", state })).result;
    },
    disconnect: () => accountsCall<{ ok: boolean }>({ action: "disconnect" }),
    /** Sends these invoices (and their customers) across, then brings back what's been paid. */
    sync: (ids: string[]) => accountsCall<SyncResult>({ action: "sync", invoices: ids }),
  };
}
