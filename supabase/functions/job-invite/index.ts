// Puts a booked job straight into the engineer's own calendar by emailing them a calendar invite.
// Apple Calendar, Google Calendar and Outlook all add invites by themselves, so engineers set nothing up.
// The app calls this after a job is booked, changed, moved, cancelled or deleted, with { job: "<id>" }.
// The job is read with the caller's token, so row-level security means only the business's own team can
// trigger it. What was last sent is kept in job_invites (service key only), so:
//   - a change to the date, time, place or details sends an update (same UID, higher SEQUENCE);
//   - giving the job to someone else cancels it in the old engineer's calendar and invites the new one;
//   - cancelling or deleting the job removes it from the calendar;
//   - saving with nothing that shows in the calendar changed sends nothing.
// Secrets: RESEND_API_KEY (required), INVITE_FROM (optional, default jobs@airledger.co.uk).
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { adminClient, caller } from "../_shared/caller.ts";
import { EMAIL, sendEmail } from "../_shared/email.ts";
import { json, serve, UUID } from "../_shared/http.ts";
import { details, ics, type Job } from "./ics.ts";


type Sent = { job_id: string; email: string; sequence: number; fingerprint: string; cancelled: boolean };

const niceDate = (j: Job) =>
  j.date
    ? new Date(j.date + "T12:00:00Z").toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }) + (j.time ? ` ${j.time.slice(0, 5)}` : "")
    : "";

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (!Deno.env.get("RESEND_API_KEY")) return json({ error: "Email isn't set up yet (RESEND_API_KEY missing)" }, 503);
  const { sb, user } = await caller(req);
  if (!user) return json({ error: "Please sign in again" }, 401);

  const admin = adminClient();
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  const id = String(b.job ?? "");
  if (!UUID.test(id)) return json({ error: "Bad request" }, 400);

  // Through row-level security: fails unless the caller is in the job's business.
  const { data: job, error } = await sb
    .from("jobs")
    .select(
      "id, org_id, type, status, date, time, duration_hrs, notes, deleted_at, people(name, email), " +
        "systems(name, site_address, site_postcode, access_notes, clients(name, phone, contact_name)), orgs(name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error || !job) return json({ error: "Job not found" }, 404);
  const j = job as unknown as Job;

  const { data: settings } = await admin.from("org_settings").select("app_url").eq("org_id", j.org_id).maybeSingle();
  const appUrl = String(settings?.app_url || Deno.env.get("APP_URL") || "https://app.airledger.co.uk").replace(/\/+$/, "");
  const from = Deno.env.get("INVITE_FROM") ?? "jobs@airledger.co.uk";
  const org = j.orgs?.name ?? "Air Ledger";

  const { data: prev, error: prevError } = await admin.from("job_invites").select("*").eq("job_id", id).maybeSingle();
  if (prevError) throw prevError; // Without what was last sent, this could invite someone twice.
  const last = prev as Sent | null;
  const email = (j.people?.email ?? "").trim().toLowerCase();
  const wanted = !j.deleted_at && j.status !== "cancelled" && !!j.date && EMAIL.test(email);
  const fingerprint = JSON.stringify([j.date, j.time, j.duration_hrs, details(j, appUrl)]);

  async function send(method: "REQUEST" | "CANCEL", to: string, seq: number) {
    const body = ics(method, j, seq, to, from, appUrl);
    const { summary, where } = details(j, appUrl);
    const verb = method === "CANCEL" ? "Cancelled" : last && last.email === to && !last.cancelled ? "Changed" : "New job";
    await sendEmail({
      fromName: org,
      from,
      to: [to],
      replyTo: user!.email,
      subject: `${verb}: ${summary}${niceDate(j) ? ` · ${niceDate(j)}` : ""}`,
      text:
        (method === "CANCEL"
          ? "This job has been cancelled or moved to someone else, so it's been taken out of your calendar.\n\n"
          : "This job is in your calendar. If it changes, your calendar updates by itself.\n\n") +
        [summary, niceDate(j), where].filter(Boolean).join("\n") +
        `\n\n${appUrl}/#/job/${j.id}`,
      attachments: [
        {
          filename: method === "CANCEL" ? "cancel.ics" : "invite.ics",
          content: encodeBase64(new TextEncoder().encode(body)),
          content_type: `text/calendar; charset=utf-8; method=${method}`,
        },
      ],
    });
  }

  let seq = last?.sequence ?? 0;
  let state = last ? { email: last.email, cancelled: last.cancelled } : null;
  const sent: string[] = [];
  try {
    // Out of the old calendar: cancelled, deleted, unassigned, or given to someone else.
    if (last && !last.cancelled && (!wanted || last.email !== email)) {
      seq += 1;
      await send("CANCEL", last.email, seq);
      state = { email: last.email, cancelled: true };
      sent.push(`cancel ${last.email}`);
    }
    if (wanted && (!last || last.cancelled || last.email !== email || last.fingerprint !== fingerprint)) {
      seq += 1;
      await send("REQUEST", email, seq);
      state = { email, cancelled: false };
      sent.push(`invite ${email}`);
    }
  } catch (e) {
    console.error("Calendar invite not sent", id, e);
    return json({ error: "The calendar invite didn't send. Save the job again to retry." }, 502);
  } finally {
    // Whatever did go out is recorded, even when a second email failed.
    if (sent.length && state) {
      const saved = await admin.from("job_invites").upsert({
        job_id: id,
        org_id: j.org_id,
        ...state,
        sequence: seq,
        fingerprint,
        sent_at: new Date().toISOString(),
      });
      if (saved.error) console.error("Calendar invite sent but not recorded", id, saved.error);
    }
  }
  return json({ sent });
});
