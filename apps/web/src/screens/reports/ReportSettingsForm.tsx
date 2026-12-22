// The business's details as its reports print them.
import { useState, type FormEvent } from "react";
import { Check, readForm, Text } from "../../fields";
import type { ReportsApi } from "../../reports";
import { ErrorLine, useAction } from "../../useAction";
import { useLoad } from "../../useLoad";

/** Owner settings: the office copy and automatic emailing. */
export function ReportSettingsForm({ reports }: { reports: ReportsApi }) {
  const s = useLoad(() => reports.settings(), [reports]);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  if (!s.value) return <ErrorLine error={s.error} />;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    setSaved(false);
    void run(async () => {
      await reports.saveSettings({
        report_email: f.text("report_email").toLowerCase(),
        auto_email_reports: f.bool("auto_email_reports"),
        review_link: f.text("review_link"),
        review_requests: f.bool("review_requests"),
        review_gap_months: Math.min(36, Math.max(1, Math.round(f.num("review_gap_months") ?? 6))),
      });
      setSaved(true);
    });
  }
  return (
    <form className="card form" onSubmit={submit} aria-label="Service reports">
      <h2>Service reports</h2>
      <ErrorLine error={error} />
      <Text
        name="report_email"
        label="Office copy (Cc on every report)"
        type="email"
        value={s.value.report_email}
      />
      <Check
        name="auto_email_reports"
        label="Email the report to the customer as soon as the job is signed off"
        value={s.value.auto_email_reports}
      />
      <h3>Google reviews</h3>
      <Text
        name="review_link"
        label="Your Google review link (from your Business Profile: Ask for reviews)"
        type="url"
        value={s.value.review_link}
      />
      <Check
        name="review_requests"
        label="When a report is emailed, also ask the customer for a Google review"
        value={s.value.review_requests}
      />
      <Text
        name="review_gap_months"
        label="Ask the same customer at most once every (months)"
        type="number"
        value={s.value.review_gap_months}
      />
      <p className="note">
        Customers who've said no to reminders are never asked. The request is a short thank-you email with
        your link, sent just after the report.
      </p>
      <div className="row">
        <button className="btn pri" type="submit" disabled={busy}>
          Save
        </button>
        {saved && <span className="note">Saved.</span>}
      </div>
    </form>
  );
}
