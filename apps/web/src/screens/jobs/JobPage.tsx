// A job's page (#/job/...): the job itself, or booking, completing, signing off or sending its report.
import { useMemo } from "react";
import type { Business } from "../../api";
import type { Assets } from "../../data/assets";
import { Icon } from "../../icons";
import { toPart, type JobsApi } from "../../data/jobs";
import { useOutbox } from "../Outbox";
import { RamsCard } from "../Documents";
import { TimesCard } from "../Timesheets";
import { OnMyWayCard } from "../Texts";
import { FormsCard } from "../Forms";
import { SubChargeCard, SubReplyCard, subReplyText } from "../Subs";
import type { SubsApi } from "../../subs";
import { formsForJob, formsToDo, type FormsApi, type JobForm } from "../../forms";
import type { SmsApi } from "../../sms";
import type { TimesApi } from "../../timesheets";
import { ReportCard } from "../reports/ReportCard";
import { SendReport } from "../reports/SendReport";
import { SignOff } from "../reports/SignOff";
import { type ReportCtx } from "../../issueReport";
import type { ReportsApi } from "../../reports";
import type { InvoicesApi } from "../../data/invoices";
import { JobBillingCard } from "../invoices/BillingCards";
import { Loading, PageHead } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import { go } from "../../nav";
import { useLoad } from "../../useLoad";
import { unitTitle } from "../../units";
import { when, hrs, statusPill } from "./format";
import { useJobContext, partsFor } from "./useJobContext";
import { PartsTable, RecordView } from "./RecordView";
import { BookJob } from "./BookJob";
import { CompleteJob } from "./CompleteJob";
import { londonTime } from "@airledger/domain";

