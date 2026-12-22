// Sending email through Resend, for every function that does.
export const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

export interface Email {
  /** The name shown as the sender; the address is one of Air Ledger's own. */
  fromName: string;
  from: string;
  to: string[];
  cc?: string[];
  /** Left out unless it's an email address. */
  replyTo?: string | null;
  subject: string;
  text: string;
  attachments?: { filename: string; content: string; content_type?: string }[];
}

/** Sends it and returns Resend's id. Throws if it wasn't accepted, with Resend's reason for the log only. */
export async function sendEmail(m: Email): Promise<string> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY") ?? ""}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `${m.fromName.replace(/[<>"\r\n]/g, "")} <${m.from}>`,
      to: m.to,
      cc: m.cc?.length ? m.cc : undefined,
      reply_to: m.replyTo && EMAIL.test(m.replyTo) ? m.replyTo : undefined,
      subject: m.subject,
      text: m.text,
      attachments: m.attachments,
    }),
  });
  const out = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok) throw new Error(`Resend refused an email (${res.status}): ${out.message ?? "no reason given"}`);
  return out.id ?? "";
}
