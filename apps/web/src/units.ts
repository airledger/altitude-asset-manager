// How a unit is named, in one place, so every screen and document calls it the same thing.
import { REFRIGERANT_GWP } from "@airledger/domain";
import type { UnitRow } from "./data/units";

type Typed = Pick<UnitRow, "role" | "indoor_type">;

/** Refrigerants to choose from on an install or a cylinder. */
export const REFRIGERANTS: readonly string[] = [...Object.keys(REFRIGERANT_GWP), "Other"];

/** "Cassette", "Indoor unit" or "Outdoor unit". */
export const unitType = (u: Typed) =>
  u.role === "outdoor" ? "Outdoor unit" : u.indoor_type || "Indoor unit";

/** "Cassette", "Indoor" or "Outdoor", where space is tight. */
export const unitTypeShort = (u: Typed) => (u.role === "outdoor" ? "Outdoor" : u.indoor_type || "Indoor");

/** "Cassette (indoor)", for the service report, whose reader may not know the types. */
export const unitKind = (u: Typed) =>
  u.role === "indoor" && u.indoor_type ? `${u.indoor_type} (indoor)` : unitType(u);

/** "Cassette · Daikin · FCAG50B". */
export const unitTitle = (u: Typed & Pick<UnitRow, "manufacturer" | "model">) =>
  [unitType(u), u.manufacturer, u.model].filter(Boolean).join(" · ");

/** "#12 · Cassette · Reception", to pick one unit out of an install. */
export const unitName = (u: Typed & Pick<UnitRow, "asset_no" | "location">) =>
  [`#${u.asset_no}`, unitTypeShort(u), u.location].filter(Boolean).join(" · ");
