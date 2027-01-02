// Connecting to Xero or QuickBooks. Owners only.
import { formatDate } from "@airledger/domain";
import { type InvoicesApi } from "../../data/invoices";
import { SYSTEM_LABEL } from "../../data/accountsLink";
import { Loading } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import { useLoad } from "../../useLoad";
import { PlanNotice, useFeature } from "../plans/Features";

const CAME_BACK: Record<string, [string, string]> = {
  connected: ["ok", "Connected. Invoices can now be sent across from the Invoices page."],
  declined: ["error", "The connection wasn't approved, so nothing changed."],
  expired: ["error", "That took too long. Press Connect again."],
  failed: ["error", "The connection didn't work. Press Connect again, and if it keeps failing, tell us."],
  "no-organisation": ["error", "No company was chosen. Press Connect again and pick your company."],
};

/** Connect Xero or QuickBooks once; after that invoices go across from the Invoices page. */
export function LiveConnection(p: { invoices: InvoicesApi; came: string; state: string }) {
  // Coming back from Xero or Intuit, the connection is finished first, so what's shown is the result.
  const conn = useLoad(async () => {
    const came = p.came === "finish" ? await p.invoices.finishConnect(p.state) : p.came;
    return { came, connection: await p.invoices.connection() };
  }, [p.invoices, p.came, p.state]);
  const onPlan = useFeature("accounts_sync");
  const act = useAction();
  const c = conn.value?.connection;
  const back = conn.value ? CAME_BACK[conn.value.came] : undefined;
  const connect = (system: "xero" | "quickbooks") =>
    void act.run(async () => {
      window.location.assign(await p.invoices.connectUrl(system));
    });
  return (
    <section className="card form" aria-label="Live connection">
      <h2>Live connection</h2>
      {back && <p className={back[0] === "ok" ? "banner ok" : "error"}>{back[1]}</p>}
      <PlanNotice feature="accounts_sync">
        {c
          ? `${SYSTEM_LABEL[c.system]} is still connected, but nothing is sent or brought back.`
          : "You can export invoices as a CSV on any plan."}
      </PlanNotice>
      <ErrorLine error={conn.error || act.error} />
      {conn.value === undefined ? (
        <Loading />
      ) : c ? (
        <>
          <p>
            Connected to <b>{SYSTEM_LABEL[c.system]}</b>
            {c.tenant_name ? ` (${c.tenant_name})` : ""} since {formatDate(c.connected_at.slice(0, 10))}.
            {c.last_sync_at && ` Last synced ${formatDate(c.last_sync_at.slice(0, 10))}.`}
          </p>
          {c.last_error && <p className="error">Last problem: {c.last_error}</p>}
          {onPlan && (
            <p className="note">
              Invoices you send go into {SYSTEM_LABEL[c.system]}
              {c.system === "xero" ? " as drafts, ready to approve" : ""}, with the customer added if they're
              new. Payments come back here by themselves.
            </p>
          )}
          <div className="row">
            <button
              className="btn"
              disabled={act.busy}
              onClick={() => {
                if (!window.confirm(`Disconnect ${SYSTEM_LABEL[c.system]}? You can connect again any time.`))
                  return;
                void act.run(async () => {
                  await p.invoices.disconnect();
                  conn.reload();
                });
              }}
            >
              Disconnect
            </button>
          </div>
        </>
      ) : !onPlan ? null : (
        <>
          <p className="note">
            Connect once and invoices go straight into your accounts, with no CSV to download and import.
            You'll sign in to your accounts software and approve Air Ledger.
          </p>
          <div className="row">
            <button className="btn pri" disabled={act.busy} onClick={() => connect("xero")}>
              Connect Xero
            </button>
            <button className="btn pri" disabled={act.busy} onClick={() => connect("quickbooks")}>
              Connect QuickBooks
            </button>
          </div>
          <p className="note">
            Sage 50 runs on your computer with no online connection, so it uses the CSV export.
          </p>
        </>
      )}
    </section>
  );
}
