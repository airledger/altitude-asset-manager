// A unit's page, which is what scanning its QR sticker opens.
import { formatDate, systemInfo } from "@airledger/domain";
import { useState } from "react";
import { toDomain, type Assets } from "../../data/assets";
import { toSettings } from "../../data/orgSettings";
import { unitWarrantyEnd, type UnitRow } from "../../data/units";
import { labelSheetHtml, openPrintWindow } from "../../print";
import { Icon } from "../../icons";
import { Loading, PageHead } from "../../ui";
import { DocumentsCard } from "../Documents";
import { SiteRecords } from "../SiteRecords";
import { toJob, type JobsApi } from "../../data/jobs";
import { ErrorLine, useAction } from "../../useAction";
import { todayIso } from "../../dates";
import { useLoad } from "../../useLoad";
import { unitTitle } from "../../units";
import { brandFor } from "../../brand";
import { UnitForm } from "./UnitForm";
import { Fact } from "./parts";

/** The page a QR sticker opens: #/u/AC-XXXXX. */
export function UnitPage({
  assets,
  jobs,
  code,
  businessName,
  author,
  owner = false,
}: {
  assets: Assets;
  jobs: JobsApi;
  code: string;
  businessName: string;
  author: string;
  /** Owners can delete documents. */
  owner?: boolean;
}) {
  const unit = useLoad(() => assets.unitByCode(code), [assets, code]);
  const rules = useLoad(() => assets.ruleSettings(), [assets]);
  const systemId = unit.value?.system_id;
  const system = useLoad(
    () => (systemId ? assets.system(systemId) : Promise.resolve(null)),
    [assets, systemId],
  );
  // The label's next-service month counts service history, like the install page's labels (review B4).
  const history = useLoad(
    () => (systemId ? jobs.systemJobs(systemId) : Promise.resolve([])),
    [jobs, systemId],
  );
  const [editing, setEditing] = useState(false);
  const printing = useAction();

  if (unit.error) return <ErrorLine error={unit.error} />;
  if (unit.value === undefined) return <Loading />;
  const u = unit.value;
  if (!u) return <RegisterSticker assets={assets} code={code} />;
  const installEnd = system.value
    ? systemInfo(toDomain(system.value), [], toSettings(rules.value ?? null), todayIso()).warrantyEnd
    : null;
  return (
    <>
      <PageHead
        back={system.value && { href: `#/system/${system.value.id}`, label: system.value.name }}
        title={unitTitle(u)}
        sub={
          <>
            <span className="assetno">Asset #{u.asset_no}</span> <span className="uid">{u.sticker_code}</span>
            {u.location && ` · ${u.location}`}
          </>
        }
      >
        {!editing && (
          <>
            {system.value && (
              <button
                className="btn"
                disabled={printing.busy || !history.value || rules.value === undefined}
                onClick={() => {
                  const sys = system.value;
                  if (!sys || !history.value) return;
                  const done = history.value.map(toJob);
                  const win = openPrintWindow();
                  void printing.run(async () => {
                    const st = toSettings(rules.value ?? null);
                    const next = systemInfo(toDomain(sys), done, st, todayIso()).nextDue;
                    win.show(labelSheetHtml([u], sys, next, await brandFor(assets, businessName)));
                  });
                }}
              >
                <Icon name="print" size={18} />
                Print label
              </button>
            )}
            <button className="btn" onClick={() => setEditing(true)}>
              <Icon name="edit" size={18} />
              Edit
            </button>
          </>
        )}
      </PageHead>
      {editing ? (
        <div className="card">
          <UnitForm
            assets={assets}
            systemId={u.system_id}
            unit={u}
            done={() => {
              setEditing(false);
              unit.reload();
            }}
            cancel={() => setEditing(false)}
          />
        </div>
      ) : (
        <section className="card">
          <ErrorLine error={printing.error} />
          <dl className="facts">
            <Fact k="Asset number" v={`#${u.asset_no}`} />
            <Fact k="Asset label" v={u.sticker_code} />
            <Fact k="Location" v={u.location} />
            <Fact k="Serial" v={u.serial} />
            <Fact k="Capacity" v={u.capacity_kw ? `${u.capacity_kw} kW` : ""} />
            <Fact k="Filter" v={u.filter_type ?? ""} />
            <Fact k="Controller" v={u.controller ?? ""} />
            <Fact k="Condensate pump" v={u.role === "indoor" ? (u.condensate_pump ? "Yes" : "No") : ""} />
            <Fact k="Warranty to" v={warrantyText(u, installEnd)} />
            <Fact
              k="Registered"
              v={
                u.warranty_registered
                  ? `Yes${u.warranty_ref ? `, reference ${u.warranty_ref}` : ""}`
                  : "Not yet registered with the manufacturer"
              }
            />
            <Fact
              k="Install"
              v={
                system.value ? [system.value.name, system.value.site_postcode].filter(Boolean).join(", ") : ""
              }
            />
            <Fact k="Notes" v={u.notes} />
          </dl>
        </section>
      )}
      <DocumentsCard assets={assets} systemId={u.system_id} units={[u]} unitId={u.id} owner={owner} />
      <SiteRecords assets={assets} systemId={u.system_id} units={[u]} unitId={u.id} author={author} />
    </>
  );
}

/** A scanned sticker that isn't on a unit yet: pick the install it's fitted to. */
function RegisterSticker({ assets, code }: { assets: Assets; code: string }) {
  const systems = useLoad(() => assets.allSystems(), [assets]);
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = (systems.value ?? []).filter(
    (s) =>
      !needle ||
      [s.name, s.site_postcode, s.site_address, s.clients?.name ?? ""].some((v) =>
        v.toLowerCase().includes(needle),
      ),
  );
  return (
    <section className="card">
      <h2>
        New label <span className="uid">{code}</span>
      </h2>
      <p>
        This asset label isn't on a unit yet. Pick the install it's fitted to, then add the unit's details.
      </p>
      <ErrorLine error={systems.error} />
      <input
        type="search"
        className="search"
        aria-label="Search installs"
        placeholder="Search client, address or postcode"
        value={q}
        onChange={(e) => setQ(e.currentTarget.value)}
      />
      <ul className="rows">
        {shown.slice(0, 12).map((s) => (
          <li key={s.id}>
            <div className="item">
              <span className="main">
                <span className="t">{s.clients?.name ?? "No client"}</span>
                <span className="m">
                  {[s.name, s.site_address.split("\n")[0], s.site_postcode].filter(Boolean).join(" · ")}
                </span>
              </span>
            </div>
            <a className="btn pri" href={`#/system/${s.id}?sticker=${code}`}>
              Add here
            </a>
          </li>
        ))}
      </ul>
      {systems.value?.length === 0 && (
        <p className="note">No installs yet. Add a client and an install first.</p>
      )}
      <a className="btn" href="#/client/new">
        It's for a new client
      </a>
    </section>
  );
}

function warrantyText(u: UnitRow, installEnd: string | null) {
  const end = unitWarrantyEnd(u, installEnd);
  if (!end) return "";
  return `${formatDate(end)}${u.warranty_end ? "" : " (the install's)"}${end < todayIso() ? ", ended" : ""}`;
}
