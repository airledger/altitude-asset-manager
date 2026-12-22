// The report fingerprint follows what the report prints (review B12): printed edits change it, re-saving
// the same facts doesn't.
import { describe, expect, it } from "vitest";
import type { ClientRow, SystemRow } from "./data/assets";
import type { UnitRow } from "./data/units";
import type { JobListRow, JobRecord, PartRow, UnitCheckRow } from "./data/jobs";
import { fingerprint, snapshot } from "./reports";

const check = (unit: string, checks: string[]): UnitCheckRow => ({
  unit_id: unit,
  checks,
  off_coil: 12,
  on_coil: 24,
  amps: 3.1,
  pressure: null,
  notes: "",
});
const part = (name: string): PartRow => ({
  material_id: null,
  name,
  sku: "",
  supplier: "",
  qty: 1,
  raw_qty: 1,
  extra: false,
});
const record: JobRecord = {
  checks: [check("u1", ["filters", "coil"]), check("u2", ["drain"])],
  leak: null,
  commissioning: null,
  ordered: [part("Filter")],
  used: [part("Coil cleaner")],
  report: { text: "All good", photo_file_ids: [] },
};
const job = {
  type: "Annual service",
  date: "2026-11-03",
  engineer: "Ed",
  duration_hrs: 1,
  completion_notes: "",
};
const system = {
  name: "Surgery",
  site_address: "1 High St",
  site_postcode: "BH1 1AA",
  refrigerant: "R32",
  access_notes: "Key at reception",
  factory_charge_kg: 1,
  added_charge_kg: 0,
};
const client = {
  name: "Harbour Dental",
  contact_name: "Priya",
  phone: "01202 000000",
  email: "priya@a.test",
  billing_address: "",
  postcode: "BH1 1AA",
};
const unit = {
  id: "u1",
  asset_no: 7,
  sticker_code: "AC-7KQ2M",
  role: "indoor",
  indoor_type: "Cassette",
  manufacturer: "Daikin",
  model: "FCAG50B",
  serial: "X1",
  capacity_kw: 5,
  location: "Reception",
  warranty_end: null,
  warranty_ref: "",
  warranty_registered: false,
};
const hash = (o: { record?: JobRecord; client?: object; system?: object; units?: object[] } = {}) =>
  fingerprint(
    snapshot({
      job: job as unknown as JobListRow,
      record: o.record ?? record,
      system: { ...system, ...o.system } as unknown as SystemRow,
      client: { ...client, ...o.client } as unknown as ClientRow,
      units: (o.units ?? [unit]) as unknown as UnitRow[],
    }),
  );

describe("report fingerprint", () => {
  it("doesn't change when the same facts come back in another order or with new row ids", async () => {
    const before = await hash();
    const resaved: JobRecord = {
      ...record,
      checks: [check("u2", ["drain"]), { ...check("u1", ["coil", "filters"]), id: "new" } as UnitCheckRow],
      ordered: [{ ...part("Filter"), id: "re-made" } as PartRow],
    };
    expect(await hash({ record: resaved })).toBe(before);
  });

  it.each([
    ["the customer's phone", { client: { phone: "07700 900000" } }],
    ["the customer's email", { client: { email: "new@a.test" } }],
    ["the access notes", { system: { access_notes: "Ring first" } }],
    ["a unit's asset number", { units: [{ ...unit, asset_no: 8 }] }],
    ["a unit's warranty", { units: [{ ...unit, warranty_end: "2031-01-01" }] }],
  ])("changes when %s printed on the report changes", async (_, edit) => {
    expect(await hash(edit)).not.toBe(await hash());
  });
});
