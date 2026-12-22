// Site records (notes and photos) against an install or unit.
import type { Db, Row } from "../supabase";
import { changed, fail, one, rows } from "../db";
import type { New } from "./assets";
import { rowWriter } from "./rowWriter";

export const SITE_RECORD_KINDS = [
  "Site note",
  "Photos",
  "Install / commissioning report",
  "Service report",
  "Defect / remedial",
  "Customer request",
] as const;

export type SiteRecordRow = Pick<
  Row<"site_records">,
  "id" | "system_id" | "unit_id" | "kind" | "date" | "author" | "text" | "photo_file_ids"
>;

export function siteRecordsApi(sb: Db, orgId: string) {
  const { save } = rowWriter(sb, orgId);
  return {
    async siteRecords(systemId: string): Promise<SiteRecordRow[]> {
      return rows(
        await sb
          .from("site_records")
          .select("id, system_id, unit_id, kind, date, author, text, photo_file_ids")
          .eq("system_id", systemId)
          .order("date", { ascending: false })
          .order("created_at", { ascending: false }),
      );
    },
    saveSiteRecord: (row: New<SiteRecordRow>) => save("site_records", row),
    async deleteSiteRecord(id: string): Promise<void> {
      changed(await sb.from("site_records").delete().eq("id", id).eq("org_id", orgId).select("id"));
    },
    /** Uploads a photo into the business's own folder and records it. Returns the file id. */
    async uploadPhoto(file: Blob): Promise<string> {
      const path = `${orgId}/${crypto.randomUUID()}.jpg`;
      const up = await sb.storage
        .from("photos")
        .upload(path, file, { contentType: file.type || "image/jpeg" });
      fail(up.error);
      const { data, error } = await sb
        .from("files")
        .insert({
          org_id: orgId,
          bucket: "photos",
          path,
          kind: "photo",
          content_type: file.type,
          size_bytes: file.size,
        })
        .select("id")
        .single();
      return one({ data, error }).id;
    },
    /** Short-lived links for showing photos (the bucket is private). */
    async photoUrls(fileIds: string[]): Promise<Record<string, string>> {
      if (!fileIds.length) return {};
      const { data, error } = await sb.from("files").select("id, path").in("id", fileIds);
      fail(error);
      const rows = (data ?? []) as { id: string; path: string }[];
      if (!rows.length) return {};
      const signed = await sb.storage.from("photos").createSignedUrls(
        rows.map((r) => r.path),
        3600,
      );
      fail(signed.error);
      const byPath = new Map((signed.data ?? []).map((x) => [x.path, x.signedUrl]));
      return Object.fromEntries(
        rows.flatMap((r) => (byPath.get(r.path) ? [[r.id, byPath.get(r.path) ?? ""]] : [])),
      );
    },
  };
}
