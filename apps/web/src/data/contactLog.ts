// When a customer was last contacted about a service.
import type { Db, Row } from "../supabase";
import { all, fail } from "../db";

export type ContactLogRow = Pick<Row<"contact_logs">, "id" | "system_id" | "date" | "method" | "note">;

export function contactLogApi(sb: Db, orgId: string) {
  return {
    /** Every contact logged against an install, oldest first. */
    async contactLogs(): Promise<ContactLogRow[]> {
      return all((from, to) =>
        sb
          .from("contact_logs")
          .select("id, system_id, date, method, note")
          .eq("org_id", orgId)
          .order("date")
          .order("created_at")
          .order("id")
          .range(from, to),
      );
    },
    async logContact(row: Omit<ContactLogRow, "id">): Promise<void> {
      const { error } = await sb.from("contact_logs").insert({ ...row, org_id: orgId });
      fail(error);
    },
  };
}
