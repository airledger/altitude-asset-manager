// Completing a job on site: checks, readings, leak check or commissioning, parts and photos.
import { addDays, isInstallType, JOB_TYPES, systemInfo, type MaterialLine } from "@airledger/domain";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { dropDraft, fillFields, loadDraft, readFields, saveDraft } from "../../drafts";
import { toDomain, type Assets } from "../../data/assets";
import { Area, Text } from "../../fields";
import { Icon } from "../../icons";
import { toJob, type JobListRow, type JobRecord, type JobsApi } from "../../data/jobs";
import { enqueue, enqueuePhotos, sendOrSave } from "../../outbox";
import { shrinkPhoto } from "../../photos";
import { Loading } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import { todayIso } from "../../dates";
import { useLoad } from "../../useLoad";
import { buildCompletion } from "./completion";
import { CommissioningSection, LeakCheckSection, UnitChecks } from "./CompleteSections";
import { PartsUsed } from "./PartsUsed";
import { type Ctx, partsFor } from "./useJobContext";

export function CompleteJob(p: {
  assets: Assets;
  jobs: JobsApi;
  job: JobListRow;
  ctx: Ctx;
  record: JobRecord;
  done: (how: "sent" | "saved") => void;
}) {
  const { job: j, ctx, record } = p;
  const wasDone = j.status === "completed";
  const [type, setType] = useState(j.type);
  // Finished before its booked day, the visit was today: a future date would go on the report, the invoice and
  // the F-gas log.
  const today = todayIso();
  const visited = !j.date || (!wasDone && j.date > today) ? today : j.date;
  const install = isInstallType(type);
  const info = systemInfo(toDomain(ctx.system), ctx.history.map(toJob), ctx.settings, todayIso());
  const leakDue =
    type === "Leak check" ||
    (info.fgas.required && !!info.nextLeakCheck && info.nextLeakCheck <= addDays(j.date || todayIso(), 31));
  const [parts, setParts] = useState<MaterialLine[]>(() => partsFor(j, ctx, record).map((m) => ({ ...m })));
  const [photos, setPhotos] = useState<Blob[]>([]);
  const { busy, error, run } = useAction();
  const engineer = useLoad(() => p.jobs.defaultEngineer(), [p.jobs]);

  // Kept on the phone as it's filled in, so a reload before Complete loses nothing (Codex review).
  const formRef = useRef<HTMLFormElement | null>(null);
  const draftKey = `complete:${j.id}`;
  const [restored, setRestored] = useState<string | null>(null);
  const ready = engineer.value !== undefined || !!engineer.error;
  const loaded = useRef(false);
  useEffect(() => {
    if (!ready || loaded.current) return;
    loaded.current = true;
    void loadDraft(draftKey, p.jobs.userId).then((d) => {
      if (!d || !formRef.current) return;
      if (typeof d.extra.type === "string") setType(d.extra.type);
      if (Array.isArray(d.extra.parts)) setParts(d.extra.parts as MaterialLine[]);
      setPhotos(d.photos);
      // After the job type's sections have drawn.
      setTimeout(() => formRef.current && fillFields(formRef.current, d.fields), 0);
      setRestored(d.savedAt);
    });
  }, [ready, draftKey, p.jobs.userId]);
  const timer = useRef<number | undefined>(undefined);
  const keep = (next: { type?: string; parts?: MaterialLine[]; photos?: Blob[] } = {}) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!formRef.current) return;
      void saveDraft(
        draftKey,
        {
          userId: p.jobs.userId,
          fields: readFields(formRef.current),
          extra: { type: next.type ?? type, parts: next.parts ?? parts },
        },
        next.photos ?? photos,
      );
    }, 400);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    void run(async () => {
      const kept = record.report?.photo_file_ids ?? [];
      const completion = buildCompletion(form, { type, units: ctx.units, parts, photos: kept });
      const label = [type, j.systems?.clients?.name].filter(Boolean).join(" · ");
      // Shrunk on the phone first (spec F15): full-size photos are 3–12 MB each on site signal (review B10).
      const shrunk: Blob[] = [];
      for (const file of photos) shrunk.push(await shrinkPhoto(file));
      window.clearTimeout(timer.current);
      const how = await sendOrSave(
        async () => {
          const uploaded: string[] = [];
          for (const file of shrunk) uploaded.push(await p.assets.uploadPhoto(file));
          await p.jobs.complete(j.id, { ...completion, photo_file_ids: [...kept, ...uploaded] });
        },
        async () => {
          // No signal: keep it on the phone and send it when the connection's back.
          const local = await enqueuePhotos(p.jobs.orgId, label, shrunk);
          await enqueue({
            kind: "complete",
            orgId: p.jobs.orgId,
            label,
            jobId: j.id,
            completion: { ...completion, photo_file_ids: [...kept, ...local] },
          });
        },
      );
      await dropDraft(draftKey);
      p.done(how);
    });
  }

  if (engineer.value === undefined && !engineer.error) return <Loading />;
  return (
    <form
      className="stack complete"
      onSubmit={submit}
      ref={formRef}
      onInput={() => keep()}
      onChange={() => keep()}
    >
      {restored && (
        <p className="banner ok" role="status">
          Carried on from what you'd already filled in on this phone.{" "}
          <button
            type="button"
            className="link"
            onClick={() => {
              void dropDraft(draftKey).then(() => window.location.reload());
            }}
          >
            Start again
          </button>
        </p>
      )}
      <section className="card">
        <h2>Visit</h2>
        <div className="grid2">
          <Text name="date" label="Date" type="date" value={visited} required />
          <Text name="engineer" label="Engineer" value={j.engineer || engineer.value} />
          <label>
            Job type
            <select
              name="type"
              value={type}
              onChange={(e) => {
                setType(e.currentTarget.value);
                keep({ type: e.currentTarget.value });
              }}
            >
              {JOB_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <Text name="duration_hrs" label="Time on site (hours)" type="number" value={j.duration_hrs} />
        </div>
      </section>

      <UnitChecks units={ctx.units} type={type} saved={record.checks} wasDone={wasDone} />

      {install ? (
        <CommissioningSection cm={record.commissioning} ctx={ctx} />
      ) : (
        <LeakCheckSection lc={record.leak} ctx={ctx} fgas={info.fgas} due={leakDue} />
      )}

      <PartsUsed
        jobs={p.jobs}
        materials={ctx.materials}
        parts={parts}
        setParts={(next) =>
          setParts((cur) => {
            const v = typeof next === "function" ? next(cur) : next;
            keep({ parts: v });
            return v;
          })
        }
      />

      <section className="card">
        <h2>Engineer's report</h2>
        <Area
          name="completion_notes"
          label="What was found and done"
          value={record.report?.text ?? j.completion_notes}
        />
        <label className="btn">
          <Icon name="plus" size={18} />
          {photos.length ? `${photos.length} photo${photos.length > 1 ? "s" : ""} added` : "Add photos"}
          <input
            type="file"
            accept="image/*"
            multiple
            hidden
            aria-label="Photos"
            onChange={(e) => {
              const next = [...photos, ...Array.from(e.currentTarget.files ?? [])];
              setPhotos(next);
              keep({ photos: next });
            }}
          />
        </label>
        {!!record.report?.photo_file_ids.length && (
          <p className="note">{record.report.photo_file_ids.length} photo(s) already on this job are kept.</p>
        )}
      </section>

      <div className="card sticky-actions">
        <ErrorLine error={error} />
        <div className="row">
          <button className="btn pri" type="submit" disabled={busy}>
            <Icon name="check" size={18} />
            {busy ? "Saving…" : wasDone ? "Save record" : "Complete job"}
          </button>
          <a className="btn" href={`#/job/${j.id}`}>
            Cancel
          </a>
        </div>
      </div>
    </form>
  );
}
