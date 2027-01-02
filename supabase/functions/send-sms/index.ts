// Sends a text message to a customer: "on my way" from a job, or a service-due reminder.
// Called by the app with the signed-in user's token; the business and its settings are read with that token,
// so row-level security means people can only text for their own business. The daily limit is counted and the
// text logged by the database with the service key (reserve_sms), before Twilio is called, so it can't be
// got round from the browser; a text Twilio refuses is taken back out of the log.
// Secrets: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM (a Twilio number or messaging service id, used
// where a business hasn't set its own sender name or the destination doesn't allow names).
import { adminClient, caller } from "../_shared/caller.ts";
import { json, serve, UUID } from "../_shared/http.ts";
import { toMobile } from "../_shared/phone.ts";

const clean = (s: unknown, max: number) => String(s ?? "").trim().slice(0, max);
/** A business can send this many texts a day, so a mistake can't run up a bill. */
const DAILY_LIMIT = 300;

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID"), token = Deno.env.get("TWILIO_AUTH_TOKEN");
  const fallbackFrom = Deno.env.get("TWILIO_FROM") ?? "";
  if (!sid || !token || !fallbackFrom)
    return json({ error: "Text messages aren't set up yet. Use Open Messages for now." }, 503);

  const { sb, user } = await caller(req);
  if (!user) return json({ error: "Please sign in again" }, 401);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const orgId = String(b.orgId ?? "");
  const to = toMobile(clean(b.to, 40));
  const body = clean(b.message, 612);
  const kind = ["on_the_way", "service_due"].includes(String(b.kind)) ? String(b.kind) : "other";
  const id = (k: string) => (UUID.test(String(b[k] ?? "")) ? String(b[k]) : null);
  if (!UUID.test(orgId)) return json({ error: "Bad request" }, 400);
  if (!to) return json({ error: "That isn't a mobile number that can get texts" }, 400);
  if (!body) return json({ error: "The message is empty" }, 400);

  const { data: org } = await sb.from("orgs").select("name").eq("id", orgId).maybeSingle();
  if (!org) return json({ error: "Business not found" }, 403);
  const admin = adminClient();
  // A subcontractor texts only "on my way", only for a job sent to them, only to that job's customer (Codex review).
  const { data: member } = await admin.from("members").select("role").eq("org_id", orgId).eq("user_id", user.id).maybeSingle();
  if (member?.role === "sub") {
    const jobId = id("jobId");
    const { data: job } = jobId
      ? await admin
          .from("jobs")
          .select("org_id, engineer_id, people(user_id), systems(clients(id, phone))")
          .eq("id", jobId)
          .maybeSingle()
      : { data: null };
    const j = job as unknown as
      | { org_id: string; people: { user_id: string | null } | null; systems: { clients: { id: string; phone: string } | null } | null }
      | null;
    const phone = toMobile(j?.systems?.clients?.phone ?? "");
    if (kind !== "on_the_way" || !j || j.org_id !== orgId || j.people?.user_id !== user.id || !phone || phone !== to)
      return json({ error: "Subcontractors can only send the on-my-way text to the customer of a job sent to them." }, 403);
  }
  const reserved = await admin.rpc("reserve_sms", {
    p_org: orgId, p_user: user.id, p_limit: DAILY_LIMIT, p_client: id("clientId"), p_job: id("jobId"),
    p_system: id("systemId"), p_kind: kind, p_to: to, p_body: body,
  });
  if (reserved.error) {
    console.error("reserve_sms", reserved.error);
    return json({ error: "Couldn't send the text. Try again in a minute." }, 500);
  }
  const logId = reserved.data as string | null;
  if (!logId) return json({ error: "That's the most texts for today. Try again tomorrow." }, 429);
  const { data: settings } = await sb.from("org_settings").select("sms_sender").eq("org_id", orgId).maybeSingle();
  // Sender names work in the UK and many countries, not in the US or Canada.
  const name = settings?.sms_sender ?? "";
  const from = name && !to.startsWith("+1") ? name : fallbackFrom;

  const form = new URLSearchParams({ To: to, Body: body });
  form.set(from.startsWith("MG") ? "MessagingServiceSid" : "From", from);
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${sid}:${token}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const out = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
  if (!res.ok) {
    console.error("Twilio refused a text", res.status, out.message);
    const undo = await admin.from("sms_log").delete().eq("id", logId);
    if (undo.error) console.error("Couldn't take the unsent text out of the log", undo.error);
    return json({ error: "The text service didn't take it. Check the number and try again." }, 502);
  }
  const done = await admin.from("sms_log").update({ sent: true, provider_id: out.sid ?? "" }).eq("id", logId);
  if (done.error) console.error("Text sent but its log row wasn't updated", logId, done.error);
  return json({ id: out.sid, to });
});
