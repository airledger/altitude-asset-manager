// The materials catalogue that parts lists come from (#/materials).
import { APPLIES_TO, NEEDED_WHEN } from "@airledger/domain";
import { useState, type FormEvent } from "react";
import type { Business } from "../api";
import { Check, readForm, Text } from "../fields";
import { Icon } from "../icons";
import type { JobsApi } from "../data/jobs";
import type { MaterialRow } from "../data/materials";
import { Empty, Loading, PageHead } from "../ui";
import { ErrorLine, useAction } from "../useAction";
import type { CataloguePart } from "../catalogue";
import { useLoad } from "../useLoad";

export function MaterialsPage({ jobs, business }: { jobs: JobsApi; business: Business }) {
  const list = useLoad(() => jobs.materials(), [jobs]);
  const owner = business.role === "owner";
  const [editing, setEditing] = useState<MaterialRow | "new" | null>(null);
  const act = useAction();
  return (
    <>
      <PageHead
        back={{ href: "#/business", label: "Business" }}
        title="Materials"
        sub="The service kit each job's parts list is worked out from."
      >
        {owner && !editing && (
          <button className="btn pri" onClick={() => setEditing("new")}>
            <Icon name="plus" size={18} />
            Add material
          </button>
        )}
      </PageHead>
      {editing && (
        <MaterialForm
          jobs={jobs}
          material={editing === "new" ? null : editing}
          done={() => {
            setEditing(null);
            list.reload();
          }}
        />
      )}
      <section className="card">
        <ErrorLine error={list.error || act.error} />
        {!list.value ? (
          <Loading />
        ) : list.value.length === 0 ? (
          <Empty icon="note" title="No materials yet">
            {owner
              ? "Add the parts you take on services, like filters, coil cleaner and drain tablets. Each job's parts list is then worked out for you."
              : "Ask an owner to add the service kit."}
          </Empty>
        ) : (
          <ul className="rows">
            {list.value.map((m) => (
              <li key={m.id}>
                <div className="item">
                  <span className="main">
                    <span className="t">
                      {m.name} {!m.active && <span className="pill">Not in use</span>}
                    </span>
                    <span className="m">
                      {[
                        `${m.qty_per} ${APPLIES_TO[m.applies_to as keyof typeof APPLIES_TO]?.toLowerCase() ?? m.applies_to}`,
                        NEEDED_WHEN[m.needed_when as keyof typeof NEEDED_WHEN],
                        m.supplier,
                        m.sku,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </div>
                {owner && (
                  <button className="btn" onClick={() => setEditing(m)}>
                    Edit
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function MaterialForm({
  jobs,
  material,
  done,
}: {
  jobs: JobsApi;
  material: MaterialRow | null;
  done: () => void;
}) {
  const m = material;
  const { busy, error, run } = useAction();
  const common = useLoad(() => (m ? Promise.resolve([]) : jobs.partCatalogue()), [jobs, m]);
  const [preset, setPreset] = useState<CataloguePart | null>(null);
  const d = m ?? preset;
  const appliesKeys = Object.keys(APPLIES_TO) as (keyof typeof APPLIES_TO)[];
  const whenKeys = Object.keys(NEEDED_WHEN) as (keyof typeof NEEDED_WHEN)[];
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    void run(async () => {
      await jobs.saveMaterial({
        id: m?.id,
        name: f.text("name"),
        supplier: f.text("supplier"),
        sku: f.text("sku"),
        applies_to: f.text("applies_to"),
        qty_per: f.num("qty_per") || 1,
        needed_when: f.text("needed_when"),
        active: f.bool("active"),
      });
      done();
    });
  }
  return (
    <form className="card form narrowform" onSubmit={submit}>
      <h2>{m ? `Edit ${m.name}` : "New material"}</h2>
      <ErrorLine error={error} />
      {!m && (common.value ?? []).length > 0 && (
        <label>
          Pick a common part
          <select
            value={preset?.name ?? ""}
            onChange={(e) => setPreset(common.value?.find((x) => x.name === e.currentTarget.value) ?? null)}
          >
            <option value="">Or type your own below</option>
            {(common.value ?? []).map((x) => (
              <option key={x.name}>{x.name}</option>
            ))}
          </select>
        </label>
      )}
      <Text key={`name-${preset?.name}`} name="name" label="Name" value={d?.name} required />
      <div className="grid2" key={`kit-${preset?.name}`}>
        <Text name="supplier" label="Supplier" value={m?.supplier} />
        <Text name="sku" label="Supplier code" value={m?.sku} />
        <label>
          Counted
          <select name="applies_to" defaultValue={d?.applies_to ?? "visit"}>
            {appliesKeys.map((k) => (
              <option key={k} value={k}>
                {APPLIES_TO[k]}
              </option>
            ))}
          </select>
        </label>
        <Text name="qty_per" label="How many each" type="number" value={d?.qty_per ?? 1} />
        <label>
          Needed
          <select name="needed_when" defaultValue={d?.needed_when ?? "service"}>
            {whenKeys.map((k) => (
              <option key={k} value={k}>
                {NEEDED_WHEN[k]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Check name="active" label="In use" value={m?.active ?? true} />
      <p className="note">Prices come later, in the owner-only price list.</p>
      <div className="row">
        <button className="btn pri" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button className="btn" type="button" onClick={done}>
          Cancel
        </button>
        {m && (
          <button
            className="btn danger"
            type="button"
            disabled={busy}
            onClick={() =>
              confirm(`Remove ${m.name}? Past jobs keep their parts lists.`) &&
              void run(async () => {
                await jobs.deleteMaterial(m.id);
                done();
              })
            }
          >
            Remove
          </button>
        )}
      </div>
    </form>
  );
}
