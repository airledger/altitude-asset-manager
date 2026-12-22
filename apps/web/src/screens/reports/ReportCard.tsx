// A job's service report, on the job's page.
import { londonStampShort } from "@airledger/domain";
import type { Assets } from "../../data/assets";
import { Icon } from "../../icons";
import { fingerprint, latest, reportFileName, snapshot, viaLabel, type ReportsApi } from "../../reports";
import { Loading } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import { useLoad } from "../../useLoad";
import { download } from "../../files";
import type { ReportCtx } from "../../issueReport";

/** On a completed job: sign it off, or the issued report with its sends, and whether it's out of date. */
export function ReportCard(p: {
  assets: Assets;
  reports: ReportsApi;
  ctx: ReportCtx;
  sentTo?: string | null;
  /** The customer was also asked for a Google review. */
  reviewAsked?: boolean;
}) {
  const j = p.ctx.job;
  const data = useLoad(async () => {
    const [list, client] = await Promise.all([
      p.reports.reports(j.id),
      p.assets.client(p.ctx.system.client_id),
    ]);
    const now = await fingerprint(snapshot({ ...p.ctx, client }));
    return { list, now, client };
  }, [p.reports, p.ctx]);
  const { busy, error, run } = useAction();
  if (!data.value)
    return (
      <section className="card">
        <h2>Service report</h2>
        {data.error ? <ErrorLine error={data.error} /> : <Loading />}
      </section>
    );
  const { list, now, client } = data.value;
  const r = latest(list);
  if (!r)
    return (
      <section className="card">
        <h2>Service report</h2>
        <p className="note">Get the engineer's and customer's signatures, and Air Ledger makes the report.</p>
        <a className="btn pri" href={`#/job/${j.id}?do=signoff`}>
          <Icon name="edit" size={18} />
          Sign off and make report
        </a>
      </section>
    );
  const edited = r.hash !== now;
  const sends = r.report_sends ?? [];
  const last = [...sends].sort((a, b) => b.sent_at.localeCompare(a.sent_at))[0];
  return (
    <section className="card">
      <div className="row spread">
        <h2>Service report</h2>
        <span className="pill green">
          {r.ref}
          {r.rev > 1 && ` rev ${r.rev}`}
        </span>
      </div>
      {p.sentTo && (
        <p className="banner ok">
          Emailed to {p.sentTo}.{p.reviewAsked && " They've also been asked for a Google review."}
        </p>
      )}
      {edited && (
        <p className="banner">
          The job has been edited since this report was made. Re-issue it so the customer has the right
          record.
        </p>
      )}
      <ErrorLine error={error} />
      <p className="note">
        Issued {londonStampShort(r.issued_at)}
        {last
          ? ` · ${viaLabel(last.via).toLowerCase()}${last.sent_to ? ` to ${last.sent_to}` : ""} ${londonStampShort(last.sent_at)}`
          : " · not sent yet"}
        {list.length > 1 && ` · ${list.length} revisions`}
      </p>
      <div className="row">
        <a className="btn pri" href={`#/job/${j.id}?do=send`}>
          <Icon name="send" size={18} />
          Send
        </a>
        <button
          className="btn"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const { blob } = await p.reports.pdf(r);
              download(blob, reportFileName(r, client?.name ?? ""));
            })
          }
        >
          <Icon name="download" size={18} />
          Download
        </button>
        {edited && (
          <a className="btn" href={`#/job/${j.id}?do=signoff`}>
            Re-issue as revision {r.rev + 1}
          </a>
        )}
      </div>
    </section>
  );
}
