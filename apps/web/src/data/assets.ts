// Clients and installs (systems), and every other asset record spread in from the files beside this one. Rows keep
// the database's column names; toDomain() turns a system into the shape packages/domain's rules read.
import type { EquipmentModel } from "../catalogue";
import type { Db, Row } from "../supabase";
import type { System } from "@airledger/domain";
import { all, maybe, rows } from "../db";
import { rowWriter } from "./rowWriter";
import { unitsApi } from "./units";
import { stickersApi } from "./stickers";
import { siteRecordsApi } from "./siteRecords";
import { documentsApi } from "./documents";
import { orgSettingsApi } from "./orgSettings";
import { contactLogApi } from "./contactLog";

export const PREFERRED_CONTACT = ["Email", "Phone", "Text message", "WhatsApp"] as const;

export type ClientRow = Pick<
  Row<"clients">,
  | "id"
  | "name"
  | "contact_name"
  | "phone"
  | "email"
  | "preferred_contact"
  | "billing_address"
  | "postcode"
  | "on_service_plan"
  | "reminders_opt_in"
  | "notes"
>;

export type SystemRow = Pick<
  Row<"systems">,
  | "id"
  | "client_id"
  | "name"
  | "site_address"
  | "site_postcode"
  | "install_date"
  | "commissioned_by"
  | "service_interval_months"
  | "warranty_years"
  | "refrigerant"
  | "gwp"
  | "factory_charge_kg"
  | "added_charge_kg"
  | "hermetic"
  | "leak_detection"
  | "access_notes"
  | "notes"
  | "inactive"
>;

export type New<T> = Omit<T, "id"> & { id?: string | undefined };

export function toDomain(s: SystemRow): System {
  return {
    id: s.id,
    clientId: s.client_id,
    name: s.name,
    siteAddress: s.site_address,
    sitePostcode: s.site_postcode,
    installDate: s.install_date,
    serviceIntervalMonths: s.service_interval_months,
    warrantyYears: s.warranty_years,
    refrigerant: s.refrigerant,
    gwp: s.gwp,
    factoryChargeKg: s.factory_charge_kg,
    addedChargeKg: s.added_charge_kg,
    hermetic: s.hermetic,
    leakDetection: s.leak_detection,
    accessNotes: s.access_notes,
    inactive: s.inactive,
  };
}

export function assets(sb: Db, orgId: string) {
  const { save, change } = rowWriter(sb, orgId);

  return {
    ...unitsApi(sb, orgId),
    ...stickersApi(sb, orgId),
    ...documentsApi(sb, orgId),
    ...siteRecordsApi(sb, orgId),
    ...orgSettingsApi(sb, orgId),
    ...contactLogApi(sb, orgId),
    orgId,
    async clients(): Promise<(ClientRow & { systems: { count: number }[] })[]> {
      return all((from, to) =>
        sb
          .from("clients")
          .select("*, systems(count)")
          .eq("org_id", orgId)
          .is("deleted_at", null)
          .order("name")
          .order("id")
          .range(from, to),
      );
    },

    async client(id: string): Promise<ClientRow | null> {
      return maybe(await sb.from("clients").select("*").eq("id", id).maybeSingle());
    },

    saveClient: (row: New<ClientRow>) => save("clients", row),

    async systems(clientId: string): Promise<SystemRow[]> {
      return rows(
        await sb.from("systems").select("*").eq("client_id", clientId).is("deleted_at", null).order("name"),
      );
    },

    async system(id: string): Promise<SystemRow | null> {
      return maybe(await sb.from("systems").select("*").eq("id", id).maybeSingle());
    },

    saveSystem: (row: New<SystemRow>) => save("systems", row),
    /** Sets the install's refrigerant and factory charge from a unit picked out of the catalogue. */
    setSystemGas: (id: string, refrigerant: string, charge: number | null) =>
      change("systems", id, { refrigerant, ...(charge != null ? { factory_charge_kg: charge } : {}) }),

    /** Air Ledger's equipment list plus the business's own models. */
    async equipment(): Promise<EquipmentModel[]> {
      const models = await all((from, to) =>
        sb
          .from("equipment_models")
          .select(
            "id, org_id, manufacturer, range, model, role, indoor_type, capacity_kw, refrigerant, charge_kg",
          )
          .order("manufacturer")
          .order("model")
          .order("id")
          .range(from, to),
      );
      return models.map((e) => ({
        ...e,
        capacity_kw: e.capacity_kw == null ? null : Number(e.capacity_kw),
        charge_kg: e.charge_kg == null ? null : Number(e.charge_kg),
      }));
    },

    /** Installs to pick from when registering a sticker: newest first, with the client's name. */
    async allSystems(): Promise<(SystemRow & { clients: { name: string } | null })[]> {
      return all((from, to) =>
        sb
          .from("systems")
          .select("*, clients(name)")
          .eq("org_id", orgId)
          .is("deleted_at", null)
          .eq("inactive", false)
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
      );
    },
  };
}

export type Assets = ReturnType<typeof assets>;
