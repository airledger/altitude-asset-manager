// Reads each person's connected calendar (Google, Outlook or iCloud, by its private address) and saves the times
// they're busy for the next nine weeks, so the Schedule can show them next to jobs.
// Called by the app with the signed-in user's token when the Schedule opens: it checks they belong to the
// business, then refreshes that business's calendars that haven't been read in the last 10 minutes
// (or all of them, or just the caller's, when asked).
import { adminClient, caller } from "../_shared/caller.ts";
import { json, serve, UUID } from "../_shared/http.ts";
import type { Json } from "../_shared/database.ts";
import { CalendarProblem, download } from "./download.ts";
import { busyTimes } from "./ics.ts";

/** How long a calendar counts as fresh when the Schedule opens, and when someone presses Refresh. */
const FRESH_MS = 10 * 60_000;
const PRESSED_MS = 30_000;

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const { sb, user } = await caller(req);
  if (!user) return json({ error: "Please sign in again" }, 401);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const orgId = String(b.orgId ?? "");
  if (!UUID.test(orgId)) return json({ error: "Bad request" }, 400);
  const { data: member } = await sb.rpc("is_member", { p_org: orgId });
  if (member !== true) return json({ error: "Business not found" }, 403);

  const admin = adminClient();
  const now = Date.now();
  const from = new Date(now - 24 * 3600_000), to = new Date(now + 63 * 24 * 3600_000);
  // Claimed by noting the time in the same step that checks it, so two people opening the Schedule together
  // don't both read a calendar, and pressing Refresh over and over doesn't either. A changed address has no
  // time on it, so it's always read.
  const stale = new Date(now - (b.mine === true || b.force === true ? PRESSED_MS : FRESH_MS)).toISOString();
  let claim = admin
    .from("diary_links")
    .update({ synced_at: new Date(now).toISOString() })
    .eq("org_id", orgId)
    .or(`synced_at.is.null,synced_at.lt.${stale}`);
  if (b.mine === true) claim = claim.eq("user_id", user.id);
  const { data: due, error } = await claim.select("id, user_id, url");
  if (error) throw error;
  const results = await Promise.all(due.map(async (l) => {
    try {
      const busy = busyTimes(await download(l.url), from, to);
      const saved = await admin.rpc("replace_busy_blocks", { p_link: l.id, p_blocks: busy as unknown as Json });
      if (saved.error) throw saved.error;
      return { userId: l.user_id, busy: busy.length };
    } catch (e) {
      if (!(e instanceof CalendarProblem)) console.error("Calendar not read", l.id, e);
      const message = e instanceof CalendarProblem ? e.message : "The calendar couldn't be read. It will be tried again.";
      const noted = await admin.from("diary_links").update({ error: message }).eq("id", l.id);
      if (noted.error) console.error("Couldn't note the calendar error", l.id, noted.error);
      return { userId: l.user_id, error: message };
    }
  }));
  return json({ synced: results });
});
