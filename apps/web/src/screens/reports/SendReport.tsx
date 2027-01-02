// Sending a service report, and when it was sent before.
import { londonStampShort } from "@airledger/domain";
import { useState, type FormEvent } from "react";
import type { Business } from "../../api";
import type { Assets } from "../../data/assets";
import { Area, readForm, Text } from "../../fields";
import { Icon } from "../../icons";
import {
  latest,
  reportFileName,
  viaLabel,
  type ReportRow,
  type ReportsApi,
  refLabel,
  sendsNewestFirst,
} from "../../reports";
import { Loading, PageHead } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import { useLoad } from "../../useLoad";
import { download } from "../../files";
import type { ReportCtx } from "../../issueReport";
import { draft } from "../../reportEmail";

/** Email it (from the business, through Air Ledger), share it, download it, or open it in Mail. */
export function SendReport(p: {
  assets: Assets;
  reports: ReportsApi;
  business: Business;
  ctx: Pick<ReportCtx, "job" | "system">;
  reportId?: string | null;
}) {
  const j = p.ctx.job;
  const data = useLoad(async () => {
    const [list, signoff, client, settings] = await Promise.all([
      p.reports.reports(j.id),
      p.reports.signoff(j.id),
      p.assets.client(p.ctx.system.client_id),
      p.reports.settings(),
    ]);
    return { list, signoff, client, settings };
  }, [p.reports, j.id]);
  const { busy, error, run } = useAction();
  const [done, setDone] = useState("");
  if (!data.value) return data.error ? <ErrorLine error={data.error} /> : <Loading />;
  const { list, signoff, client, settings } = data.value;
  const r = list.find((x) => x.id === p.reportId) ?? latest(list);
  if (!r)
    return (
      <section className="card">
        <p>No report yet. Sign the job off first.</p>
      </section>
    );
  const report = r;
  const d = draft(p.business.name, p.ctx, client, report, signoff?.engineer_name || j.engineer);
  const file = reportFileName(report, client?.name ?? "");
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const getPdf = () => p.reports.pdf(report);
  const emails = (s: string) =>
    s
      .split(/[,;\s]+/)
      .map((x) => x.trim())
      .filter(Boolean);

  function email(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    void run(async () => {
      const to = emails(f.text("to"));
      const cc = emails(f.text("cc"));
      if (!to.length) throw new Error("Who should it go to?");
      const sent = await p.reports.email({
        report,
        filename: file,
        to,
        cc,
        subject: f.text("subject"),
        message: f.text("message"),
        replyTo: settings.email,
      });
      setDone(
        `Emailed to ${[...to, ...cc].join(" and ")}.${sent.reviewAsked ? " They've also been asked for a Google review." : ""}`,
      );
      data.reload();
    });
  }

  return (
    <>
      <PageHead
        back={{ href: `#/job/${j.id}`, label: j.type }}
        title={`Send report ${refLabel(report)}`}
        sub={`${client?.name ?? ""} · ${p.ctx.system.name}`}
      />
      {done && <p className="banner ok">{done}</p>}
      <form className="card form narrowform" onSubmit={email} aria-label="Email the report">
        <ErrorLine error={error} />
        <div className="grid2">
          <Text name="to" label="To" value={signoff?.client_email || client?.email || ""} />
          <Text name="cc" label="Copy to (office)" value={settings.report_email} />
        </div>
        <Text name="subject" label="Subject" value={d.subject} />
        <Area name="message" label="Message" value={d.message} rows={9} />
        <p className="note">
          Sent from “{p.business.name}” at reports@airledger.co.uk, with the PDF attached. Replies go to{" "}
          {settings.email || "your business email (set it in Business)"}.
        </p>
        <div className="row">
          <button className="btn pri" type="submit" disabled={busy}>
            <Icon name="send" size={18} />
            {busy ? "Sending…" : "Email it"}
          </button>
          {canShare && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const { blob } = await getPdf();
                  const pdf = new File([blob], file, { type: "application/pdf" });
                  try {
                    await navigator.share({ files: [pdf], title: d.subject, text: d.message });
                  } catch (e) {
                    if ((e as Error).name === "AbortError") return;
                    throw e;
                  }
                  await p.reports.logSend(report.id, "share");
                  data.reload();
                })
              }
            >
              Share
            </button>
          )}
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const { blob } = await getPdf();
                download(blob, file);
                await p.reports.logSend(report.id, "download");
                data.reload();
              })
            }
          >
            <Icon name="download" size={18} />
            Download
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const form = document.querySelector<HTMLFormElement>('form[aria-label="Email the report"]');
                const f = form ? readForm(form) : null;
                const to = f?.text("to") ?? "";
                const cc = f?.text("cc") ?? "";
                const q = [
                  cc && `cc=${encodeURIComponent(cc)}`,
                  `subject=${encodeURIComponent(f?.text("subject") ?? d.subject)}`,
                  `body=${encodeURIComponent(f?.text("message") ?? d.message)}`,
                ]
                  .filter(Boolean)
                  .join("&");
                // A mail link can't carry a file, so download the PDF first for them to attach. We can't tell
                // whether they then send it, so it's logged as a draft, not as sent.
                const { blob } = await getPdf();
                download(blob, file);
                await p.reports.logSend(report.id, "mail-app", emails(`${to},${cc}`));
                setDone(
                  `Your mail app should open with the message filled in. The PDF (${file}) has been downloaded to this device: attach it before you press send.`,
                );
                data.reload();
                window.location.href = `mailto:${encodeURIComponent(to)}?${q}`;
              })
            }
          >
            Open in Mail
          </button>
        </div>
      </form>
      <SendLog report={report} />
    </>
  );
}

function SendLog({ report }: { report: ReportRow }) {
  const sends = sendsNewestFirst(report);
  if (!sends.length) return null;
  return (
    <section className="card">
      <h2>Sent</h2>
      <ul className="list history">
        {sends.map((s) => (
          <li key={s.id}>
            <div>
              <b>{viaLabel(s.via)}</b>
              {s.sent_to && ` to ${s.sent_to}`} · {londonStampShort(s.sent_at)}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
