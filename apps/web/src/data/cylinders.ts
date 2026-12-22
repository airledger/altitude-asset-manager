// Refrigerant cylinders to pick from when completing a job.
import type { Db, Row } from "../supabase";
import { rows } from "../db";

export type CylinderOption = Pick<Row<"cylinders">, "id" | "code" | "refrigerant" | "kind" | "status">;

export function cylinderOptions(sb: Db, orgId: string) {
  return {
    /** The business's cylinders, to pick which one gas came from or went into. */
    async cylinders(): Promise<CylinderOption[]> {
      return rows(
        await sb
          .from("cylinders")
          .select("id, code, refrigerant, kind, status")
          .eq("org_id", orgId)
          .order("code"),
      );
    },
  };
}
