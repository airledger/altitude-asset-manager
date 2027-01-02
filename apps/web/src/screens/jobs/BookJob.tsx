// Booking a job, or changing a booking.
import { addDays, JOB_TYPES } from "@airledger/domain";
import { useState, type FormEvent } from "react";
import type { Assets, SystemRow } from "../../data/assets";
import { Area, Pick, readForm, Text } from "../../fields";
import type { JobListRow, JobsApi } from "../../data/jobs";
import type { PersonRow } from "../../data/team";
import { Loading } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import { go } from "../../nav";
import { todayIso } from "../../dates";
import { useLoad } from "../../useLoad";
import { PlanNotice, useFeature } from "../plans/Features";
import type { Ctx } from "./useJobContext";

/** Who a new job goes to: the business's default engineer if they're in the team, otherwise you. */
export function defaultPerson(people: PersonRow[], defaultName: string, userId: string) {
  const name = defaultName.trim().toLowerCase();
  return (
    (name && people.find((x) => x.active && x.name.trim().toLowerCase() === name)) ||
    people.find((x) => x.active && x.user_id === userId) ||
    null
  );
}

/** The engineer choice that keeps a job's name-only engineer as it is. */
const KEEP_NAME = "keep-name";

export function BookJob(p: {
  assets: Assets;
  jobs: JobsApi;
  query: URLSearchParams;
  job: JobListRow | null;
  ctx: Ctx | null;
  userId: string;
}) {
  const j = p.job;
  const systems = useLoad(() => p.assets.allSystems(), [p.assets]);
  const engineer = useLoad(() => p.jobs.defaultEngineer(), [p.jobs]);
  const people = useLoad(() => p.jobs.people(), [p.jobs]);
  const [systemId, setSystemId] = useState(j?.system_id ?? p.query.get("system") ?? "");
  // Kept outside the form, so a choice survives the form resetting its defaults when the install loads.
  const [picked, setPicked] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  // Smart defaults: an install for a new system, otherwise an annual service a week ahead.
  const ctx = p.ctx && p.ctx.system.id === systemId ? p.ctx : null;
  const isNewSystem = !!ctx && !ctx.system.install_date && ctx.units.length === 0;
  const indoor = ctx?.units.filter((u) => u.role === "indoor").length ?? 0;
  const type = j?.type ?? p.query.get("type") ?? (isNewSystem ? "Installation" : "Annual service");
  const date = j?.date ?? p.query.get("date") ?? (isNewSystem ? todayIso() : addDays(todayIso(), 7));
  const subsOnPlan = useFeature("subcontractors");
  // Without subcontractors on the plan, only the one this job is already with can be chosen.
  const team = (people.value ?? []).filter((x) => subsOnPlan || !x.sub || x.id === j?.engineer_id);
  // Older and imported jobs may name their engineer without linking a team member; that name is kept as its
  // own choice, so editing only the date doesn't erase who the job was booked to (review B11).
  const namedOnly = j && !j.engineer_id && j.engineer ? j.engineer : null;
  const engineerId =
    picked ??
    (j
      ? (j.engineer_id ?? (namedOnly ? KEEP_NAME : ""))
      : (p.query.get("engineer") ?? defaultPerson(team, engineer.value ?? "", p.userId)?.id ?? ""));
  // A job booked to someone who has since left still shows them.
  const choices = team.filter((x) => x.active || x.id === engineerId);
  const hours = Number(p.query.get("hours")) || null;
  const duration = j?.duration_hrs ?? hours ?? (ctx ? 0.5 + 0.5 * Math.max(1, indoor) : null);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    void run(async () => {
      const id = await p.jobs.saveJob({
        id: j?.id,
        system_id: systemId,
        type: f.text("type"),
        status: j?.status ?? "booked",
        date: f.orNull("date"),
        time: f.orNull("time"),
        duration_hrs: f.num("duration_hrs"),
        engineer_id: f.text("engineer_id") === KEEP_NAME ? null : f.orNull("engineer_id"),
        engineer:
          f.text("engineer_id") === KEEP_NAME
            ? (namedOnly ?? "")
            : (team.find((x) => x.id === f.text("engineer_id"))?.name ?? ""),
        notes: f.text("notes"),
      });
      const request = p.query.get("request");
      if (!j && request) await p.jobs.linkRequest(request, id);
      go(`#/job/${id}`);
    });
  }
  // The installs list too: until it's there the install picker is empty, and its "required" quietly blocks saving.
  if (
    (engineer.value === undefined && !engineer.error) ||
    (people.value === undefined && !people.error) ||
    (systems.value === undefined && !systems.error)
  )
    return <Loading />;
  return (
    <form className="card form narrowform" onSubmit={submit} key={`${systemId}-${ctx ? "ctx" : "none"}`}>
      <ErrorLine error={error || systems.error || people.error} />
      <label>
        Install
        <select
          name="system_id"
          required
          value={systemId}
          onChange={(e) => {
            setSystemId(e.currentTarget.value);
            go(`#/job/new?system=${e.currentTarget.value}`);
          }}
          disabled={!!j}
        >
          <option value="">Choose an install</option>
          {(systems.value ?? []).map((s: SystemRow & { clients: { name: string } | null }) => (
            <option key={s.id} value={s.id}>
              {[s.clients?.name, s.name, s.site_postcode].filter(Boolean).join(" · ")}
            </option>
          ))}
        </select>
      </label>
      <div className="grid2">
        <Pick name="type" label="Job type" value={type} options={JOB_TYPES} />
        <label>
          Engineer
          <select name="engineer_id" value={engineerId} onChange={(e) => setPicked(e.currentTarget.value)}>
            <option value="">Not assigned yet</option>
            {namedOnly && <option value={KEEP_NAME}>{namedOnly} (not linked to the team list)</option>}
            {choices.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name || x.email}
                {x.sub ? ` (subcontractor${x.company ? `, ${x.company}` : ""})` : ""}
                {x.active ? "" : " (left)"}
              </option>
            ))}
          </select>
        </label>
        <Text name="date" label="Date" type="date" value={date} required />
        <Text
          name="time"
          label="Time (optional)"
          type="time"
          value={j?.time?.slice(0, 5) ?? p.query.get("time") ?? undefined}
        />
        <Text name="duration_hrs" label="Allow (hours)" type="number" value={duration} />
      </div>
      {(people.value ?? []).some((x) => x.sub && x.active) && <PlanNotice feature="subcontractors" />}
      <Area name="notes" label="Notes for the engineer" value={j?.notes ?? p.query.get("notes") ?? ""} />
      <div className="row">
        <button className="btn pri" type="submit" disabled={busy || !systemId}>
          {busy ? "Saving…" : j ? "Save" : "Book job"}
        </button>
        <button
          className="btn"
          type="button"
          onClick={() => go(j ? `#/job/${j.id}` : systemId ? `#/system/${systemId}` : "#/jobs")}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
