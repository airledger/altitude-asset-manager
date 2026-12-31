// The parts used on a job: the expected list, quantities, and anything extra.
import type { MaterialLine } from "@airledger/domain";
import { useState, type Dispatch, type SetStateAction } from "react";
import type { CataloguePart } from "../../catalogue";
import type { JobsApi } from "../../data/jobs";
import type { MaterialRow } from "../../data/materials";
import { useLoad } from "../../useLoad";
import { partMeta } from "./format";

/** A part that isn't on the materials list: type it (or pick a common one) and add it to the job. */
function OtherPart(p: { names: string[]; add: (name: string) => void }) {
  const [name, setName] = useState("");
  const add = () => {
    if (!name.trim()) return;
    p.add(name.trim());
    setName("");
  };
  return (
    <div className="row">
      <label className="grow">
        Another part
        <input
          list="other-parts"
          autoComplete="off"
          value={name}
          placeholder="Type or pick a part"
          onChange={(e) => setName(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <datalist id="other-parts">
          {p.names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      </label>
      <button type="button" className="btn" disabled={!name.trim()} onClick={add}>
        Add
      </button>
    </div>
  );
}

/** Keeps what's typed as text, so the box can be emptied to type a new number. Left empty, it's none. */
function Quantity(p: { name: string; qty: number; set: (qty: number) => void }) {
  const [text, setText] = useState(String(p.qty));
  return (
    <input
      className="qtyin"
      type="number"
      min="0"
      step="any"
      aria-label={`Quantity of ${p.name}`}
      value={text}
      onChange={(e) => {
        setText(e.currentTarget.value);
        p.set(Number(e.currentTarget.value));
      }}
      onBlur={() => setText(String(p.qty))}
    />
  );
}

export function PartsUsed({
  jobs,
  materials,
  parts,
  setParts,
}: {
  jobs: JobsApi;
  materials: MaterialRow[];
  parts: MaterialLine[];
  setParts: Dispatch<SetStateAction<MaterialLine[]>>;
}) {
  const addable = materials.filter((m) => m.active && !parts.some((x) => x.id === m.id));
  const common = useLoad(() => jobs.partCatalogue().catch((): CataloguePart[] => []), [jobs]);
  return (
    <section className="card">
      <h2>Parts used</h2>
      {parts.length === 0 && <p className="note">No parts on the list.</p>}
      <ul className="rows parts">
        {parts.map((m, i) => (
          <li key={m.id + m.name + i}>
            <div className="item">
              <span className="main">
                <span className="t">
                  {m.name} {m.extra && <span className="pill">Added</span>}
                </span>
                <span className="m">{partMeta(m)}</span>
              </span>
              <Quantity
                name={m.name}
                qty={m.qty}
                set={(qty) => setParts((ps) => ps.map((x, k) => (k === i ? { ...x, qty, raw: qty } : x)))}
              />
            </div>
          </li>
        ))}
      </ul>
      <OtherPart
        names={[...new Set([...materials.map((m) => m.name), ...(common.value ?? []).map((c) => c.name)])]}
        add={(name) =>
          setParts((ps) => [...ps, { id: "", name, sku: "", supplier: "", qty: 1, raw: 1, extra: true }])
        }
      />
      {addable.length > 0 && (
        <label>
          Add a part
          <select
            value=""
            onChange={(e) => {
              const m = materials.find((x) => x.id === e.currentTarget.value);
              if (m)
                setParts((ps) => [
                  ...ps,
                  { id: m.id, name: m.name, sku: m.sku, supplier: m.supplier, qty: 1, raw: 1, extra: true },
                ]);
            }}
          >
            <option value="">Choose from materials</option>
            {addable.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </section>
  );
}
