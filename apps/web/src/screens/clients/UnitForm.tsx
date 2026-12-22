// Adding or changing a unit, picking the model from the catalogue.
import { parseScan } from "@airledger/domain";
import { useState, type FormEvent } from "react";
import { CONTROLLERS, FILTER_TYPES, INDOOR_TYPES, type UnitRow } from "../../data/units";
import { type Assets, type SystemRow } from "../../data/assets";
import { Area, Check, Pick, readForm, Text } from "../../fields";
import { ErrorLine, useAction } from "../../useAction";
import {
  findModel,
  manufacturers,
  modelsFor,
  ranges,
  sizeLabel,
  sizes,
  type EquipmentModel,
} from "../../catalogue";
import { useLoad } from "../../useLoad";
import { FormButtons } from "./parts";

export function UnitForm(p: {
  assets: Assets;
  systemId: string;
  /** The install, so a unit picked from the catalogue can set its refrigerant and charge. */
  system?: SystemRow | null;
  sticker?: string | null;
  unit: UnitRow | null;
  done: () => void;
  cancel: () => void;
}) {
  const u = p.unit;
  const { busy, error, setError, run } = useAction();
  const catalogue = useLoad(() => p.assets.equipment(), [p.assets]);
  const list = catalogue.value ?? [];
  const [role, setRole] = useState<"indoor" | "outdoor">(u?.role ?? "indoor");
  const [make, setMake] = useState(u?.manufacturer ?? "");
  const [model, setModel] = useState(u?.model ?? "");
  const [capacity, setCapacity] = useState(u?.capacity_kw == null ? "" : String(u.capacity_kw));
  const [indoorType, setIndoorType] = useState(u?.indoor_type ?? "");
  const [range, setRange] = useState("");
  const rangeList = ranges(list, make, role);
  const sizeList = range ? sizes(list, make, range, role) : [];
  const picked = findModel(list, make, model);
  const sys = p.system;
  const gas =
    role === "outdoor" && picked?.refrigerant && sys
      ? {
          refrigerant: picked.refrigerant,
          charge: picked.charge_kg,
          offer:
            sys.refrigerant !== picked.refrigerant ||
            (picked.charge_kg != null && sys.factory_charge_kg !== picked.charge_kg),
        }
      : null;

  function fillFrom(e: EquipmentModel) {
    if (e.model) setModel(e.model);
    if (e.capacity_kw != null) setCapacity(String(e.capacity_kw));
    if (e.role === "indoor" && e.indoor_type) setIndoorType(e.indoor_type);
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    const typed = f.text("sticker_code");
    const code = typed ? parseScan(typed) : "";
    if (code === null) return setError("That label code doesn't look right. They look like AC-7KQ2M.");
    void run(async () => {
      await p.assets.saveUnit({
        id: u?.id,
        system_id: p.systemId,
        sticker_code: u?.sticker_code ?? code,
        from_sticker: u?.from_sticker ?? !!code,
        role,
        indoor_type: f.orNull("indoor_type"),
        manufacturer: f.text("manufacturer"),
        model: f.text("model"),
        serial: f.text("serial"),
        capacity_kw: f.num("capacity_kw"),
        location: f.text("location"),
        filter_type: f.orNull("filter_type"),
        controller: f.orNull("controller"),
        condensate_pump: f.bool("condensate_pump"),
        notes: f.text("notes"),
        warranty_end: f.orNull("warranty_end"),
        warranty_registered: f.bool("warranty_registered"),
        warranty_ref: f.text("warranty_ref"),
      });
      if (gas?.offer && sys && f.bool("use_gas"))
        await p.assets.setSystemGas(sys.id, gas.refrigerant, gas.charge);
      p.done();
    });
  }
  return (
    <form className="subform" onSubmit={submit}>
      <h2>{u ? `Edit ${u.sticker_code}` : "New unit"}</h2>
      <ErrorLine error={error || (catalogue.error && `Couldn't load the catalogue: ${catalogue.error}`)} />
      {!u && (
        <Text name="sticker_code" label="Pre-printed label code (blank = make a new one)" value={p.sticker} />
      )}
      <div className="row" role="radiogroup" aria-label="Unit type">
        {(["indoor", "outdoor"] as const).map((r) => (
          <label key={r} className="check">
            <input
              type="radio"
              name="role"
              checked={role === r}
              onChange={() => {
                setRole(r);
                setRange("");
              }}
            />
            {r === "indoor" ? "Indoor" : "Outdoor"}
          </label>
        ))}
      </div>
      <label>
        Manufacturer
        <input
          name="manufacturer"
          list="catalogue-makes"
          autoComplete="off"
          value={make}
          onChange={(e) => {
            setMake(e.currentTarget.value);
            setRange("");
          }}
        />
        <datalist id="catalogue-makes">
          {manufacturers(list, role).map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </label>
      {rangeList.length > 0 && (
        <div className="grid2">
          <label>
            Range
            <select value={range} onChange={(e) => setRange(e.currentTarget.value)}>
              <option value="">Choose a range, or type the model below</option>
              {rangeList.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          {range && (
            <label>
              Size
              <select
                value=""
                onChange={(e) => {
                  const hit = sizeList.find((x) => x.id === e.currentTarget.value);
                  if (hit) fillFrom(hit);
                }}
              >
                <option value="">Choose a size</option>
                {sizeList.map((x) => (
                  <option key={x.id} value={x.id}>
                    {sizeLabel(x)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      {role === "indoor" && (
        <label>
          Indoor type
          <select
            name="indoor_type"
            value={indoorType}
            onChange={(e) => setIndoorType(e.currentTarget.value)}
          >
            <option value=""></option>
            {INDOOR_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Model
        <input
          name="model"
          list="catalogue-models"
          autoComplete="off"
          value={model}
          onChange={(e) => {
            const v = e.currentTarget.value;
            setModel(v);
            const hit = findModel(list, make, v);
            if (hit) fillFrom(hit);
          }}
        />
        <datalist id="catalogue-models">
          {modelsFor(list, make, role).map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </label>
      <Text name="serial" label="Serial number" value={u?.serial} />
      <label>
        Capacity (kW)
        <input
          name="capacity_kw"
          type="number"
          step="any"
          value={capacity}
          onChange={(e) => setCapacity(e.currentTarget.value)}
        />
      </label>
      <Text name="location" label="Location (e.g. Office 2)" value={u?.location} />
      {gas?.offer && (
        <Check
          key={`${gas.refrigerant}-${gas.charge}`}
          name="use_gas"
          label={`Set the install's refrigerant to ${gas.refrigerant}${gas.charge != null ? ` and factory charge to ${gas.charge} kg` : ""}`}
          value={sys?.factory_charge_kg == null || !sys.refrigerant}
        />
      )}
      {role === "indoor" && (
        <>
          <Pick name="filter_type" label="Filter" value={u?.filter_type} options={FILTER_TYPES} blank="" />
          <Pick name="controller" label="Controller" value={u?.controller} options={CONTROLLERS} blank="" />
          <Check name="condensate_pump" label="Condensate pump" value={u?.condensate_pump} />
        </>
      )}
      <fieldset className="plain">
        <legend>Warranty</legend>
        <Text
          name="warranty_end"
          type="date"
          label="Warranty ends (leave blank to use the install's)"
          value={u?.warranty_end}
        />
        <Check
          name="warranty_registered"
          label="Registered with the manufacturer"
          value={u?.warranty_registered}
        />
        <Text name="warranty_ref" label="Registration reference" value={u?.warranty_ref} />
      </fieldset>
      <Area name="notes" label="Notes" value={u?.notes} />
      <p className="note">
        Not in the list? Type the make and model from the rating plate: it's remembered for next time.
      </p>
      <FormButtons busy={busy} cancel={p.cancel} />
    </form>
  );
}