export function JobPage(p: {
  assets: Assets;
  jobs: JobsApi;
  id: string;
  query: URLSearchParams;
  business: Business;
  userId: string;
  reports: ReportsApi;
  /** Set off, arrived and finished times. */
  times?: TimesApi;
  /** Text messages to the customer. */
  sms?: SmsApi;
  /** Forms and checklists. */
  forms?: FormsApi;
  /** Subcontractors' replies and charges. */
  subs?: SubsApi;
  /** Owners only. */
  invoices?: InvoicesApi | null;
}) {
  const isNew = p.id === "new";
  const job = useLoad(() => (isNew ? Promise.resolve(null) : p.jobs.job(p.id)), [p.jobs, p.id]);
  const record = useLoad(() => (isNew ? Promise.resolve(undefined) : p.jobs.record(p.id)), [p.jobs, p.id]);
  const j = job.value ?? null;
  const ctx = useJobContext(p.assets, p.jobs, j?.system_id ?? p.query.get("system"));
  const mode = p.query.get("do");
  const act = useAction();
  const owner = p.business.role === "owner";
  const sub = p.business.role === "sub";
  const { items: outbox } = useOutbox();
  const waiting = outbox.find((i) => i.kind === "complete" && i.jobId === p.id);
  const me = useLoad(() => p.jobs.me().catch(() => null), [p.jobs]);
  // Forms for this job; with no signal and nothing cached, the job still works without them.
  const formData = useLoad(
    () =>
      p.forms && !isNew
        ? Promise.all([p.forms.templates(), p.forms.forJob(p.id)]).then(
            ([templates, saved]) => ({ templates, saved }),
            () => null,
          )
        : Promise.resolve(null),
    [p.forms, p.id],
  );
  // Forms filled in with no signal show as saved straight away.
  const pendingForms = outbox
    .filter((i): i is typeof i & { kind: "form" } => i.kind === "form" && i.form.job_id === p.id && !i.error)
    .map((i) => i.form);
  const savedForms: JobForm[] = [
    ...(formData.value?.saved ?? []).filter(
      (s) => !pendingForms.some((x) => x.template_id === s.template_id && x.template_id !== null),
    ),
    ...pendingForms,
  ];
  const reportCtx = useMemo<ReportCtx | null>(
    () =>
      job.value && record.value && ctx.value
        ? {
            job: job.value,
            record: record.value,
            system: ctx.value.system,
            units: ctx.value.units,
            history: ctx.value.history,
            settings: ctx.value.settings,
          }
        : null,
    [job.value, record.value, ctx.value],
  );

  // Wait for the install, so the form doesn't reset its defaults (and what's been typed) when it arrives.
  if (isNew && p.query.get("system") && ctx.value === undefined && !ctx.error) return <Loading />;
  if (isNew)
    return (
      <>
        <PageHead back={{ href: "#/jobs", label: "Jobs" }} title="Book a job" />
        <BookJob {...p} job={null} ctx={ctx.value ?? null} />
      </>
    );
  if (job.error) return <ErrorLine error={job.error} />;
  if (job.value === undefined) return <Loading />;
  if (!j)
    return (
      <section className="card">
        <h1>Not found</h1>
        <p>
          That job doesn't exist in this business, or it's been deleted. <a href="#/jobs">Back to jobs</a>
        </p>
      </section>
    );
  const back = { href: `#/job/${j.id}`, label: j.type };
  const reload = () => {
    go(`#/job/${j.id}`);
    job.reload();
    record.reload();
    ctx.reload();
  };
  if (mode === "edit")
    return (
      <>
        <PageHead back={back} title="Edit booking" />
        <BookJob {...p} job={j} ctx={ctx.value ?? null} />
      </>
    );
  if (mode === "signoff" || mode === "send") {
    if (j.status !== "completed") return <ErrorLine error="Complete the job first." />;
    if (!reportCtx) return <Loading />;
    return mode === "signoff" ? (
      <SignOff assets={p.assets} jobs={p.jobs} reports={p.reports} business={p.business} ctx={reportCtx} />
    ) : (
      <SendReport
        assets={p.assets}
        reports={p.reports}
        business={p.business}
        ctx={reportCtx}
        reportId={p.query.get("report")}
      />
    );
  }
  const templates = formData.value?.templates ?? [];
  const toDo = j && j.status !== "completed" ? formsToDo(j.type, templates, savedForms) : [];
  if (mode === "complete" && toDo.length)
    return (
      <>
        <PageHead
          back={back}
          title="Complete job"
          sub={`${j.systems?.clients?.name ?? ""} · ${j.systems?.name ?? ""}`}
        />
        <section className="card">
          <p className="banner">Before completing this job, fill in: {toDo.join(", ")}.</p>
          <a className="btn pri" href={`#/job/${j.id}`}>
            Back to the job
          </a>
        </section>
      </>
    );
  if (mode === "complete") {
    if (!ctx.value || !record.value) return <Loading />;
    return (
      <>
        <PageHead
          back={back}
          title={j.status === "completed" ? "Edit record" : "Complete job"}
          sub={`${j.systems?.clients?.name ?? ""} · ${j.systems?.name ?? ""}`}
        />
        <CompleteJob
          assets={p.assets}
          jobs={p.jobs}
          job={j}
          ctx={ctx.value}
          record={record.value}
          done={(how) => {
            // Straight on to sign-off after a first completion; an edit goes back to the job,
            // where the report card says if the report needs re-issuing.
            if (how === "sent" && j.status !== "completed") {
              go(`#/job/${j.id}?do=signoff`);
              job.reload();
              record.reload();
              ctx.reload();
            } else reload();
          }}
        />
      </>
    );
  }

  const parts = ctx.value ? partsFor(j, ctx.value, record.value) : [];
  const s = j.systems;
  const run = (f: () => Promise<void>) => void act.run(async () => (await f(), reload()));
  return (
    <>
      <PageHead
        back={{ href: "#/jobs", label: "Jobs" }}
        title={j.type}
        sub={
          <>
            {s?.clients?.name} · <a href={`#/system/${j.system_id}`}>{s?.name}</a>
          </>
        }
      >
        {statusPill(j)}
      </PageHead>
      <ErrorLine error={act.error || ctx.error || record.error} />
      {j.status === "booked" && j.customer_response === "accepted" && (
        <p className="banner ok">The customer accepted this visit in their portal.</p>
      )}
      {j.status === "booked" && j.customer_response === "change" && (
        <p className="banner" role="status">
          The customer asked for another time{j.customer_note ? `: "${j.customer_note}"` : "."} Reschedule it
          and they'll be asked again.
        </p>
      )}
      {owner && j.people?.sub && j.status === "booked" && (
        <p className={`banner${j.sub_reply === "accepted" ? " ok" : ""}`} role="status">
          {subReplyText(j.sub_reply ?? "", j.sub_reply_note ?? "", j.people.name)}
        </p>
      )}
      {sub && p.subs && j.status === "booked" && (
        <SubReplyCard
          subs={p.subs}
          jobId={j.id}
          reply={j.sub_reply ?? ""}
          note={j.sub_reply_note ?? ""}
          business={p.business.name}
          saved={reload}
        />
      )}
      {waiting && (
        <p className="banner">
          {waiting.error
            ? `Completed on this phone but not saved: ${waiting.error}`
            : `Completed on this phone at ${londonTime(new Date(waiting.createdAt).toISOString())}. It sends by itself when there's signal.`}
        </p>
      )}
      <section className="card">
        <div className="pgactions">
          {j.status === "booked" && (
            <>
              <a className="btn pri" href={`#/job/${j.id}?do=complete`}>
                <Icon name="check" size={18} />
                Complete job
              </a>
              {!sub && (
                <a className="btn" href={`#/job/${j.id}?do=edit`}>
                  <Icon name="edit" size={18} />
                  Edit or reschedule
                </a>
              )}
              {!j.materials_ordered && parts.length > 0 && (
                <button
                  className="btn"
                  disabled={act.busy}
                  onClick={() => run(() => p.jobs.markPartsOrdered(j.id, parts.map(toPart)))}
                >
                  Mark parts ordered
                </button>
              )}
              {!sub && (
                <button
                  className="btn"
                  disabled={act.busy}
                  onClick={() =>
                    confirm("Cancel this job?") && run(() => p.jobs.setStatus(j.id, "cancelled"))
                  }
                >
                  Cancel job
                </button>
              )}
            </>
          )}
          {j.status === "completed" && (
            <a className="btn" href={`#/job/${j.id}?do=complete`}>
              <Icon name="edit" size={18} />
              Edit record
            </a>
          )}
          {j.status === "cancelled" && !sub && (
            <>
              <button
                className="btn pri"
                disabled={act.busy}
                onClick={() => run(() => p.jobs.setStatus(j.id, "booked"))}
              >
                Re-open
              </button>
              {owner && (
                <button
                  className="btn danger"
                  disabled={act.busy}
                  onClick={() =>
                    confirm("Delete this job for good?") &&
                    void act.run(async () => {
                      await p.jobs.deleteJob(j.id);
                      go("#/jobs");
                    })
                  }
                >
                  Delete job
                </button>
              )}
            </>
          )}
        </div>
        <dl className="facts">
          <dt>When</dt>
          <dd>{when(j)}</dd>
          {j.duration_hrs ? (
            <>
              <dt>{j.status === "completed" ? "Time on site" : "Allow"}</dt>
              <dd>{hrs(j.duration_hrs)}</dd>
            </>
          ) : null}
          {j.engineer && (
            <>
              <dt>Engineer</dt>
              <dd>{j.engineer}</dd>
            </>
          )}
          {s && (
            <>
              <dt>Site</dt>
              <dd>{[s.site_address, s.site_postcode].filter(Boolean).join(", ") || "Not set"}</dd>
            </>
          )}
          {s?.access_notes && (
            <>
              <dt>Access</dt>
              <dd>{s.access_notes}</dd>
            </>
          )}
          {j.notes && (
            <>
              <dt>Notes</dt>
              <dd>{j.notes}</dd>
            </>
          )}
        </dl>
      </section>
      {p.subs && j.status === "completed" && j.engineer_id && (sub || (owner && j.people?.sub)) && (
        <SubChargeCard
          subs={p.subs}
          jobId={j.id}
          personId={j.engineer_id}
          owner={owner}
          name={j.people?.name || j.engineer || "The subcontractor"}
        />
      )}
      {p.times && j.status !== "cancelled" && (
        <TimesCard
          times={p.times}
          orgId={p.business.id}
          jobId={j.id}
          userId={p.userId}
          me={me.value?.name || j.engineer || "Engineer"}
          owner={owner}
          label={`${j.type} · ${s?.clients?.name ?? s?.name ?? ""}`}
          open={j.status === "booked"}
        />
      )}
      {p.sms && j.status === "booked" && s?.clients?.phone && (
        <OnMyWayCard
          sms={p.sms}
          phone={s.clients.phone}
          contact={s.clients.contact_name || s.clients.name}
          engineer={me.value?.name || j.engineer || "your engineer"}
          business={p.business.name}
          jobId={j.id}
          systemId={j.system_id}
          clientId={s.client_id || null}
        />
      )}
      {p.forms && j.status !== "cancelled" && formData.value && (
        <FormsCard
          forms={p.forms}
          orgId={p.business.id}
          label={`${j.type} · ${s?.clients?.name ?? s?.name ?? ""}`}
          list={formsForJob(j.type, templates, savedForms, j.id)}
          required={toDo}
          me={me.value?.name || j.engineer || "Engineer"}
          saved={formData.reload}
        />
      )}
      {j.status !== "cancelled" && (
        <RamsCard
          assets={p.assets}
          jobId={j.id}
          systemId={j.system_id}
          me={me.value?.name || j.engineer || "Engineer"}
          userId={p.userId}
          orgId={p.business.id}
          label={`${j.type} · ${s?.clients?.name ?? s?.name ?? ""}`}
          done={j.status === "completed"}
        />
      )}
      {j.status === "completed" && reportCtx && !waiting && (
        <ReportCard
          assets={p.assets}
          reports={p.reports}
          ctx={reportCtx}
          sentTo={p.query.get("sent")}
          reviewAsked={p.query.has("review")}
        />
      )}
      {p.invoices && j.status !== "cancelled" && (
        <JobBillingCard invoices={p.invoices} jobs={p.jobs} job={j} />
      )}
      {j.status === "completed" && record.value && ctx.value && (
        <RecordView job={j} record={record.value} units={ctx.value.units} />
      )}
      {j.status !== "completed" && (
        <section className="card">
          <h2>Units</h2>
          {!ctx.value ? (
            <Loading />
          ) : ctx.value.units.length === 0 ? (
            <p className="note">No units on this install yet.</p>
          ) : (
            <ul className="rows">
              {ctx.value.units.map((u) => (
                <li key={u.id}>
                  <a className="item" href={`#/u/${u.sticker_code}`}>
                    <span className="assetno">#{u.asset_no}</span>
                    <span className="main">
                      <span className="t">{unitTitle(u)}</span>
                      <span className="m">
                        {u.sticker_code}
                        {u.location && ` · ${u.location}`}
                      </span>
                    </span>
                    <Icon name="chevron" size={18} />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {j.status !== "completed" && (
        <section className="card">
          <div className="row spread">
            <h2>Parts to take</h2>
            {j.materials_ordered && <span className="pill green">Ordered</span>}
          </div>
          <PartsTable parts={parts} />
          {!parts.length && ctx.value && (
            <p className="note">
              Nothing from the materials list for this job.{" "}
              {owner && <a href="#/materials">Set up materials</a>}
            </p>
          )}
        </section>
      )}
    </>
  );
}
