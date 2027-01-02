// The jobs list (#/jobs), and the rows other screens show jobs with.
import { addDays, formatDate } from "@airledger/domain";
import { useState, type ReactNode } from "react";
import { Icon } from "../../icons";
import type { JobListRow, JobsApi } from "../../data/jobs";
import { Empty, Loading, PageHead } from "../../ui";
import { ErrorLine } from "../../useAction";
import { go } from "../../nav";
import { todayIso } from "../../dates";
import { useLoad } from "../../useLoad";
import { statusPill } from "./format";

const FILTERS = { booked: "Booked", completed: "Completed", cancelled: "Cancelled", all: "All" } as const;

type Filter = keyof typeof FILTERS;

/** Job rows. With `table`, a wide screen shows the details in columns (the Jobs page); a phone shows one line. */
export function JobRows({ jobs, empty, table }: { jobs: JobListRow[]; empty: ReactNode; table?: boolean }) {
  if (!jobs.length) return <>{empty}</>;
  return (
    <ul className={table ? "rows widetable" : "rows"}>
      {table && (
        <li className="thead" aria-hidden="true">
          <span className="datebox-gap" />
          <span className="main">Job</span>
          <span className="cell wide w-time">Time</span>
          <span className="cell wide w-site">Install</span>
          <span className="cell wide w-pc">Postcode</span>
          <span className="cell wide w-name">Engineer</span>
          <span className="w-status" />
        </li>
      )}
      {jobs.map((j) => (
        <li key={j.id}>
          <a className="item" href={`#/job/${j.id}`}>
            <span className="datebox" aria-hidden="true">
              {j.date ? (
                <>
                  {/* From the date's own text, not new Date(), which reads it as UTC midnight (review B20). */}
                  <b>{Number(j.date.slice(8, 10))}</b>
                  {formatDate(j.date).split(" ")[1]}
                </>
              ) : (
                "–"
              )}
            </span>
            <span className="main">
              <span className="t">
                {j.type} · {j.systems?.clients?.name ?? "No client"}
              </span>
              <span className="m narrow">
                {[j.time?.slice(0, 5), j.systems?.name, j.systems?.site_postcode, j.engineer]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            {table && (
              <>
                <span className="cell wide w-time">{j.time?.slice(0, 5) || "–"}</span>
                <span className="cell wide w-site">{j.systems?.name}</span>
                <span className="cell wide w-pc">{j.systems?.site_postcode}</span>
                <span className="cell wide w-name">{j.engineer || "Not assigned"}</span>
              </>
            )}
            {table ? <span className="w-status">{statusPill(j)}</span> : statusPill(j)}
            <Icon name="chevron" size={18} />
          </a>
        </li>
      ))}
    </ul>
  );
}

export function JobsPage({
  jobs,
  show,
  owner = false,
  sub = false,
}: {
  jobs: JobsApi;
  show: string | null;
  /** Owners get the timesheets. */
  owner?: boolean;
  /** A subcontractor: just the jobs sent to them. */
  sub?: boolean;
}) {
  const list = useLoad(() => jobs.jobs(), [jobs]);
  const filter: Filter = show && show in FILTERS ? (show as Filter) : "booked";
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const all = list.value ?? [];
  const shown = all
    .filter((j) => filter === "all" || j.status === filter)
    .filter(
      (j) =>
        !needle ||
        [j.type, j.engineer, j.systems?.name, j.systems?.site_postcode, j.systems?.clients?.name]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(needle)),
    );
  // Booked jobs soonest first; history newest first.
  if (filter !== "booked") shown.reverse();
  const today = todayIso();
  const weekEnd = addDays(today, 7);
  const booked = all.filter((j) => j.status === "booked");
  return (
    <>
      <PageHead
        title={sub ? "Your jobs" : "Jobs"}
        sub={
          sub
            ? "The jobs sent to you. Accept each one, complete it, then send your charge."
            : "Book, complete and look back over every visit."
        }
      >
        <a className="btn" href="#/schedule">
          <Icon name="calendar" size={18} />
          Schedule
        </a>
        {!sub && (
          <>
            <a className="btn" href="#/orders">
              Parts to order
            </a>
            <a className="btn" href="#/refrigerant">
              Refrigerant
            </a>
            {owner && (
              <a className="btn" href="#/timesheets">
                Timesheets
              </a>
            )}
            <a className="btn" href="#/reports">
              <Icon name="report" size={18} />
              Reports
            </a>
            <a className="btn pri" href="#/job/new">
              <Icon name="plus" size={18} />
              Book a job
            </a>
          </>
        )}
      </PageHead>
      <div className="kpis three">
        <div className="kpi">
          <span className="kpi-n">{list.value ? booked.filter((j) => j.date === today).length : "–"}</span>
          <span className="kpi-l">Today</span>
        </div>
        <div className="kpi">
          <span className="kpi-n">
            {list.value ? booked.filter((j) => j.date && j.date >= today && j.date <= weekEnd).length : "–"}
          </span>
          <span className="kpi-l">Next 7 days</span>
        </div>
        <div className="kpi amber">
          <span className="kpi-n">
            {list.value ? booked.filter((j) => j.date && j.date < today).length : "–"}
          </span>
          <span className="kpi-l">Overdue</span>
        </div>
      </div>
      <section className="card">
        <div className="chips" role="group" aria-label="Show">
          {(Object.keys(FILTERS) as Filter[]).map((f) => (
            <button
              key={f}
              className="chip"
              aria-pressed={f === filter}
              onClick={() => go(f === "booked" ? "#/jobs" : `#/jobs?show=${f}`)}
            >
              {FILTERS[f]}
            </button>
          ))}
        </div>
        <ErrorLine error={list.error} />
        {all.length > 8 && (
          <input
            type="search"
            className="search"
            aria-label="Search jobs"
            placeholder="Search client, install, postcode or engineer"
            value={q}
            onChange={(e) => setQ(e.currentTarget.value)}
          />
        )}
        {!list.value ? (
          <Loading />
        ) : (
          <JobRows
            table
            jobs={shown}
            empty={
              <Empty icon="calendar" title={filter === "booked" ? "Nothing booked" : "No jobs here"}>
                {filter === "booked" ? "Book a job, or start a service from an install." : null}
              </Empty>
            }
          />
        )}
      </section>
    </>
  );
}
