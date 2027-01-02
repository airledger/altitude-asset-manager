// A job's page (#/job/...): the job itself, or booking, completing, signing off or sending its report.
import { useEffect, useMemo, useRef } from "react";
import type { Business } from "../../api";
import type { Assets } from "../../data/assets";
import { type JobsApi } from "../../data/jobs";
import { useOutbox } from "../Outbox";
import { RamsCard } from "../Documents";
import { TimesCard } from "../Timesheets";
import { OnMyWayCard } from "../Texts";
import { FormsCard } from "../Forms";
import { SubChargeCard } from "../Subs";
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
import { statusPill } from "./format";
import { useJobContext, partsFor } from "./useJobContext";
import { RecordView } from "./RecordView";
import { BookJob } from "./BookJob";
import { CompleteJob } from "./CompleteJob";
import { GetThere, JobActions, JobBanners, JobFacts, PartsToTake, Slot, UnitsToVisit } from "./JobSections";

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
  // Once a completion saved on this phone has gone, show the job as the server now has it.
  const wasWaiting = useRef(false);
  const { reload: reloadJob } = job;
  const { reload: reloadRecord } = record;
  useEffect(() => {
    if (wasWaiting.current && !waiting) {
      reloadJob();
      reloadRecord();
    }
    wasWaiting.current = !!waiting;
  }, [waiting, reloadJob, reloadRecord]);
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
  const where = [j.systems?.clients?.name, j.systems?.name].filter(Boolean).join(" · ");
  const back = { href: `#/job/${j.id}`, label: j.type };
  const reloadAll = () => {
    job.reload();
    record.reload();
    ctx.reload();
  };
  const reload = () => {
    go(`#/job/${j.id}`);
    reloadAll();
  };
  if (waiting && (mode === "edit" || mode === "complete"))
    return (
      <>
        <PageHead back={back} title={j.type} sub={where} />
        <section className="card">
          <p className="banner">
            This job is already completed on this phone and waiting to send. It can be changed once it's sent,
            or after you discard it from the unsent changes at the top of the page.
          </p>
          <a className="btn pri" href={back.href}>
            Back to the job
          </a>
        </section>
      </>
    );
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
  const toDo = j.status !== "completed" ? formsToDo(j.type, templates, savedForms) : [];
  if (mode === "complete" && toDo.length)
    return (
      <>
        <PageHead back={back} title="Complete job" sub={where} />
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
        <PageHead back={back} title={j.status === "completed" ? "Edit record" : "Complete job"} sub={where} />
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
              reloadAll();
            } else reload();
          }}
        />
      </>
    );
  }

  const parts = ctx.value ? partsFor(j, ctx.value, record.value) : [];
  const s = j.systems;
  const myName = me.value?.name || j.engineer || "Engineer";
  const label = `${j.type} · ${s?.clients?.name ?? s?.name ?? ""}`;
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
      <JobBanners
        job={j}
        owner={owner}
        sub={sub}
        subs={p.subs}
        businessName={p.business.name}
        waiting={waiting}
        reload={reload}
      />
      {/* The job page, in the order the work happens: get there, stay safe, do the work, then the paperwork. On
          a wide screen the work sits on the left and the rest (time, texts, forms, money) on the right. */}
      <div className="jobgrid">
        <div className="col">
          <Slot order={0}>
            <section className="card">
              <JobActions
                jobs={p.jobs}
                job={j}
                parts={parts}
                owner={owner}
                sub={sub}
                waiting={!!waiting}
                act={act}
                reload={reload}
              />
              <GetThere job={j} />
              <JobFacts job={j} />
            </section>
          </Slot>
          <Slot order={1}>
            {j.status === "completed" && reportCtx && !waiting && (
              <ReportCard
                assets={p.assets}
                reports={p.reports}
                ctx={reportCtx}
                sentTo={p.query.get("sent")}
                reviewAsked={p.query.has("review")}
              />
            )}
          </Slot>
          <Slot order={2}>
            {j.status === "completed" && record.value && ctx.value && (
              <RecordView job={j} record={record.value} units={ctx.value.units} />
            )}
          </Slot>
          <Slot order={6}>{j.status !== "completed" && <UnitsToVisit units={ctx.value?.units} />}</Slot>
          <Slot order={7}>
            {j.status !== "completed" && (
              <PartsToTake parts={parts} ordered={j.materials_ordered} loaded={!!ctx.value} owner={owner} />
            )}
          </Slot>
        </div>
        <div className="col side">
          <Slot order={3}>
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
          </Slot>
          <Slot order={4}>
            {p.times && j.status !== "cancelled" && (
              <TimesCard
                times={p.times}
                orgId={p.business.id}
                jobId={j.id}
                userId={p.userId}
                me={myName}
                owner={owner}
                label={label}
                open={j.status === "booked"}
              />
            )}
          </Slot>
          <Slot order={5}>
            {j.status !== "cancelled" && (
              <RamsCard
                assets={p.assets}
                jobId={j.id}
                systemId={j.system_id}
                me={myName}
                userId={p.userId}
                orgId={p.business.id}
                label={label}
                done={j.status === "completed"}
              />
            )}
          </Slot>
          <Slot order={8}>
            {p.forms && j.status !== "cancelled" && formData.value && (
              <FormsCard
                forms={p.forms}
                orgId={p.business.id}
                label={label}
                list={formsForJob(j.type, templates, savedForms, j.id)}
                required={toDo}
                me={myName}
                saved={formData.reload}
              />
            )}
          </Slot>
          <Slot order={9}>
            {p.subs && j.status === "completed" && j.engineer_id && (sub || (owner && j.people?.sub)) && (
              <SubChargeCard
                subs={p.subs}
                jobId={j.id}
                personId={j.engineer_id}
                owner={owner}
                name={j.people?.name || j.engineer || "The subcontractor"}
              />
            )}
          </Slot>
          <Slot order={10}>
            {p.invoices && j.status !== "cancelled" && (
              <JobBillingCard invoices={p.invoices} jobs={p.jobs} job={j} />
            )}
          </Slot>
        </div>
      </div>
    </>
  );
}
