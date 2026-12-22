// An install's jobs, on its page.
import { Icon } from "../../icons";
import type { JobsApi } from "../../data/jobs";
import { Empty, Loading } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import { go } from "../../nav";
import { todayIso } from "../../dates";
import { useLoad } from "../../useLoad";
import { JobRows } from "./JobList";

/** An install's jobs, with Book a job and Start service. */
export function SystemJobs({ jobs, systemId }: { jobs: JobsApi; systemId: string }) {
  const list = useLoad(() => jobs.systemJobs(systemId), [jobs, systemId]);
  const act = useAction();
  const all = list.value ?? [];
  const booked = all.filter((j) => j.status === "booked").reverse();
  const done = all.filter((j) => j.status === "completed");
  function startService() {
    // The nearest booked job within a week, or a new service for today.
    const today = todayIso();
    const near = booked
      .filter((j) => j.date && Math.abs(Date.parse(j.date) - Date.parse(today)) <= 7 * 864e5)
      .sort(
        (a, b) =>
          Math.abs(Date.parse(a.date ?? "") - Date.parse(today)) -
          Math.abs(Date.parse(b.date ?? "") - Date.parse(today)),
      )[0];
    void act.run(async () => {
      const me = near ? null : await jobs.me();
      const id =
        near?.id ??
        (await jobs.saveJob({
          system_id: systemId,
          type: "Annual service",
          status: "booked",
          date: today,
          time: null,
          duration_hrs: null,
          engineer_id: me?.id ?? null,
          engineer: me?.name ?? (await jobs.defaultEngineer()),
          notes: "",
        }));
      go(`#/job/${id}?do=complete`);
    });
  }
  return (
    <section className="card">
      <div className="row spread">
        <h2>Jobs</h2>
        <div className="row">
          <a className="btn" href={`#/job/new?system=${systemId}`}>
            <Icon name="plus" size={18} />
            Book a job
          </a>
          <button className="btn pri" onClick={startService} disabled={act.busy}>
            <Icon name="check" size={18} />
            Start service
          </button>
        </div>
      </div>
      <ErrorLine error={act.error || list.error} />
      {!list.value ? (
        <Loading />
      ) : (
        <JobRows
          jobs={[...booked, ...done]}
          empty={
            <Empty icon="calendar" title="No jobs yet">
              Book the next visit, or start a service now.
            </Empty>
          }
        />
      )}
    </section>
  );
}
