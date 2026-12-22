// Small pieces every job screen shows: when a job is, how long, and its status.
import { formatDate } from "@airledger/domain";
import { Pick } from "../../fields";
import type { JobRow } from "../../data/jobs";
import { todayIso } from "../../dates";

export const when = (j: Pick<JobRow, "date" | "time">) =>
  j.date ? `${formatDate(j.date)}${j.time ? ` at ${j.time.slice(0, 5)}` : ""}` : "No date";

export const hrs = (n: number | null) => (n ? `${n} h` : "");

export const statusPill = (j: JobRow) =>
  j.status === "completed" ? (
    <span className="pill green">Completed</span>
  ) : j.status === "cancelled" ? (
    <span className="pill">Cancelled</span>
  ) : j.date && j.date < todayIso() ? (
    <span className="pill amber">Overdue</span>
  ) : (
    <span className="pill">Booked</span>
  );
