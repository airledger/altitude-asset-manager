// The invoice list (#/invoices), which drafts completed jobs as it opens. Owners only.
import { formatDate, formatMoney } from "@airledger/domain";
import { useState } from "react";
import { Icon } from "../../icons";
import { totals } from "../../billing";
import { type InvoicesApi } from "../../data/invoices";
import { type SyncResult, SYSTEM_LABEL } from "../../data/accountsLink";
import type { JobsApi } from "../../data/jobs";
import { Empty, Loading, PageHead } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import { go } from "../../nav";
import { todayIso } from "../../dates";
import { useLoad } from "../../useLoad";
import { download } from "../../files";
import { PlanNotice, useFeature } from "../plans/Features";

export const APP_LABEL = { xero: "Xero", quickbooks: "QuickBooks", sage: "Sage 50" } as const;

const FILTERS = { draft: "To export", exported: "Exported", all: "All" } as const;

type Filter = keyof typeof FILTERS;

export function InvoicesPage(p: { invoices: InvoicesApi; jobs: JobsApi; query: URLSearchParams }) {
  const filter: Filter = Object.hasOwn(FILTERS, p.query.get("show") ?? "")
    ? (p.query.get("show") as Filter)
    : "draft";
  // Draft any completed jobs first, then load the list.
  const data = useLoad(async () => {
    // Contract billing or drafting going wrong is reported, never in place of the invoice list (review B17).
    const contractBills = await p.invoices.billContracts().catch((e: Error) => e.message);
    const drafts = await p.invoices
      .draftPending((id) => p.jobs.record(id), todayIso())
      .catch((e: Error) => ({
        drafted: 0,
        covered: 0,
        failed: [{ job: "Completed jobs", reason: e.message }],
      }));
    const made = {
      ...drafts,
      contractBills: typeof contractBills === "number" ? contractBills : 0,
      contractError: typeof contractBills === "string" ? contractBills : "",
    };
    // When connected, bring back what's been paid before listing.
    const connection = await p.invoices.connection().catch(() => null);
    const pulled = connection ? await p.invoices.sync([]).catch((e: Error) => e.message) : null;
    const [list, accounts, covered] = await Promise.all([
      p.invoices.invoices(),
      p.invoices.accounts(),
      p.invoices.jobsBilled("plan"),
    ]);
    return { made, list, accounts, covered, connection, pulled };
  }, [p.invoices, p.jobs]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const act = useAction();
  const d = data.value;
  const shown = (d?.list ?? []).filter((i) => filter === "all" || i.status === filter);
  const toExport = shown.filter((i) => i.status === "draft");
  const chosen = toExport.filter((i) => picked.has(i.id));
  const batch = chosen.length ? chosen : toExport;
  // Say which: "all 12" when none are ticked, "3 ticked" when some are, so nobody exports everything by surprise.
  const which = chosen.length ? `${chosen.length} ticked` : batch.length === 1 ? "1" : `all ${batch.length}`;
  const app = d ? APP_LABEL[d.accounts.accounts_app] : "";
  // Connected on a bigger plan: nothing goes across now, so it's the CSV export like everyone else.
  const onPlan = useFeature("accounts_sync");
  const live = d?.connection && onPlan ? SYSTEM_LABEL[d.connection.system] : "";
  const [result, setResult] = useState<SyncResult | null>(null);

  function sendNow() {
    void act.run(async () => {
      setResult(await p.invoices.sync(batch.map((i) => i.id)));
      setPicked(new Set());
      data.reload();
    });
  }

  function exportNow() {
    void act.run(async () => {
      const { csv, app: a } = await p.invoices.exportCsv(batch);
      // Marked first: if that fails there's no file, so the same invoices can't go into the accounts twice.
      await p.invoices.setExported(
        batch.map((i) => i.id),
        true,
      );
      download(new Blob([csv], { type: "text/csv" }), `invoices-${a}-${todayIso()}.csv`);
      setPicked(new Set());
      data.reload();
    });
  }

  return (
    <>
      <PageHead
        title="Invoices"
        sub="Drafted from completed jobs and contracts. Check them, then export to your accounts."
      >
        <a className="btn" href="#/pricing">
          Prices and accounts
        </a>
      </PageHead>
      {d && (d.made.drafted > 0 || d.made.covered > 0 || d.made.contractBills > 0) && (
        <p className="banner ok">
          {[
            d.made.drafted &&
              `${d.made.drafted} new draft invoice${d.made.drafted === 1 ? "" : "s"} from completed jobs`,
            d.made.covered &&
              `${d.made.covered} job${d.made.covered === 1 ? "" : "s"} covered by a service plan`,
            d.made.contractBills &&
              `${d.made.contractBills} contract bill${d.made.contractBills === 1 ? "" : "s"}`,
          ]
            .filter(Boolean)
            .join(", ")}
          .
        </p>
      )}
      {d && (d.made.failed.length > 0 || d.made.contractError) && (
        <section className="banner warn" aria-label="Couldn't draft">
          {d.made.contractError && <p>Contract bills: {d.made.contractError}</p>}
          {d.made.failed.length > 0 && (
            <>
              <p>These completed jobs couldn't be drafted; the rest are below.</p>
              <ul>
                {d.made.failed.map((f, n) => (
                  <li key={n}>
                    {f.job}: {f.reason}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
      <section className="card">
        <div className="chips" role="group" aria-label="Show">
          {(Object.keys(FILTERS) as Filter[]).map((f) => (
            <button
              key={f}
              className="chip"
              aria-pressed={f === filter}
              onClick={() => go(f === "draft" ? "#/invoices" : `#/invoices?show=${f}`)}
            >
              {FILTERS[f]}
              {d && ` (${d.list.filter((i) => f === "all" || i.status === f).length})`}
            </button>
          ))}
        </div>
        <ErrorLine error={data.error || act.error} />
        {d?.connection && (
          <PlanNotice feature="accounts_sync">
            Export invoices as a CSV instead, and mark off payments in {SYSTEM_LABEL[d.connection.system]}.
          </PlanNotice>
        )}
        {typeof d?.pulled === "string" && onPlan && (
          <p className="error">
            Couldn't check payments in {live}: {d.pulled}
          </p>
        )}
        {result && (
          <p className={result.errors.length ? "error" : "banner ok"} role="status">
            {result.sent > 0 && `${result.sent} sent to ${SYSTEM_LABEL[result.system]}. `}
            {result.errors.map((e) => `${e.number}: ${e.error}`).join(" ")}
            {!result.sent && !result.errors.length && "Nothing new to send."}
          </p>
        )}
        {!d ? (
          <Loading />
        ) : !shown.length ? (
          <Empty icon="check" title={filter === "draft" ? "Nothing to export" : "No invoices"}>
            Invoices are drafted here when a job is completed.
          </Empty>
        ) : (
          <>
            {toExport.length > 0 &&
              (live ? (
                <div className="row">
                  <button className="btn pri" disabled={act.busy} onClick={sendNow}>
                    <Icon name="send" size={18} />
                    {act.busy ? "Sending…" : `Send ${which} to ${live}`}
                  </button>
                  <button className="btn" disabled={act.busy} onClick={exportNow}>
                    <Icon name="download" size={18} />
                    CSV instead
                  </button>
                  <span className="note">
                    {chosen.length ? "Only the ones ticked." : "Tick invoices to send only those."}
                  </span>
                </div>
              ) : (
                <div className="row">
                  <button className="btn pri" disabled={act.busy} onClick={exportNow}>
                    <Icon name="download" size={18} />
                    Export {which} to {app}
                  </button>
                  <span className="note">
                    {chosen.length ? "Only the ones ticked." : "Tick invoices to export only those."} They're
                    marked exported at the same time.
                  </span>
                </div>
              ))}
            <ul className="rows invoices">
              {shown.map((i) => {
                const t = totals(i);
                return (
                  <li key={i.id}>
                    <div className="item">
                      {i.status === "draft" && (
                        <input
                          type="checkbox"
                          aria-label={`Choose invoice ${i.number}`}
                          checked={picked.has(i.id)}
                          onChange={(e) => {
                            const next = new Set(picked);
                            if (e.currentTarget.checked) next.add(i.id);
                            else next.delete(i.id);
                            setPicked(next);
                          }}
                        />
                      )}
                      <a className="main" href={`#/invoice/${i.id}`}>
                        <span className="t">
                          {i.number} · {i.clients?.name ?? ""}
                        </span>
                        <span className="m">
                          {[
                            formatDate(i.date),
                            i.reference,
                            i.paid_at
                              ? `paid ${formatDate(i.paid_at)}`
                              : Number(i.amount_paid) > 0
                                ? `${formatMoney(Number(i.amount_paid))} paid`
                                : null,
                            i.external_id && i.external_system && i.external_system !== "sage"
                              ? `in ${SYSTEM_LABEL[i.external_system]}`
                              : i.status === "exported" &&
                                i.exported_at &&
                                `exported ${formatDate(i.exported_at.slice(0, 10))}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </a>
                      {Number(i.overpaid) > 0 ? (
                        <span
                          className="pill red"
                          title="Paid more than once: refund the extra from your Stripe dashboard"
                        >
                          Overpaid {formatMoney(Number(i.overpaid))}
                        </span>
                      ) : (
                        i.paid_at && <span className="pill green">Paid</span>
                      )}
                      {i.sync_status === "failed" && !i.external_id && (
                        <span className="pill red" title={i.sync_error}>
                          Not sent
                        </span>
                      )}
                      <span className="amount">{formatMoney(t.gross)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
      {d && d.covered.length > 0 && (
        <section className="card">
          <h2>Covered by a service plan</h2>
          <p className="note">Plan visits with nothing extra to charge. Invoice one anyway if you need to.</p>
          <ul className="rows">
            {d.covered.slice(0, 20).map((j) => (
              <li key={j.id}>
                <a className="item" href={`#/job/${j.id}`}>
                  <span className="main">
                    <span className="t">
                      {j.type} · {j.systems?.clients?.name ?? ""}
                    </span>
                    <span className="m">
                      {[formatDate(j.date), j.systems?.name].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <Icon name="chevron" size={18} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
