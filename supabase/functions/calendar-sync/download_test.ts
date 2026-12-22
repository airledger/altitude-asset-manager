import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { CalendarProblem, download } from "./download.ts";

const CAL = "BEGIN:VCALENDAR\r\nEND:VCALENDAR";
/** Answers each address from a list, and notes which were asked for. */
function site(pages: Record<string, () => Response>) {
  const asked: string[] = [];
  const get = ((u: URL) => {
    asked.push(String(u));
    return Promise.resolve(pages[String(u)]!());
  }) as unknown as typeof fetch;
  return { get, asked };
}
const to = (location: string) => () => new Response(null, { status: 302, headers: { location } });
const START = "https://calendar.google.com/a.ics";

Deno.test("follows a redirect within the calendar services", async () => {
  const s = site({ [START]: to("/b.ics"), "https://calendar.google.com/b.ics": () => new Response(CAL) });
  assertEquals(await download(START, s.get), CAL);
});

Deno.test("never asks another site, even on the way to a calendar service", async () => {
  const s = site({ [START]: to("https://169.254.169.254/latest") });
  await assertRejects(() => download(START, s.get), CalendarProblem, "somewhere else");
  assertEquals(s.asked, [START]);
  await assertRejects(() => download("http://calendar.google.com/a", s.get), CalendarProblem);
});

Deno.test("gives up on a redirect loop", async () => {
  await assertRejects(() => download(START, site({ [START]: to(START) }).get), CalendarProblem, "somewhere else");
});

Deno.test("stops reading a calendar that's too big", async () => {
  let pulled = 0;
  const endless = () =>
    new Response(new ReadableStream({ pull: (c) => (pulled++, c.enqueue(new Uint8Array(1_000_000))) }));
  await assertRejects(() => download(START, site({ [START]: endless }).get), CalendarProblem, "too big");
  assertEquals(pulled < 10, true);
});
