import { formatDate } from "@airledger/domain";
// Signing off a completed job, which makes its service report.
import { useRef, useState, type FormEvent } from "react";
import type { Business } from "../../api";
import type { Assets } from "../../data/assets";
import { Area, readForm, Text } from "../../fields";
import type { PersonRow } from "../../data/team";
import type { JobsApi } from "../../data/jobs";
import { latest, reportFileName, type ReportsApi } from "../../reports";
import { Loading, PageHead } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import { go } from "../../nav";
import { useLoad } from "../../useLoad";
import { type ReportCtx, buildAndIssue } from "../../issueReport";
import { type Pad, SignaturePad } from "./SignaturePad";
import { draft } from "../../reportEmail";

// Older versions remembered the last certificate number typed on the phone, which could put someone else's
// number (even from another business) on a report. It's no longer used, and is cleared.
const OLD_CERT_KEY = "airledger.engineerCert";
function forgetOldCert() {
  try {
    localStorage.removeItem(OLD_CERT_KEY);
  } catch {
    // Nothing to clear.
  }
}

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
    forgetOldCert();
    const [signoff, me, client, previous, settings, team] = await Promise.all([
      p.reports.signoff(j.id),
      p.jobs.me(),
      p.assets.client(ctx.system.client_id),
      p.reports.reports(j.id),
      p.reports.settings(),
      p.jobs.people().catch((): PersonRow[] => []),
    ]);
    return { signoff, me, client, previous, settings, team };
  }, [p.reports, j.id]);
  const engineerPad = useRef<Pad | null>(null);
  const customerPad = useRef<Pad | null>(null);
  const [absent, setAbsent] = useState(false);
  const [keep, setKeep] = useState(true);
  const { busy, error, run } = useAction();
  const [step, setStep] = useState("");
  const [picked, setPicked] = useState<string | null>(null);

  if (!data.value) return data.error ? <ErrorLine error={data.error} /> : <Loading />;
  const { signoff: prev, me, client, previous, settings, team } = data.value;
  // The engineer who did the job: the report names them, with their own certificate (Codex review must-fix 4).
  const people = team.filter((x) => x.active || x.id === j.engineer_id || x.id === prev?.engineer_person_id);
  const engineerId =
    picked ??
    prev?.engineer_person_id ??
    j.engineer_id ??
    (people.some((x) => x.id === me?.id) ? me?.id : null) ??
    "";
  const engineer = people.find((x) => x.id === engineerId) ?? null;
  const onFile = engineer?.fgas_cert.trim() ?? "";
  const someoneElse = !!engineer && !!me && engineer.id !== me.id;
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
      const cert = engineer ? onFile || f.text("engineer_cert") : f.text("engineer_cert");
      const email = f.text("client_email").toLowerCase();
      const row = {
        job_id: j.id,
        engineer_person_id: engineer?.id ?? null,
        engineer_name: engineer ? engineer.name : f.text("engineer_name"),
        engineer_cert: cert,
        engineer_signature_file_id: engineerSig,
        customer_name: f.text("customer_name"),
        client_email: email,
        customer_absent: customerAbsent,
        absent_note: customerAbsent ? (reuse ? prev.absent_note : f.text("absent_note")) : "",
        customer_signature_file_id: customerAbsent ? null : customerSig,
      };
      await p.reports.saveSignoff(row);
      // A certificate typed for someone with none on file goes on their details, so it's there next time.
      if (engineer && !onFile && cert) {
        await p.jobs.savePerson({ ...engineer, fgas_cert: cert }).catch(() => undefined);
      }
      await p.reports.keepClientEmail(client, email);
      // The report uses what the database saved: it puts the engineer's own name and certificate on, whatever
      // this phone sent.
      const saved = (await p.reports.signoff(j.id)) ?? { ...row, signed_at: new Date().toISOString() };
      setStep("Making the report…");
      const report = await buildAndIssue({
        reports: p.reports,
        assets: p.assets,
        business: p.business,
        ctx,
        client,
        signoff: saved,
        previous,
      });
      const to = email || client?.email || "";
      if (settings.auto_email_reports && to) {
        setStep("Emailing it…");
        try {
          const d = draft(p.business.name, ctx, client, report, saved.engineer_name);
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
      <SigningFor ctx={ctx} engineer={engineer?.name || prev?.engineer_name || j.engineer} />
      <form className="card form narrowform signoff" onSubmit={submit} aria-label="Sign off">
        <ErrorLine error={error} />
        <div className="grid2">
          {people.length ? (
            <label className="field">
              <span>Engineer who did the job</span>
              <select
                name="engineer_person"
                value={engineerId}
                required
                onChange={(e) => setPicked(e.currentTarget.value)}
              >
                <option value="" disabled>
                  Choose…
                </option>
                {people.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                    {x.sub && x.company ? ` (${x.company})` : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <Text name="engineer_name" label="Engineer" value={prev?.engineer_name || j.engineer} required />
          )}
          {engineer && onFile ? (
            <label className="field">
              <span>Their F-gas certificate number</span>
              <input value={onFile} readOnly aria-readonly="true" />
            </label>
          ) : (
            <Text
              key={engineerId}
              name="engineer_cert"
              label={
                engineer
                  ? `${engineer.name}'s F-gas certificate number (none on file yet; it's saved to their details)`
                  : "Engineer's F-gas certificate number"
              }
              value={engineer ? "" : (prev?.engineer_cert ?? "")}
            />
          )}
          <Text name="customer_name" label="Customer's name" value={prev?.customer_name ?? ""} />
          <Text
            name="client_email"
            label="Send the report to"
            type="email"
            value={prev?.client_email || client?.email || ""}
          />
        </div>
        {someoneElse && !(canKeep && keep) && (
          <p className="banner warn" role="note">
            You're signed in as {me?.name || "someone else"}. The report names {engineer?.name} as the
            engineer, so only use the engineer's box if {engineer?.name} signs it.
          </p>
        )}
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

const kg = (n: number | null | undefined) => (n ? `${Number(n)} kg` : "none");

/**
 * What the customer is signing for, in front of them before they sign (Codex review): the visit, the work done,
 * the gas put in or taken out, the leak check result and the parts used.
 */
function SigningFor({ ctx, engineer }: { ctx: ReportCtx; engineer: string }) {
  const j = ctx.job;
  const r = ctx.record;
  const gas = ctx.system.refrigerant ? ` (${ctx.system.refrigerant})` : "";
  const work = (r.report?.text ?? j.completion_notes ?? "").trim();
  const checked = ctx.units.filter((u) => r.checks.some((c) => c.unit_id === u.id));
  const lc = r.leak;
  const cm = r.commissioning;
  return (
    <section className="card narrowform signing-for" aria-label="What you're signing for">
      <h2>What you're signing for</h2>
      <dl className="facts">
        <dt>Visit</dt>
        <dd>
          {j.type}
          {j.date ? `, ${formatDate(j.date)}` : ""}
          {engineer ? `, by ${engineer}` : ""}
        </dd>
        <dt>Work done</dt>
        <dd className="pre">{work || "Nothing written"}</dd>
        {checked.length > 0 && (
          <>
            <dt>Units checked</dt>
            <dd>
              {checked
                .map((u) => u.location || u.model || u.sticker_code || `Asset ${u.asset_no}`)
                .join(", ")}
            </dd>
          </>
        )}
        {lc && (
          <>
            <dt>Leak check</dt>
            <dd>
              {lc.performed
                ? `${lc.result === "fail" ? "Leak found" : lc.result === "pass" ? "No leak found" : "Carried out"}${lc.method ? ` (${lc.method})` : ""}`
                : "Not carried out"}
            </dd>
            <dt>Refrigerant{gas}</dt>
            <dd>
              Added {kg(lc.added_kg)}, recovered {kg(lc.recovered_kg)}
            </dd>
          </>
        )}
        {cm && (
          <>
            <dt>Pressure test</dt>
            <dd>
              {cm.pressure_bar != null
                ? `${cm.pressure_bar} bar, ${cm.pressure_held === false ? "did not hold" : "held"}`
                : "Not recorded"}
            </dd>
            <dt>Refrigerant added{gas}</dt>
            <dd>{kg(cm.added_kg)}</dd>
          </>
        )}
        {r.used.length > 0 && (
          <>
            <dt>Parts used</dt>
            <dd>{r.used.map((x) => `${x.name} × ${x.qty}`).join(", ")}</dd>
          </>
        )}
      </dl>
    </section>
  );
}
