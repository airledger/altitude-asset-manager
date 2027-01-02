// Adding or changing an install.
import { fgas, fgasKnown, REFRIGERANT_GWP } from "@airledger/domain";
import { useState, type FormEvent } from "react";
import type { Assets, ClientRow, SystemRow } from "../../data/assets";
import { Area, Check, readForm, Text } from "../../fields";
import { ErrorLine, useAction } from "../../useAction";
import { plural } from "../../text";
import { REFRIGERANTS } from "../../units";
import { FormButtons } from "./parts";

export function SystemForm(p: {
  assets: Assets;
  system: SystemRow | null;
  client: ClientRow | null;
  done: (id: string) => void;
  cancel: () => void;
}) {
  const s = p.system;
  const { busy, error, run } = useAction();
  // A new install starts on R32; an existing one keeps what's recorded, even blank or a name not in the list,
  // so saving another field never changes its refrigerant (review B7).
  const [refrigerant, setRefrigerant] = useState(s ? s.refrigerant : "R32");
  const known = refrigerant in REFRIGERANT_GWP;
  const extra = s?.refrigerant && !REFRIGERANTS.includes(s.refrigerant) ? s.refrigerant : null;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    const clientId = s?.client_id ?? p.client?.id;
    if (!clientId) return;
    void run(async () => {
      const id = await p.assets.saveSystem({
        id: s?.id,
        client_id: clientId,
        name: f.text("name"),
        site_address: f.text("site_address"),
        site_postcode: f.text("site_postcode").toUpperCase(),
        install_date: f.orNull("install_date"),
        commissioned_by: f.text("commissioned_by"),
        service_interval_months: f.num("service_interval_months"),
        warranty_years: f.num("warranty_years"),
        refrigerant: f.text("refrigerant"),
        gwp: known ? null : f.num("gwp"),
        factory_charge_kg: f.num("factory_charge_kg"),
        added_charge_kg: f.num("added_charge_kg"),
        hermetic: f.bool("hermetic"),
        leak_detection: f.bool("leak_detection"),
        access_notes: f.text("access_notes"),
        notes: f.text("notes"),
        inactive: f.bool("inactive"),
      });
      p.done(id);
    });
  }
  const preview = fgas({
    refrigerant,
    gwp: s?.gwp ?? null,
    factoryChargeKg: s?.factory_charge_kg ?? null,
    addedChargeKg: s?.added_charge_kg ?? null,
  });
  return (
    <form className="card form" onSubmit={submit}>
      <h2>{s ? "Edit details" : "Install details"}</h2>
      <ErrorLine error={error} />
      <Text name="name" label="Name (e.g. Office heat pumps)" value={s?.name} required />
      <Area name="site_address" label="Site address" value={s?.site_address ?? p.client?.billing_address} />
      <Text name="site_postcode" label="Site postcode" value={s?.site_postcode ?? p.client?.postcode} />
      <Text name="install_date" label="Install date" type="date" value={s?.install_date} required />
      <Text name="commissioned_by" label="Commissioned by" value={s?.commissioned_by} />
      <Text
        name="service_interval_months"
        label="Service every (months, blank = business default)"
        type="number"
        value={s?.service_interval_months}
      />
      <Text
        name="warranty_years"
        label="Warranty (years, blank = business default)"
        type="number"
        value={s?.warranty_years}
      />
      <label>
        Refrigerant
        <select
          name="refrigerant"
          value={refrigerant}
          onChange={(e) => setRefrigerant(e.currentTarget.value)}
        >
          <option value="">Not known</option>
          {REFRIGERANTS.map((r) => (
            <option key={r}>{r}</option>
          ))}
          {extra && <option>{extra}</option>}
        </select>
      </label>
      {!known && refrigerant && <Text name="gwp" label="GWP" type="number" value={s?.gwp} />}
      <Text name="factory_charge_kg" label="Factory charge (kg)" type="number" value={s?.factory_charge_kg} />
      <Text name="added_charge_kg" label="Added on site (kg)" type="number" value={s?.added_charge_kg} />
      <Check name="hermetic" label="Hermetically sealed" value={s?.hermetic} />
      <Check name="leak_detection" label="Leak detection fitted" value={s?.leak_detection} />
      {s && preview.kg > 0 && (
        <p className="note">
          Saved charge: {preview.tonnesCo2e.toFixed(2)} t CO₂e, leak checks{" "}
          {!fgasKnown(preview)
            ? "can't be worked out until the refrigerant is chosen"
            : preview.required
              ? `every ${plural(preview.months, "month")}`
              : "not required"}
          .
        </p>
      )}
      <Area name="access_notes" label="Access notes" value={s?.access_notes} />
      <Area name="notes" label="Notes" value={s?.notes} />
      {s && <Check name="inactive" label="Inactive (no reminders)" value={s.inactive} />}
      <FormButtons busy={busy} cancel={p.cancel} />
    </form>
  );
}
