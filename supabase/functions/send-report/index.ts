// Emails an issued service report to the client, with the office copied.
// Called by the app with the signed-in user's token. The report and its PDF are looked up with that token, so
// row-level security means people can only send their own business's issued reports, and only the PDF that
// report was issued with: the app names the report, never a file. Each email is counted and logged by the
// database with the service key (reserve_email), so a business can send at most DAILY_LIMIT a day, and the send
// is recorded in report_sends here, once it has gone, so the app can't log a sent email as failed.
// Secrets: RESEND_API_KEY (required), REPORT_FROM (optional, default reports@airledger.co.uk).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { body as readBody, json, serve, UUID } from "../_shared/http.ts";
import type { Database } from "../_shared/database.ts";

const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const clean = (s: unknown, max: number) => String(s ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, max);
/** Report and review emails a business can send a day, so a mistake or misuse can't harm the sending address. */
const DAILY_LIMIT = 200;

/** The short thank-you asking for a Google review. */
function reviewMessage(contact: string, business: string, link: string): string {
  return (
    `Hi ${contact || "there"},\n\n` +
    `Thank you for choosing ${business}. We hope you're happy with the work.\n\n` +
    `If you have a minute, a quick Google review would really help us:\n${link}\n\n` +
    `If anything isn't right, just reply to this email and we'll sort it out.\n\n` +
    `Thanks,\n${business}`
  );
}

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return json({ error: "Email isn't set up yet (RESEND_API_KEY missing)" }, 503);

  const url = Deno.env.get("SUPABASE_URL")!;
  const sb = createClient<Database>(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const admin = createClient<Database>(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return json({ error: "Please sign in again" }, 401);

  const b = await readBody(req);
  if (!b) return json({ error: "Bad request" }, 400);
  const reportId = String(b.reportId ?? "");
  if (!UUID.test(reportId)) return json({ error: "Bad request" }, 400);
  const to = (Array.isArray(b.to) ? b.to : []).map((x) => clean(x, 200)).filter(Boolean);
  const cc = (Array.isArray(b.cc) ? b.cc : []).map((x) => clean(x, 200)).filter(Boolean);
  if (!to.length || to.length + cc.length > 5 || ![...to, ...cc].every((e) => EMAIL.test(e)))
    return json({ error: "Check the email addresses" }, 400);

  // Read with the caller's token: row-level security only returns their own business's reports.
  const { data: rep } = await sb
    .from("service_reports")
    .select("id, org_id, job_id, files!service_reports_pdf_file_id_org_id_fkey(path), orgs(name)")
    .eq("id", reportId)
    .maybeSingle();
  const r = rep as { id: string; org_id: string; job_id: string; files: { path: string } | null; orgs: { name: string } | null } | null;
  if (!r?.files?.path || !r.orgs) return json({ error: "Report not found" }, 404);
  const { data: file, error } = await sb.storage.from("photos").download(r.files.path);
  if (error || !file) return json({ error: "Couldn't read the report" }, 403);

  const subject = clean(b.subject, 200) || "Your service report";
  const logged = await admin.rpc("reserve_email", {
    p_org: r.org_id, p_user: user.id, p_limit: DAILY_LIMIT, p_kind: "report", p_report: r.id,
    p_to: [...to, ...cc], p_subject: subject,
  });
  if (logged.error) {
    console.error("reserve_email", logged.error);
    return json({ error: "Couldn't send the email. Try again in a minute." }, 500);
  }
  const logId = logged.data as string | null;
  if (!logId) return json({ error: "That's the most emails for today. Try again tomorrow." }, 429);

  const business = clean(r.orgs.name, 80).replace(/[<>"]/g, "");
  const replyTo = clean(b.replyTo, 200);
  const from = Deno.env.get("REPORT_FROM") ?? "reports@airledger.co.uk";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `${business} <${from}>`,
      to, cc: cc.length ? cc : undefined,
      reply_to: EMAIL.test(replyTo) ? replyTo : undefined,
      subject,
      text: String(b.message ?? "").slice(0, 5000),
      attachments: [{ filename: clean(b.filename, 120).replace(/[^\w.-]/g, "-") || "service-report.pdf", content: encodeBase64(new Uint8Array(await file.arrayBuffer())) }],
    }),
  });
  const out = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok) {
    console.error("Resend refused a report email", res.status, out.message);
    await admin.from("email_log").delete().eq("id", logId);
    return json({ error: "The email service didn't take it. Check the addresses and try again." }, 502);
  }
  const marked = await admin.from("email_log").update({ sent: true, provider_id: out.id ?? "" }).eq("id", logId);
  if (marked.error) console.error("Report emailed but its log row wasn't updated", logId, marked.error);
  const sent = await admin
    .from("report_sends")
    .insert({ org_id: r.org_id, report_id: r.id, via: "email", sent_to: [...to, ...cc].join(", "), sent_by: user.id });
  if (sent.error) console.error("Report emailed but not recorded in report_sends", r.id, sent.error);

  // A signed-off job's report: the customer may also get a short Google review request (the database decides,
  // so each customer is asked at most once in the business's chosen months).
  let reviewAsked = false;
  const { data: ask } = await sb.rpc("claim_review_request", { p_job: r.job_id, p_email: to[0] });
  const review = (ask as { link: string; business: string; contact: string }[] | null)?.[0];
  if (review?.link) {
    const reviewBiz = clean(review.business, 80).replace(/[<>"]/g, "");
    const reviewLog = await admin.rpc("reserve_email", {
      p_org: r.org_id, p_user: user.id, p_limit: DAILY_LIMIT, p_kind: "review_request", p_report: r.id,
      p_to: [to[0]], p_subject: `Thank you from ${reviewBiz}`,
    });
    if (reviewLog.data) {
      const asked = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: `${reviewBiz} <${from}>`,
          to: [to[0]],
          reply_to: EMAIL.test(replyTo) ? replyTo : undefined,
          subject: `Thank you from ${reviewBiz}`,
          text: reviewMessage(clean(review.contact, 80), reviewBiz, review.link),
        }),
      }).catch(() => null);
      reviewAsked = !!asked?.ok;
      await admin.from("email_log").update({ sent: reviewAsked }).eq("id", reviewLog.data as string);
    }
  }
  return json({ id: out.id, sentBy: user.email, reviewAsked });
});
