// The pieces of a job's page: notices at the top, what can be done with it, its details, and what to take.
import type { ReactNode } from "react";
import { londonTime, type MaterialLine } from "@airledger/domain";
import { toPart, type JobListRow, type JobsApi } from "../../data/jobs";
import type { UnitRow } from "../../data/units";
import { Icon } from "../../icons";
import { go } from "../../nav";
import type { OutboxItem } from "../../outbox";
import type { SubsApi } from "../../subs";
import { Loading } from "../../ui";
import type { useAction } from "../../useAction";
import { unitTitle } from "../../units";
import { SubReplyCard, subReplyText } from "../Subs";
import { hrs, when } from "./format";
import { PartsTable } from "./RecordView";

/** What the customer or subcontractor said about the visit, and a completion still waiting to send. */
export function JobBanners(p: {
  job: JobListRow;
  owner: boolean;
  sub: boolean;
  subs: SubsApi | undefined;
  businessName: string;
  waiting: OutboxItem | undefined;
  reload: () => void;
}) {
  const { job: j, owner, sub, waiting, reload } = p;
  return (
    <>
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
          business={p.businessName}
          saved={reload}
        />
      )}
      {waiting && (
        <p className="banner">
          {waiting.error
            ? `Completed on this phone but not saved: ${waiting.error} Open the unsent changes at the top of the page to try again or discard it.`
            : `Completed on this phone at ${londonTime(new Date(waiting.createdAt).toISOString())}. It sends by itself when there's signal.`}
        </p>
      )}
    </>
  );
}

export function JobActions(p: {
  jobs: JobsApi;
  job: JobListRow;
  parts: MaterialLine[];
  owner: boolean;
  sub: boolean;
  /** Completed on this phone but not sent yet: changing the job now would be overwritten, or overwrite it. */
  waiting: boolean;
  act: ReturnType<typeof useAction>;
  reload: () => void;
}) {
  const { job: j, parts, owner, sub, act, reload } = p;
  if (p.waiting) return null;
  const run = (f: () => Promise<void>) => void act.run(async () => (await f(), reload()));
  return (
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
              onClick={() => confirm("Cancel this job?") && run(() => p.jobs.setStatus(j.id, "cancelled"))}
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
  );
}

/** A card's place on a phone, where the job page is one column in the order the work happens. */
export function Slot({ order, children }: { order: number; children: ReactNode }) {
  return (
    <div className="jobslot" style={{ order }}>
      {children}
    </div>
  );
}

/** Directions to a site, by address and postcode (opens the phone's maps app). */
export const directionsUrl = (address: string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;

/** The first things an engineer needs on the way to a job: ring the customer and get directions. */
export function GetThere({ job: j }: { job: JobListRow }) {
  const s = j.systems;
  if (j.status !== "booked" || !s) return null;
  const address = [s.site_address, s.site_postcode].filter(Boolean).join(", ");
  const phone = s.clients?.phone?.replace(/[^\d+]/g, "");
  const who = s.clients?.contact_name || s.clients?.name || "the customer";
  if (!address && !phone) return null;
  return (
    <div className="getthere">
      {phone && (
        <a className="btn" href={`tel:${phone}`}>
          <Icon name="phone" size={18} />
          Call {who.split(" ")[0]}
        </a>
      )}
      {address && (
        <a className="btn" href={directionsUrl(address)} target="_blank" rel="noreferrer">
          <Icon name="pin" size={18} />
          Directions
        </a>
      )}
    </div>
  );
}

export function JobFacts({ job: j }: { job: JobListRow }) {
  const s = j.systems;
  return (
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
  );
}

export function UnitsToVisit({ units }: { units: UnitRow[] | undefined }) {
  return (
    <section className="card">
      <h2>Units</h2>
      {!units ? (
        <Loading />
      ) : units.length === 0 ? (
        <p className="note">No units on this install yet.</p>
      ) : (
        <ul className="rows">
          {units.map((u) => (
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
  );
}

/** `loaded` is false until the install's details arrive, so an empty list isn't announced too early. */
export function PartsToTake(p: { parts: MaterialLine[]; ordered: boolean; loaded: boolean; owner: boolean }) {
  const { parts, owner } = p;
  return (
    <section className="card">
      <div className="row spread">
        <h2>Parts to take</h2>
        {p.ordered && <span className="pill green">Ordered</span>}
      </div>
      <PartsTable parts={parts} />
      {!parts.length && p.loaded && (
        <p className="note">
          Nothing from the materials list for this job. {owner && <a href="#/materials">Set up materials</a>}
        </p>
      )}
    </section>
  );
}
