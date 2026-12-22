// Adding and changing rows of the asset tables.
import type { Db, Insert, Update } from "../supabase";
import { fail } from "../db";

/** Adds and changes rows of the asset tables, always within one business. */
export function rowWriter(sb: Db, orgId: string) {
  type Saved = "clients" | "systems" | "units" | "site_records";
  /** Adds a whole row to this business (no id), or replaces one of its rows (with an id). Returns the row's id. */
  async function save<T extends Saved>(
    table: T,
    row: Omit<Insert<T>, "org_id" | "id"> & { id?: string | undefined },
  ): Promise<string> {
    const { id, ...fields } = row;
    // postgrest-js can't type a query on a table chosen by a type parameter, so it's typed as one of them here;
    // the signature above is what checks each caller's row against its own table.
    const t = sb.from(table as "clients");
    const q = id
      ? t
          .update(fields as Update<"clients">)
          .eq("id", id)
          .eq("org_id", orgId)
          .select("id")
          .single()
      : t
          .insert({ ...(fields as Omit<Insert<"clients">, "org_id">), org_id: orgId })
          .select("id")
          .single();
    const { data, error } = await q;
    fail(error);
    if (!data) throw new Error("That record wasn't saved. Reload and try again.");
    return data.id;
  }
  /** Changes some fields of one of this business's rows. */
  async function change<T extends Saved>(table: T, id: string, fields: Omit<Update<T>, "org_id" | "id">) {
    const { data, error } = await sb
      .from(table as "clients")
      .update(fields as Update<"clients">)
      .eq("id", id)
      .eq("org_id", orgId)
      .select("id");
    fail(error);
    if (!data?.length) throw new Error("That record wasn't saved. Reload and try again.");
  }

  return { save, change };
}
