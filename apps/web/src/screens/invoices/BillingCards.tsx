// Billing on other screens: a job's invoice, and a client's service plan. Owners only.
import { formatMoney } from "@airledger/domain";
import { useState, type FormEvent } from "react";
import { readForm, Text } from "../../fields";
import { Icon } from "../../icons";
import { totals } from "../../billing";
import { type InvoicesApi } from "../../data/invoices";
import type { JobRow, JobsApi } from "../../data/jobs";
import { ErrorLine, useAction } from "../../useAction";
import { go } from "../../nav";
import { todayIso } from "../../dates";
import { useLoad } from "../../useLoad";

/** The job's invoice, "covered by plan" with Invoice anyway, a quote for installs. */
export function JobBillingCard(p: { invoices: InvoicesApi; jobs: JobsApi; job: JobRow }) {
  const j = p.job;
  const data = useLoad(async () => {
    const [inv, quote] = await Promise.all([p.invoices.jobInvoice(j.id), p.invoices.quote(j.id)]);
    return { inv, quote };
  }, [p.invoices, j.id, j.billing]);
  const act = useAction();
  const install = j.type === "Installation" || j.type === "Commissioning";
  if (!data.value) return data.error ? <ErrorLine error={data.error} /> : null;
  const { inv, quote } = data.value;
  const draft = (ignorePlan: boolean) =>
    void act.run(async () => {
      const id = await p.invoices.draftJob(j, (id) => p.jobs.record(id), todayIso(), {
        pricing: await p.invoices.pricing(),
        auto: false,
        ignorePlan,
      });
      if (!id) throw new Error("Nothing on this job has a price yet. Set your prices first.");
      go(`#/invoice/${id}`);
    });
  return (
    <section className="card">
      <h2>Invoice</h2>
      <ErrorLine error={act.error || data.error} />
      {inv ? (
        <a className="item" href={`#/invoice/${inv.id}`}>
          <span className="main">
            <span className="t">
              Invoice {inv.number} · {formatMoney(totals(inv).gross)}
            </span>
            <span className="m">{inv.status === "exported" ? "Exported" : "Draft, waiting to export"}</span>
          </span>
          <Icon name="chevron" size={18} />
        </a>
      ) : j.billing === "plan" ? (
        <div className="row spread">
          <span className="note">Covered by the client's service plan.</span>
          <button className="btn" disabled={act.busy} onClick={() => draft(true)}>
            Invoice anyway
          </button>
        </div>
      ) : j.status === "completed" && j.billing !== "pending" ? (
        // Its invoice was deleted, or it was brought in already finished: it isn't drafted again by itself.
        <div className="row spread">
          <span className="note">No invoice for this job.</span>
          <button className="btn" disabled={act.busy} onClick={() => draft(false)}>
            Draft an invoice
          </button>
        </div>
      ) : j.status === "completed" ? (
        <p className="note">
          Waiting to be invoiced. It's drafted when you next open <a href="#/invoices">Invoices</a>.
        </p>
      ) : (
        <p className="note">Drafted automatically when the job is completed.</p>
      )}
      {install && !inv && (
        <form
          className="row"
          aria-label="Quote"
          onSubmit={(e) => {
            e.preventDefault();
            const f = readForm(e.currentTarget);
            void act.run(async () => (await p.invoices.saveQuote(j.id, f.num("quote")), data.reload()));
          }}
        >
          <Text name="quote" label="Quoted price (£, before VAT)" type="number" value={quote ?? ""} />
          <button className="btn" type="submit" disabled={act.busy}>
            Save quote
          </button>
        </form>
      )}
    </section>
  );
}

export function ClientBillingCard(p: { invoices: InvoicesApi; clientId: string }) {
  const data = useLoad(() => p.invoices.clientBilling(p.clientId), [p.invoices, p.clientId]);
  const [saved, setSaved] = useState(false);
  const act = useAction();
  if (data.value === undefined) return data.error ? <ErrorLine error={data.error} /> : null;
  const b = data.value;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    setSaved(false);
    void act.run(async () => {
      const how = f.text("plan_billing");
      await p.invoices.saveClientBilling({
        client_id: p.clientId,
        plan_price: f.num("plan_price"),
        plan_billing: how === "visit" || how === "separate" ? how : null,
        accounts_name: f.text("accounts_name"),
        sage_ref: f.text("sage_ref"),
      });
      setSaved(true);
    });
  }
  return (
    <form className="card form" onSubmit={submit} aria-label="Billing">
      <h2>Billing</h2>
      <p className="note">Only owners see this.</p>
      <ErrorLine error={act.error || data.error} />
      <div className="grid2">
        <Text
          name="plan_price"
          label="Service plan price per visit (£)"
          type="number"
          value={b?.plan_price ?? ""}
        />
        <label>
          How the plan is paid
          <select name="plan_billing" defaultValue={b?.plan_billing ?? ""}>
            <option value="">Work it out (per visit if there's a price)</option>
            <option value="visit">Invoice the plan price at each service</option>
            <option value="separate">Paid separately (don't invoice plan visits)</option>
          </select>
        </label>
        <Text
          name="accounts_name"
          label="Name in your accounts (if different)"
          value={b?.accounts_name ?? ""}
        />
        <Text name="sage_ref" label="Sage account reference" value={b?.sage_ref ?? ""} />
      </div>
      <div className="row">
        <button className="btn pri" type="submit" disabled={act.busy}>
          Save
        </button>
        {saved && <span className="note">Saved.</span>}
      </div>
    </form>
  );
}
