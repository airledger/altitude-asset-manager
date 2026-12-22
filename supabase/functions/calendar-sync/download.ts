// Fetching someone's calendar file: only from the calendar services we know, at every step of the way, and never
// more than a sensible size.

/** A reason that can be shown to the person whose calendar it is. */
export class CalendarProblem extends Error {}

/** Same list as the database check: only these are ever fetched. */
const HOSTS = /^(calendar\.google\.com|outlook\.office365\.com|outlook\.live\.com|outlook\.office\.com|p[0-9]+-caldav\.icloud\.com|p[0-9]+-calendars\.icloud\.com)$/;
const MAX_BYTES = 5_000_000;
const MAX_HOPS = 3;

const allowed = (u: URL) => u.protocol === "https:" && HOSTS.test(u.hostname) && !u.port;

export async function download(url: string, get: typeof fetch = fetch): Promise<string> {
  let at = new URL(url);
  if (!allowed(at)) throw new CalendarProblem("That isn't a calendar address we can read");
  const signal = AbortSignal.timeout(15_000);
  for (let hop = 0; ; hop++) {
    const res = await get(at, { redirect: "manual", signal });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (next) {
      await res.body?.cancel();
      at = new URL(next, at);
      if (!allowed(at) || hop >= MAX_HOPS) throw new CalendarProblem("The calendar sent us somewhere else");
      continue;
    }
    if ([401, 403, 404].includes(res.status)) {
      await res.body?.cancel();
      throw new CalendarProblem("The calendar address no longer works. Copy it again from your calendar app.");
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new CalendarProblem(`The calendar service didn't answer (${res.status})`);
    }
    const text = await read(res);
    if (!text.includes("BEGIN:VCALENDAR"))
      throw new CalendarProblem("That address doesn't give a calendar. Use the private iCal / ICS address.");
    return text;
  }
}

/** The reply as text, stopping as soon as it's too big rather than after taking it all in. */
async function read(res: Response): Promise<string> {
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) throw new CalendarProblem("That calendar is too big to read");
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
