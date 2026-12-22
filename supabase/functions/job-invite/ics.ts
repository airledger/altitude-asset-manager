// A job as a calendar entry that Apple, Google and Outlook calendars add, change or take out.
export type Job = {
  id: string;
  org_id: string;
  type: string;
  status: string;
  date: string | null;
  time: string | null;
  duration_hrs: number | null;
  notes: string;
  deleted_at: string | null;
  people: { name: string; email: string } | null;
  systems: {
    name: string;
    site_address: string;
    site_postcode: string;
    access_notes: string;
    clients: { name: string; phone: string; contact_name: string } | null;
  } | null;
  orgs: { name: string } | null;
};
/** iCalendar text escaping. */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Folds a line at 75 bytes, as RFC 5545 asks, never through the middle of a character. */
export function fold(line: string): string {
  const size = (s: string) => new TextEncoder().encode(s).length;
  const out: string[] = [];
  let row = "";
  let used = 0;
  for (const ch of line) {
    const n = size(ch);
    if (used + n > 75) {
      out.push(row);
      row = " ";
      used = 1;
    }
    row += ch;
    used += n;
  }
  out.push(row);
  return out.join("\r\n");
}
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** A UK wall-clock date and time as the real moment, allowing for British Summer Time. */
export function londonToUtc(date: string, time: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(guess);
  const h = Number(parts.find((p) => p.type === "hour")?.value);
  const offsetHrs = (h - hh + 24) % 24; // 0 in winter, 1 in summer
  return new Date(guess.getTime() - offsetHrs * 3600_000);
}

export function details(j: Job, appUrl: string) {
  const s = j.systems;
  const client = s?.clients?.name ?? "";
  const where = [s?.site_address, s?.site_postcode].filter(Boolean).join(", ");
  const lines = [
    s?.name,
    s?.clients?.contact_name && `Contact: ${s.clients.contact_name}${s.clients.phone ? `, ${s.clients.phone}` : ""}`,
    s?.access_notes && `Access: ${s.access_notes}`,
    j.notes,
    `Open in Air Ledger: ${appUrl}/#/job/${j.id}`,
  ].filter(Boolean) as string[];
  return { summary: `${j.type}${client ? ` · ${client}` : ""}`, where, description: lines.join("\n") };
}

export function ics(method: "REQUEST" | "CANCEL", j: Job, seq: number, to: string, from: string, appUrl: string) {
  const { summary, where, description } = details(j, appUrl);
  const when =
    j.date && j.time
      ? (() => {
          const start = londonToUtc(j.date, j.time);
          const mins = Math.max(15, Math.round((Number(j.duration_hrs) || 1) * 60));
          return [`DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + mins * 60_000))}`];
        })()
      : j.date
        ? (() => {
            const d = j.date.replace(/-/g, "");
            const next = new Date(j.date + "T00:00:00Z");
            next.setUTCDate(next.getUTCDate() + 1);
            return [`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${next.toISOString().slice(0, 10).replace(/-/g, "")}`];
          })()
        : [`DTSTART;VALUE=DATE:${stamp(new Date()).slice(0, 8)}`];
  const org = j.orgs?.name ?? "Air Ledger";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Air Ledger//Job invites//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${method}`,
    "BEGIN:VEVENT",
    `UID:${j.id}@airledger.co.uk`,
    `SEQUENCE:${seq}`,
    `DTSTAMP:${stamp(new Date())}`,
    ...when,
    `SUMMARY:${esc(summary)}`,
    `LOCATION:${esc(where)}`,
    `DESCRIPTION:${esc(description)}`,
    `URL:${appUrl}/#/job/${j.id}`,
    `ORGANIZER;CN=${esc(org)}:mailto:${from}`,
    `ATTENDEE;CN=${esc(j.people?.name || to)};ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;RSVP=FALSE:mailto:${to}`,
    `STATUS:${method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`,
    "TRANSP:OPAQUE",
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .map(fold)
    .join("\r\n");
}
