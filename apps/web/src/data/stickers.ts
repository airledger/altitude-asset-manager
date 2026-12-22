// QR stickers: codes in use, codes set aside, and batches ordered.
import type { StickerDesign } from "../sticker";
import type { Db, Row } from "../supabase";
import { all, changed, fail, one, rows } from "../db";
import type { UnitRow } from "./units";

export type StickerRow = Pick<
  UnitRow,
  "id" | "asset_no" | "sticker_code" | "role" | "indoor_type" | "manufacturer" | "model" | "location"
> & {
  created_at: string;
  systems: { id: string; name: string; site_postcode: string; clients: { name: string } | null } | null;
};

/**
 * `design`: As stored: read it with readDesign.
 */
export type StickerBatch = Pick<Row<"sticker_batches">, "id" | "quantity" | "design" | "note" | "created_at">;

export function stickersApi(sb: Db, orgId: string) {
  return {
    /** Every sticker on a unit in this business, newest first, with where it is. */
    async stickers(): Promise<StickerRow[]> {
      return all((from, to) =>
        sb
          .from("units")
          .select(
            "id, asset_no, sticker_code, role, indoor_type, manufacturer, model, location, created_at, systems(id, name, site_postcode, clients(name))",
          )
          .eq("org_id", orgId)
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
      );
    },
    /** How many codes this business has reserved in all (printed, ordered or put on units). */
    async reservedCount(): Promise<number> {
      const { count, error } = await sb
        .from("sticker_reservations")
        .select("code", { count: "exact", head: true })
        .eq("org_id", orgId);
      fail(error);
      return count ?? 0;
    },
    /** Reserves new sticker codes for printing (1–210 for anyone, up to 5,000 for owners). */
    async reserveStickers(count: number): Promise<string[]> {
      return one(await sb.rpc("reserve_stickers", { p_org: orgId, p_count: count }));
    },
    /** Moves a unit onto a new sticker (the old one was lost or damaged). The unit keeps all its history. */
    async replaceSticker(unitId: string, code: string): Promise<void> {
      changed(
        await sb
          .from("units")
          .update({ sticker_code: code, from_sticker: true })
          .eq("id", unitId)
          .eq("org_id", orgId)
          .select("id"),
      );
    },
    async stickerBatches(): Promise<StickerBatch[]> {
      return rows(
        await sb
          .from("sticker_batches")
          .select("id, quantity, design, note, created_at")
          .eq("org_id", orgId)
          .order("created_at", { ascending: false }),
      );
    },
    /** Owner only: reserves `count` new codes as one batch, printed in `design`. Returns the batch id. */
    async createStickerBatch(count: number, design: StickerDesign, note: string): Promise<string> {
      return one(
        await sb.rpc("create_sticker_batch", {
          p_org: orgId,
          p_count: count,
          p_design: design,
          p_note: note,
        }),
      );
    },
    /** A batch's codes, in order. */
    async batchCodes(batchId: string): Promise<string[]> {
      const got = await all((from, to) =>
        sb.from("sticker_reservations").select("code").eq("batch_id", batchId).order("code").range(from, to),
      );
      return got.map((r) => r.code);
    },
  };
}
