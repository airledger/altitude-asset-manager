// Which reminders the phone app shows, and when (native.ts books them with the phone).
import { addDays, formatDate, siteShort } from "@airledger/domain";
import { toDomain } from "./data/assets";
import type { Overview } from "./overview";

export type Reminder = {
  id: number;
  title: string;
  body: string;
  schedule: { at: Date; allowWhileIdle: boolean };
  extra: { hash: string };
};

const NOTIFY_HOUR = 8;
const MAX_NOTES = 40;

/**
 * One 8am notification on each day an install comes into its reminder window, falls due, or needs a leak
 * check. Ids are the date (20261104), so planning again replaces rather than duplicates.
 */
export function reminderPlan(o: Overview, leadDays: number, now = new Date()): Reminder[] {
  const afterHour = now.getHours() >= NOTIFY_HOUR;
  const days = new Map<string, string[]>();
  const add = (iso: string | null, line: string) => {
    if (!iso || iso < o.today || (iso === o.today && afterHour)) return;
    days.set(iso, [...(days.get(iso) ?? []), line]);
  };
  for (const s of o.sites) {
    if (s.system.inactive) continue;
    const name = [s.client?.name, s.system.name || siteShort(toDomain(s.system))].filter(Boolean).join(" · ");
    const { nextDue, booked, nextLeakCheck } = s.info;
    if (nextDue && !booked) {
      add(addDays(nextDue, -leadDays), `Service due ${formatDate(nextDue)}: ${name}`);
      add(nextDue, `Service due today: ${name}`);
    }
    add(nextLeakCheck, `F-gas leak check due: ${name}`);
  }
  return [...days.keys()]
    .sort()
    .slice(0, MAX_NOTES)
    .map((iso) => {
      const lines = days.get(iso) ?? [];
      const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
      return {
        id: Number(iso.replace(/-/g, "")),
        title: lines.length === 1 ? "Air Ledger reminder" : `${lines.length} Air Ledger reminders`,
        body: lines.slice(0, 4).join("\n") + (lines.length > 4 ? `\n+${lines.length - 4} more` : ""),
        schedule: { at: new Date(y, m - 1, d, NOTIFY_HOUR), allowWhileIdle: true },
        extra: { hash: "#/reminders" },
      };
    });
}
