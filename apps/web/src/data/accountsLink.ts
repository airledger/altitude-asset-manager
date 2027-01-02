// The live link to Xero or QuickBooks, through the accounts function.
import type { Db } from "../supabase";
import { appOrigin } from "../native";
import { fail, invoke, one } from "../db";

/** The live link to Xero or QuickBooks, as owners see it (never the tokens). */
export type AccountsConnection = {
  system: "xero" | "quickbooks";
  /** Which company: invoices remember it, so a switch of company is noticed. */
  tenant_id: string;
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

/** Invoices sent in each call: the server takes at most 100, and a long call can time out. */
const SEND_AT_ONCE = 50;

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
    async sync(ids: string[]): Promise<SyncResult> {
      let all = await accountsCall<SyncResult>({ action: "sync", invoices: ids.slice(0, SEND_AT_ONCE) });
      for (let i = SEND_AT_ONCE; i < ids.length; i += SEND_AT_ONCE) {
        const part = await accountsCall<SyncResult>({
          action: "sync",
          invoices: ids.slice(i, i + SEND_AT_ONCE),
        });
        all = {
          ...part,
          sent: all.sent + part.sent,
          paid: all.paid + part.paid,
          errors: [...all.errors, ...part.errors],
        };
      }
      return all;
    },
  };
}
