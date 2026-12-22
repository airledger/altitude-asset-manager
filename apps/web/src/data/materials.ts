// The materials catalogue parts lists come from.
import type { CataloguePart } from "../catalogue";
import type { Db, Row, Write } from "../supabase";
import type { Material } from "@airledger/domain";
import { all, changed, fail } from "../db";

export type MaterialRow = Pick<
  Row<"materials">,
  "id" | "name" | "supplier" | "sku" | "applies_to" | "qty_per" | "needed_when" | "active"
>;

export const toMaterial = (m: MaterialRow): Material => ({
  id: m.id,
  name: m.name,
  supplier: m.supplier,
  sku: m.sku,
  appliesTo: m.applies_to,
  qtyPer: m.qty_per,
  when: m.needed_when,
  active: m.active,
});

export function materialsApi(sb: Db, orgId: string) {
  return {
    /** Common AC parts, to pick from when adding to the materials list or a job. */
    async partCatalogue(): Promise<CataloguePart[]> {
      const parts = await all((from, to) =>
        sb
          .from("part_catalogue")
          .select("name, applies_to, qty_per, needed_when")
          .order("name")
          .range(from, to),
      );
      return parts.map((x) => ({ ...x, qty_per: Number(x.qty_per) }));
    },
    async materials(): Promise<MaterialRow[]> {
      return all((from, to) =>
        sb
          .from("materials")
          .select("id, name, supplier, sku, applies_to, qty_per, needed_when, active")
          .eq("org_id", orgId)
          .is("deleted_at", null)
          .order("name")
          .order("id")
          .range(from, to),
      );
    },
    /** Owner only. */
    async saveMaterial(row: Write<"materials">): Promise<void> {
      const { id, ...fields } = row;
      const q = id
        ? sb.from("materials").update(fields).eq("id", id).eq("org_id", orgId).select("id")
        : sb
            .from("materials")
            .insert({ ...fields, org_id: orgId })
            .select("id");
      const { data, error } = await q;
      fail(error);
      if (Array.isArray(data) && data.length === 0) throw new Error("Only an owner can change materials.");
    },
    async deleteMaterial(id: string): Promise<void> {
      changed(
        await sb
          .from("materials")
          .update({ deleted_at: new Date().toISOString() })
          .eq("id", id)
          .eq("org_id", orgId)
          .select("id"),
      );
    },
  };
}
