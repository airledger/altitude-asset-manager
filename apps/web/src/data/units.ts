// Units: the indoor and outdoor machines on an install.
import type { Db, Row } from "../supabase";
import { all, fail, maybe, rows } from "../db";
import type { New } from "./assets";
import { rowWriter } from "./rowWriter";

export const INDOOR_TYPES = [
  "Wall mounted",
  "Cassette",
  "Ducted",
  "Floor console",
  "Ceiling suspended",
  "Other",
] as const;

export const FILTER_TYPES = ["Washable", "Replaceable", "None"] as const;

export const CONTROLLERS = ["Wireless remote", "Wired controller", "Wi-Fi / app", "None"] as const;

/**
 * `asset_no`: Numbered 1, 2, 3… within the business by the database.
 * `warranty_end`: Blank means the install's warranty end (install date + warranty years).
 */
export type UnitRow = Pick<
  Row<"units">,
  | "id"
  | "asset_no"
  | "sticker_code"
  | "system_id"
  | "role"
  | "indoor_type"
  | "manufacturer"
  | "model"
  | "serial"
  | "capacity_kw"
  | "location"
  | "filter_type"
  | "controller"
  | "condensate_pump"
  | "from_sticker"
  | "notes"
  | "warranty_end"
  | "warranty_registered"
  | "warranty_ref"
  | "created_at"
>;

/** A unit's warranty end: its own, or else the install's. */
export const unitWarrantyEnd = (u: Pick<UnitRow, "warranty_end">, installEnd: string | null) =>
  u.warranty_end || installEnd;

export function unitsApi(sb: Db, orgId: string) {
  const { save } = rowWriter(sb, orgId);
  return {
    async units(systemId: string): Promise<UnitRow[]> {
      return rows(await sb.from("units").select("*").eq("system_id", systemId).order("created_at"));
    },
    async unitByCode(code: string): Promise<UnitRow | null> {
      return maybe(
        await sb.from("units").select("*").eq("org_id", orgId).eq("sticker_code", code).maybeSingle(),
      );
    },
    /** A new unit without a pre-printed sticker gets a code reserved on the server, so it's unique. */
    async saveUnit(row: New<Omit<UnitRow, "asset_no" | "created_at">>): Promise<string> {
      let code = row.sticker_code;
      if (!row.id && !code) {
        const { data, error } = await sb.rpc("reserve_stickers", { p_org: orgId, p_count: 1 });
        fail(error);
        code = (data ?? [])[0] ?? "";
      }
      const indoor = row.role === "indoor";
      await save("units", {
        ...row,
        sticker_code: code,
        indoor_type: indoor ? row.indoor_type : null,
        filter_type: indoor ? row.filter_type : null,
        controller: indoor ? row.controller : null,
        condensate_pump: indoor && row.condensate_pump,
      });
      return code;
    },
    /** Every unit in the business (for orders and the asset register). */
    async allUnits(): Promise<UnitRow[]> {
      return all((from, to) =>
        sb.from("units").select("*").eq("org_id", orgId).order("asset_no").order("id").range(from, to),
      );
    },
  };
}
