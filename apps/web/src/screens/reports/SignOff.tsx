// Signing off a completed job, which makes its service report.
import { useRef, useState, type FormEvent } from "react";
import type { Business } from "../../api";
import type { Assets } from "../../data/assets";
import { Area, readForm, Text } from "../../fields";
import type { JobsApi } from "../../data/jobs";
import { latest, reportFileName, type ReportsApi } from "../../reports";
import { Loading, PageHead } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import { go } from "../../nav";
import { useLoad } from "../../useLoad";
import { type ReportCtx, buildAndIssue } from "../../issueReport";
import { type Pad, SignaturePad } from "./SignaturePad";
import { draft } from "../../reportEmail";

const CERT_KEY = "airledger.engineerCert";

const savedCert = () => {
  try {
    return localStorage.getItem(CERT_KEY) ?? "";
  } catch {
    return "";
  }
};

/** Sign-off: engineer and customer sign, then the report is made, stored and (if set up) emailed. */
export function SignOff(p: {
  assets: Assets;
  jobs: JobsApi;
  reports: ReportsApi;
  business: Business;
  ctx: ReportCtx;
}) {
  const { ctx } = p;
  const j = ctx.job;
  const data = useLoad(async () => {
    const [signoff, me, client, previous, settings] = await Promise.all([
      p.reports.signoff(j.id),
      p.jobs.me(),
      p.assets.client(ctx.system.client_id),
      p.reports.reports(j.id),
      p.reports.settings(),
    ]);
    return { signoff, me, client, previous, settings };
  }, [p.reports, j.id]);
  const engineerPad = useRef<Pad | null>(null);
  const customerPad = useRef<Pad | null>(null);
  const [absent, setAbsent] = useState(false);
  const [keep, setKeep] = useState(true);
  const { busy, error, run } = useAction();
  const [step, setStep] = useState("");

  if (!data.value) return data.error ? <ErrorLine error={data.error} /> : <Loading />;
  const { signoff: prev, me, client, previous, settings } = data.value;
  const reissue = previous.length > 0;
  const canKeep = reissue && !!prev;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    void run(async () => {
      const reuse = canKeep && keep && prev;
      const customerAbsent = reuse ? prev.customer_absent : absent;
      if (!reuse && engineerPad.current?.isEmpty() !== false)
        throw new Error("The engineer needs to sign in the box.");
      if (!reuse && !customerAbsent && customerPad.current?.isEmpty() !== false)
        throw new Error("Ask the customer to sign, or tick that they weren't available.");
      if (customerAbsent && !(reuse ? prev.absent_note : f.text("absent_note")))
        throw new Error("Say why the customer couldn't sign.");
      setStep("Saving signatures…");
      let engineerSig = reuse ? prev.engineer_signature_file_id : "";
      let customerSig = reuse ? prev.customer_signature_file_id : null;
      if (!reuse) {
        const e1 = await engineerPad.current?.png();
        if (!e1) throw new Error("Couldn't read the engineer's signature. Try signing again.");
        engineerSig = await p.reports.uploadSignature(e1);
        if (!customerAbsent) {
          const c1 = await customerPad.current?.png();
          if (!c1) throw new Error("Couldn't read the customer's signature. Try signing again.");
          customerSig = await p.reports.uploadSignature(c1);
        }
      }
      const cert = f.text("engineer_cert");
      try {
        localStorage.setItem(CERT_KEY, cert);
      } catch {
        // Remembering it is a convenience only.
      }
      const email = f.text("client_email").toLowerCase();
      const row = {
        job_id: j.id,
        engineer_name: f.text("engineer_name"),
        engineer_cert: cert,
        engineer_signature_file_id: engineerSig,
        customer_name: f.text("customer_name"),
        client_email: email,
        customer_absent: customerAbsent,
        absent_note: customerAbsent ? (reuse ? prev.absent_note : f.text("absent_note")) : "",
        customer_signature_file_id: customerAbsent ? null : customerSig,
      };
      await p.reports.saveSignoff(row);
      await p.reports.keepClientEmail(client, email);
      setStep("Making the report…");
      const report = await buildAndIssue({
        reports: p.reports,
        assets: p.assets,
        business: p.business,
        ctx,
        client,
        signoff: { ...row, signed_at: new Date().toISOString() },
        previous,
      });
      const to = email || client?.email || "";
      if (settings.auto_email_reports && to) {
        setStep("Emailing it…");
        try {
          const d = draft(p.business.name, ctx, client, report, row.engineer_name);
          const sent = await p.reports.email({
            report,
            filename: reportFileName(report, client?.name ?? ""),
            to: [to],
            cc: settings.report_email ? [settings.report_email] : [],
            subject: d.subject,
            message: d.message,
            replyTo: settings.email,
          });
          go(`#/job/${j.id}?sent=${encodeURIComponent(to)}${sent.reviewAsked ? "&review=1" : ""}`);
          return;
        } catch {
          // Fall through to the send screen, which shows the reason if it fails again.
        }
      }
      go(`#/job/${j.id}?do=send`);
    }).finally(() => setStep(""));
  }

  return (
    <>
      <PageHead
        back={{ href: `#/job/${j.id}`, label: j.type }}
        title={reissue ? `Re-issue report (revision ${(latest(previous)?.rev ?? 0) + 1})` : "Sign off"}
        sub={`${j.systems?.clients?.name ?? ""} · ${j.systems?.name ?? ""}`}
      />
      <form className="card form narrowform signoff" onSubmit={submit} aria-label="Sign off">
        <ErrorLine error={error} />
        <div className="grid2">
          <Text
            name="engineer_name"
            label="Engineer"
            value={prev?.engineer_name || me?.name || j.engineer}
            required
          />
          <Text
            name="engineer_cert"
            label="Engineer's F-gas certificate number"
            value={prev?.engineer_cert || me?.fgas_cert || savedCert()}
          />
          <Text name="customer_name" label="Customer's name" value={prev?.customer_name ?? ""} />
          <Text
            name="client_email"
            label="Send the report to"
            type="email"
            value={prev?.client_email || client?.email || ""}
          />
        </div>
        {canKeep && (
          <label className="check">
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.currentTarget.checked)} />
            Use the signatures from the last report
          </label>
        )}
        {!(canKeep && keep) && (
          <>
            <SignaturePad label="Engineer's signature" pad={(x) => (engineerPad.current = x)} />
            <label className="check">
              <input type="checkbox" checked={absent} onChange={(e) => setAbsent(e.currentTarget.checked)} />
              The customer wasn't available to sign
            </label>
            {absent ? (
              <Area name="absent_note" label="Why couldn't they sign?" value="" rows={2} />
            ) : (
              <SignaturePad label="Customer's signature" pad={(x) => (customerPad.current = x)} />
            )}
          </>
        )}
        <p className="note">
          The report is stored once and can't be changed. If the job is edited later, you can issue a new
          revision.
          {settings.auto_email_reports && " It's emailed to the customer as soon as it's made."}
        </p>
        <button className="btn pri" type="submit" disabled={busy}>
          {busy ? step || "Working…" : reissue ? "Re-issue report" : "Sign and make report"}
        </button>
      </form>
    </>
  );
}
