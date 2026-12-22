import { describe, expect, it } from "vitest";
import { buildCompletion } from "./completion";

/** A form holding these fields; `true` is a ticked box. */
function form(fields: Record<string, string | true>) {
  const el = document.createElement("form");
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.name = name;
    if (value === true) {
      input.type = "checkbox";
      input.checked = true;
    } else input.value = value;
    el.append(input);
  }
  return el;
}
const base = { units: [{ id: "u1" }], parts: [], photos: ["kept"] };

describe("buildCompletion", () => {
  it("records a leak check, and leaves out commissioning, on a service", () => {
    const c = buildCompletion(
      form({
        date: "2026-12-22",
        lc_performed: true,
        lc_method: "Electronic",
        lc_result: "fail",
        lc_added: "0.4",
      }),
      { ...base, type: "Annual service" },
    );
    expect(c.leak_check).toMatchObject({
      performed: true,
      method: "Electronic",
      result: "fail",
      added_kg: 0.4,
    });
    expect(c.commissioning).toBeNull();
    expect(c.photo_file_ids).toEqual(["kept"]);
  });

  it("keeps gas and its cylinder when no leak check was carried out, but no method or result", () => {
    const c = buildCompletion(
      form({
        lc_method: "Electronic",
        lc_result: "pass",
        lc_added: "0.4",
        lc_added_cyl: "cyl",
        lc_notes: "topped up",
      }),
      { ...base, type: "Repair" },
    );
    expect(c.leak_check).toEqual({
      performed: false,
      method: "",
      result: null,
      added_kg: 0.4,
      recovered_kg: null,
      notes: "topped up",
      added_cylinder: "cyl",
      recovered_cylinder: null,
    });
  });

  it("records commissioning, and leaves out the leak check, on an install", () => {
    const c = buildCompletion(form({ cm_pressure: "40", cm_held: true, cm_customer: " Pat " }), {
      ...base,
      type: "Installation",
    });
    expect(c.leak_check).toBeNull();
    expect(c.commissioning).toMatchObject({
      pressure_bar: 40,
      pressure_held: true,
      decay_held: false,
      customer_name: "Pat",
    });
  });

  it("only saves checks that belong to the kind of job, and leaves blank readings empty rather than 0", () => {
    const fields = { "ck-u1-filters": true, "ck-u1-mounted": true, "off-u1": "", "on-u1": "0" } as const;
    const service = buildCompletion(form(fields), { ...base, type: "Annual service" }).unit_checks[0];
    expect(service).toMatchObject({ checks: ["filters"], off_coil: null, on_coil: 0 });
    const install = buildCompletion(form(fields), { ...base, type: "Installation" }).unit_checks[0];
    expect(install?.checks).toEqual(["mounted"]);
  });
});
