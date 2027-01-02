// An install's page: its units, jobs, documents and records.
import { dueStatus, fgasKnown, formatDate, systemInfo } from "@airledger/domain";
import { useState } from "react";
import { toDomain, type Assets } from "../../data/assets";
import { toSettings } from "../../data/orgSettings";
import { labelSheetHtml, openPrintWindow } from "../../print";
import { Icon } from "../../icons";
import { Empty, Loading, PageHead } from "../../ui";
import { DocumentsCard } from "../Documents";
import { SiteRecords } from "../SiteRecords";
import { SystemJobs } from "../jobs/SystemJobs";
import { toJob, type JobsApi } from "../../data/jobs";
import { ErrorLine, useAction } from "../../useAction";
import { go } from "../../nav";
import { todayIso } from "../../dates";
import { plural } from "../../text";
import { useLoad } from "../../useLoad";
import { unitTitle } from "../../units";
import { brandFor } from "../../brand";
import { SystemForm } from "./SystemForm";
import { UnitForm } from "./UnitForm";
import { Fact, NotFound } from "./parts";

export function SystemPage({
  assets,
  jobs,
  id,
  clientId,
  sticker,
  businessName,
  author,
  owner = false,
}: {
  assets: Assets;
  jobs: JobsApi;
  /** Owners can delete documents. */
  owner?: boolean;
  id: string;
  clientId: string | null;
  /** A scanned sticker to add to this install (#/system/<id>?sticker=AC-XXXXX). */
  sticker: string | null;
  businessName: string;
  /** Pre-filled "By" on new site records. */
  author: string;
}) {
  const isNew = id === "new";
  const system = useLoad(() => (isNew ? Promise.resolve(null) : assets.system(id)), [assets, id]);
  const units = useLoad(() => (isNew ? Promise.resolve([]) : assets.units(id)), [assets, id]);
  const settings = useLoad(() => assets.ruleSettings(), [assets]);
  const history = useLoad(() => (isNew ? Promise.resolve([]) : jobs.systemJobs(id)), [jobs, id]);
  const ownerId = system.value?.client_id ?? clientId;
  const client = useLoad(() => (ownerId ? assets.client(ownerId) : Promise.resolve(null)), [assets, ownerId]);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const replacing = useAction();
  const printing = useAction();

  if (!isNew && system.value === undefined) return <Loading />;
  if (!isNew && !system.value) return <NotFound what="install" />;
  if (isNew && !clientId) return <NotFound what="client" />;
  // A new install needs its client before Save can work.
  if (isNew && client.value === undefined && !client.error) return <Loading />;
  const s = system.value ?? null;
  const back = client.value && { href: `#/client/${client.value.id}`, label: client.value.name };

  if (isNew || editing)
    return (
      <>
        <PageHead back={back} title={s ? s.name : "New install"} />
        <SystemForm
          assets={assets}
          system={s}
          client={client.value ?? null}
          done={(savedId) => {
            setEditing(false);
            if (isNew) go(`#/system/${savedId}`);
            else system.reload();
          }}
          cancel={() => (isNew ? go(`#/client/${clientId}`) : setEditing(false))}
        />
      </>
    );
  if (!s) return null;

  const sys = toDomain(s);
  const st = toSettings(settings.value ?? null);
  const info = systemInfo(sys, (history.value ?? []).map(toJob), st, todayIso());
  const status = dueStatus(sys, info, st, todayIso());
  const f = info.fgas;
  return (
    <>
      <PageHead
        back={back}
        title={s.name}
        sub={[s.site_address.split("\n")[0], s.site_postcode].filter(Boolean).join(", ") || " "}
      >
        <span className={`pill ${status.tone}`}>{status.label}</span>
        <button className="btn" onClick={() => setEditing(true)}>
          <Icon name="edit" size={18} />
          Edit
        </button>
      </PageHead>
      {sticker && !adding && (
        <section className="card banner-card">
          <h2>
            New label <span className="uid">{sticker}</span>
          </h2>
          <p>
            Replacing a damaged or missing label? Choose the unit below and its history stays with it.
            Otherwise add it as a new unit.
          </p>
          <ErrorLine error={replacing.error} />
          <ul className="rows">
            {(units.value ?? []).map((u) => (
              <li key={u.id}>
                <div className="item">
                  <span className="main">
                    <span className="t">{unitTitle(u)}</span>
                    <span className="m">
                      Old label {u.sticker_code}
                      {u.location && ` · ${u.location}`}
                    </span>
                  </span>
                </div>
                <button
                  className="btn"
                  disabled={replacing.busy}
                  onClick={() =>
                    void replacing.run(async () => {
                      await assets.replaceSticker(u.id, sticker);
                      go(`#/u/${sticker}`);
                    })
                  }
                >
                  Put label on this unit
                </button>
              </li>
            ))}
          </ul>
          <button className="btn pri" onClick={() => setAdding(true)}>
            Add as a new unit
          </button>
        </section>
      )}
      {/* A wide screen shows the install and its units beside its papers, jobs and site notes. */}
      <div className="twocol">
        <div className="col">
          <section className="card">
            {s.refrigerant && f.kg > 0 && (
              <div className="fgas">
                <div>
                  <span className="fgas-n">{s.refrigerant}</span>
                  <span className="fgas-l">Refrigerant</span>
                </div>
                <div>
                  <span className="fgas-n">{f.kg} kg</span>
                  <span className="fgas-l">Charge</span>
                </div>
                <div>
                  <span className="fgas-n">{f.tonnesCo2e.toFixed(2)} t</span>
                  <span className="fgas-l">CO₂e</span>
                </div>
              </div>
            )}
            <dl className="facts">
              <Fact k="Site" v={[s.site_address, s.site_postcode].filter(Boolean).join(", ")} />
              <Fact k="Installed" v={s.install_date ? formatDate(s.install_date) : "Not set"} />
              <Fact k="Service every" v={plural(info.intervalMonths, "month")} />
              <Fact k="Last service" v={info.lastService ? formatDate(info.lastService) : ""} />
              <Fact k="Next service" v={info.nextDue ? formatDate(info.nextDue) : "Needs an install date"} />
              <Fact k="Warranty to" v={info.warrantyEnd ? formatDate(info.warrantyEnd) : ""} />
              <Fact
                k="Refrigerant"
                v={s.refrigerant ? `${s.refrigerant}, ${f.kg} kg (${f.tonnesCo2e.toFixed(2)} t CO₂e)` : ""}
              />
              <Fact
                k="F-gas leak checks"
                v={
                  !fgasKnown(f)
                    ? "Can't tell yet: add the refrigerant and its charge"
                    : f.required
                      ? `Every ${plural(f.months, "month")}, next ${info.nextLeakCheck ? formatDate(info.nextLeakCheck) : "needs an install date"}`
                      : "Not required"
                }
              />
              <Fact k="Access" v={s.access_notes} />
              <Fact k="Notes" v={s.notes} />
            </dl>
          </section>
          <section className="card">
            <div className="row spread">
              <h2>Units</h2>
              <div className="row">
                {!!units.value?.length && (
                  <button
                    className="btn"
                    disabled={printing.busy}
                    onClick={() => {
                      const win = openPrintWindow();
                      void printing.run(async () => {
                        win.show(
                          labelSheetHtml(
                            units.value ?? [],
                            s,
                            info.nextDue,
                            await brandFor(assets, businessName),
                          ),
                        );
                      });
                    }}
                  >
                    <Icon name="print" size={18} />
                    Print unit labels
                  </button>
                )}
                {!adding && (
                  <button className="btn pri" onClick={() => setAdding(true)}>
                    <Icon name="plus" size={18} />
                    Add unit
                  </button>
                )}
              </div>
            </div>
            <ErrorLine error={printing.error} />
            {adding && (
              <UnitForm
                assets={assets}
                systemId={s.id}
                system={s}
                sticker={sticker}
                unit={null}
                done={() => {
                  setAdding(false);
                  units.reload();
                }}
                cancel={() => setAdding(false)}
              />
            )}
            {units.value?.length === 0 && !adding && (
              <Empty icon="sticker" title="No units yet">
                Scan the asset label on the unit, or add it here and print one.
              </Empty>
            )}
            <ul className="rows">
              {(units.value ?? []).map((u) => (
                <li key={u.id}>
                  <a href={`#/u/${u.sticker_code}`} className="item">
                    <span className="assetno">#{u.asset_no}</span>
                    <span className="main">
                      <span className="t">{unitTitle(u)}</span>
                      <span className="m">
                        {u.sticker_code} · {u.location || (u.role === "indoor" ? "Indoor" : "Outdoor")}
                      </span>
                    </span>
                    <Icon name="chevron" size={18} />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="col">
          <DocumentsCard assets={assets} systemId={s.id} units={units.value ?? []} owner={owner} />
          <SystemJobs jobs={jobs} systemId={s.id} />
          <SiteRecords assets={assets} systemId={s.id} units={units.value ?? []} author={author} />
        </div>
      </div>
    </>
  );
}
