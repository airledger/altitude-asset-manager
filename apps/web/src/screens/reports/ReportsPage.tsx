// Every service report (#/reports).
import { formatDate } from "@airledger/domain";
import { useState } from "react";
import { Icon } from "../../icons";
import { reportFileName, viaLabel, type ReportsApi, refLabel, sendsNewestFirst } from "../../reports";
import { Empty, Loading, PageHead } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import { useLoad } from "../../useLoad";
import { download } from "../../files";

export function ReportsPage(p: { reports: ReportsApi }) {
  const data = useLoad(() => p.reports.allReports(), [p.reports]);
  const [q, setQ] = useState("");
  const { busy, error, run } = useAction();
  const needle = q.trim().toLowerCase();
  const rows = (data.value ?? []).filter(
    (r) =>
      !needle ||
      [
        r.ref,
        r.jobs?.systems?.clients?.name,
        r.jobs?.systems?.name,
        r.jobs?.systems?.site_postcode,
        r.jobs?.type,
      ]
        .join(" ")
        .toLowerCase()
        .includes(needle),
  );
  return (
    <>
      <PageHead
        back={{ href: "#/jobs", label: "Jobs" }}
        title="Reports"
        sub="Every service report issued, as the PDF the customer got."
      />
      <section className="card">
        <input
          type="search"
          className="search"
          aria-label="Search reports"
          placeholder="Search reference, client, install or postcode"
          value={q}
          onChange={(e) => setQ(e.currentTarget.value)}
        />
        <ErrorLine error={data.error || error} />
        {!data.value ? (
          <Loading />
        ) : !rows.length ? (
          <Empty icon="check" title={needle ? "No reports match" : "No reports yet"}>
            Reports show here once a completed job is signed off.
          </Empty>
        ) : (
          <ul className="rows">
            {rows.map((r) => {
              const sends = sendsNewestFirst(r);
              const last = sends[0];
              return (
                <li key={r.id}>
                  <div className="item">
                    <a className="main" href={`#/job/${r.job_id}`}>
                      <span className="t">
                        {r.jobs?.systems?.clients?.name ?? ""} · {r.jobs?.systems?.name ?? ""}
                      </span>
                      <span className="m">
                        {[
                          refLabel(r),
                          r.jobs?.type,
                          formatDate(r.jobs?.date ?? null),
                          last
                            ? `${viaLabel(last.via).toLowerCase()}${last.sent_to ? ` to ${last.sent_to}` : ""}`
                            : "not sent",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </a>
                    <button
                      className="btn sm"
                      aria-label={`Download ${refLabel(r)}`}
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          const { blob } = await p.reports.pdf(r);
                          download(blob, reportFileName(r, r.jobs?.systems?.clients?.name ?? ""));
                        })
                      }
                    >
                      <Icon name="download" size={18} />
                    </button>
                    <a
                      className="btn sm"
                      href={`#/job/${r.job_id}?do=send&report=${r.id}`}
                      aria-label={`Send ${r.ref}`}
                    >
                      <Icon name="send" size={18} />
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
