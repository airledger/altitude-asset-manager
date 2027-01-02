// An owner's plan and billing page (#/plan), with the Direct Debit step.
import { useState } from "react";
import { isNative } from "../../native";
import {
  DD_LABEL,
  FEATURES,
  STATUS_LABEL,
  lostFeatures,
  planFeatures,
  planState,
  price,
  priceText,
  type Founding,
  type OrgPlan,
  type Plan,
  type PlansApi,
  type PlatformSettings,
} from "../../plans";
import { Loading, PageHead } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import { todayIso } from "../../dates";
import { useLoad } from "../../useLoad";
import { formatDate } from "@airledger/domain";

/** Owners: the plan, the price, who the invoices go to, and the Direct Debit. */
export function PlanPage({
  plans,
  orgId,
  businessName,
}: {
  plans: PlansApi;
  orgId: string;
  businessName: string;
}) {
  const data = useLoad(
    () =>
      Promise.all([
        plans.plans(),
        plans.mine(orgId),
        plans.settings(),
        plans.founding(orgId).catch(() => null),
      ]),
    [plans, orgId],
  );
  const [list, mine, settings, founding] = data.value ?? [];
  // App Store and Google Play rules: the phone apps don't sell plans or link to paying, they only show the plan.
  if (isNative())
    return (
      <>
        <PageHead
          back={{ href: "#/business", label: "Business" }}
          title="Plan and billing"
          sub={businessName}
        />
        <ErrorLine error={data.error} />
        {!data.value ? (
          <Loading />
        ) : mine ? (
          <section className="card">
            <p>
              <b>{mine.status === "free" ? "Free" : list?.find((x) => x.code === mine.plan)?.name}</b> ·{" "}
              {STATUS_LABEL[mine.status]}
              {mine.status === "trial" && ` until ${formatDate(mine.trial_ends)}`}
            </p>
            <p className="note">Your plan is managed on the Air Ledger website.</p>
          </section>
        ) : null}
      </>
    );
  return (
    <>
      <PageHead
        back={{ href: "#/business", label: "Business" }}
        title="Plan and billing"
        sub={businessName}
      />
      <ErrorLine error={data.error} />
      {!data.value || !list || !settings ? (
        <Loading />
      ) : !mine ? (
        <p className="banner">This business doesn't have a plan yet. Contact Air Ledger.</p>
      ) : (
        <PlanForm
          plans={plans}
          orgId={orgId}
          list={list}
          mine={mine}
          settings={settings}
          founding={founding ?? null}
          reload={data.reload}
        />
      )}
    </>
  );
}

function PlanForm(p: {
  plans: PlansApi;
  orgId: string;
  list: Plan[];
  mine: OrgPlan;
  settings: PlatformSettings;
  founding: Founding | null;
  reload: () => void;
}) {
  const { mine, founding: fo } = p;
  const [plan, setPlan] = useState(mine.plan);
  const [billing, setBilling] = useState(mine.billing);
  const [extra, setExtra] = useState(mine.extra_engineers);
  const [name, setName] = useState(mine.billing_name);
  const [email, setEmail] = useState(mine.billing_email);
  const act = useAction();
  const today = todayIso();
  const s = planState(mine, today);
  const current = p.list.find((x) => x.code === mine.plan);
  const picked = p.list.find((x) => x.code === plan);
  const free = mine.status === "free";
  const chosen = !!mine.chosen_at;
  const lost = current && picked ? lostFeatures(current, picked) : [];
  // The founding offer: held, or still open with places left.
  const held = !!fo?.place;
  const offered = !!fo && (held || (fo.open && fo.places_left > 0));
  const foundingPlan = fo ? p.list.find((x) => x.code === fo.plan) : undefined;
  const foundingFor = (code: string, b: "monthly" | "yearly") =>
    offered && fo?.plan === code && b === "monthly";
  const total = (x: Plan) =>
    foundingFor(x.code, billing) && fo ? fo.monthly + extra * x.extra_engineer : price(x, billing, extra);
  const changed =
    !chosen ||
    plan !== mine.plan ||
    billing !== mine.billing ||
    extra !== mine.extra_engineers ||
    name !== mine.billing_name ||
    email !== mine.billing_email;
  return (
    <>
      <section className="card">
        <h2>Your plan</h2>
        <p>
          <b>{free ? "Free" : current?.name}</b> · {STATUS_LABEL[mine.status]}
          {mine.status === "trial" && ` until ${formatDate(mine.trial_ends)}`}
          {chosen &&
            !free &&
            current &&
            ` · ${priceText(held && fo?.amount_now != null ? fo.amount_now : price(current, mine.billing, mine.extra_engineers), mine.billing)}`}
        </p>
        {!free && fo && held && (
          <p className="banner ok" role="note">
            You have founding place {fo.place} of {fo.places}. {foundingPlan?.name ?? "Your plan"} is £
            {fo.monthly} a month for your first {fo.months} months of paying
            {fo.ends ? ` (until ${formatDate(fo.ends)})` : ""}, then the normal price
            {foundingPlan ? `, ${priceText(foundingPlan.monthly, "monthly")}` : ""}. Your free trial comes
            first. The founding price is for {foundingPlan?.name ?? "that plan"} paid monthly.
          </p>
        )}
        {!free && fo && !held && offered && (
          <p className="banner" role="note">
            Founding offer: {foundingPlan?.name ?? fo.plan} at £{fo.monthly} a month for your first{" "}
            {fo.months} months of paying, then{" "}
            {foundingPlan ? priceText(foundingPlan.monthly, "monthly") : "the normal price"}. {fo.places_left}{" "}
            of {fo.places} places left. Choose {foundingPlan?.name ?? "it"}, paid monthly, to take one.
          </p>
        )}
        {s.message && <p className={`banner${s.live ? "" : " bad"}`}>{s.message}</p>}
        {free && <p className="note">Air Ledger doesn't charge this business.</p>}
        {!free && mine.status === "trial" && !chosen && (
          <p className="note">
            Your trial includes everything. Choose the plan you want before it ends; you aren't charged until
            then. Once you choose, the rest of the trial has what that plan includes.
          </p>
        )}
      </section>
      {!free && (
        <>
          <section className="card" aria-label="Choose a plan">
            <div className="row spread">
              <h2>{chosen ? "Change plan" : "Choose a plan"}</h2>
              <div className="chips" role="radiogroup" aria-label="Pay">
                {(["monthly", "yearly"] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    role="radio"
                    aria-checked={billing === b}
                    className="chip"
                    onClick={() => setBilling(b)}
                  >
                    {b === "monthly" ? "Monthly" : "Yearly (2 months free)"}
                  </button>
                ))}
              </div>
            </div>
            <div className="plans">
              {p.list
                .filter((x) => x.active || x.code === mine.plan)
                .map((x) => (
                  <label key={x.code} className={`plancard${plan === x.code ? " on" : ""}`}>
                    <input
                      type="radio"
                      name="plan"
                      value={x.code}
                      checked={plan === x.code}
                      onChange={() => setPlan(x.code)}
                    />
                    <b>{x.name}</b>
                    <span className="price">
                      {foundingFor(x.code, billing) && fo ? (
                        <>
                          {priceText(fo.monthly, "monthly")}{" "}
                          <span className="note">
                            for {fo.months} months, then {priceText(x.monthly, "monthly")}
                          </span>
                        </>
                      ) : (
                        priceText(billing === "yearly" ? x.yearly : x.monthly, billing)
                      )}
                    </span>
                    <span className="note">{x.blurb}</span>
                    <span className="note">
                      {x.engineers} engineers ·{" "}
                      {x.assets ? `${x.assets.toLocaleString("en-GB")} assets` : "unlimited assets"}
                    </span>
                    {planFeatures(x).map((f) => (
                      <span className="note" key={f}>
                        ✓ {FEATURES[f].name}
                      </span>
                    ))}
                  </label>
                ))}
            </div>
            {lost.length > 0 && picked && (
              <div className="banner" role="status">
                <p>{picked.name} doesn't include everything you have now. Nothing is deleted, but:</p>
                <ul>
                  {lost.map((f) => (
                    <li key={f}>{FEATURES[f].kept}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="form">
              <div className="grid2">
                <label>
                  Extra engineers ({picked ? `£${picked.extra_engineer} a month each` : ""})
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={extra}
                    onChange={(e) => setExtra(Math.max(0, Math.round(Number(e.currentTarget.value) || 0)))}
                  />
                </label>
                <span />
                <label>
                  Name on the invoices
                  <input
                    value={name}
                    placeholder="Your company name"
                    onChange={(e) => setName(e.currentTarget.value)}
                  />
                </label>
                <label>
                  Email invoices to
                  <input type="email" value={email} onChange={(e) => setEmail(e.currentTarget.value)} />
                </label>
              </div>
              <p className="note">
                Subcontractors don't count as engineers. Owners do.{" "}
                {picked && `Total: ${priceText(total(picked), billing)}`}
                {picked && offered && fo?.plan === picked.code && billing === "yearly"
                  ? " The founding price is for paying monthly."
                  : ""}
                {p.settings.vat_registered ? " plus VAT." : "."}
              </p>
              <ErrorLine error={act.error} />
              <button
                type="button"
                className="btn pri"
                disabled={act.busy || !changed}
                onClick={() =>
                  void act.run(async () => {
                    await p.plans.choose(p.orgId, { plan, billing, extra, name, email });
                    p.reload();
                  })
                }
              >
                {chosen ? "Save changes" : `Choose ${picked?.name ?? "plan"}`}
              </button>
            </div>
          </section>
          {chosen && (
            <section className="card" aria-label="Direct Debit">
              <h2>Direct Debit</h2>
              <p>
                <b>{DD_LABEL[mine.dd_status]}</b>
                {mine.dd_ref && ` · reference ${mine.dd_ref}`}
              </p>
              {mine.dd_status !== "active" && mine.dd_status !== "requested" && (
                <>
                  <p className="note">
                    Air Ledger collects your plan by Direct Debit, through Adfin. You enter your bank details
                    on Adfin's secure page, never in Air Ledger, and you're covered by the Direct Debit
                    Guarantee.
                  </p>
                  {p.settings.dd_setup_url ? (
                    <>
                      <ol className="steps">
                        <li>
                          <a
                            className="btn pri"
                            href={p.settings.dd_setup_url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Set up the Direct Debit
                          </a>{" "}
                          <span className="note">opens Adfin's page in a new tab.</span>
                        </li>
                        <li>
                          When Adfin says it's done, come back and tell us, so we can look out for it:{" "}
                          <button
                            type="button"
                            className="btn"
                            disabled={act.busy}
                            onClick={() =>
                              void act.run(async () => {
                                await p.plans.ddRequested(p.orgId);
                                p.reload();
                              })
                            }
                          >
                            I've finished on Adfin's page
                          </button>
                        </li>
                      </ol>
                      <p className="note">
                        Nothing is taken until Air Ledger confirms the Direct Debit and your first payment is
                        due.
                      </p>
                    </>
                  ) : (
                    <p className="note">
                      The Direct Debit link isn't ready yet. Air Ledger will email it to you.
                    </p>
                  )}
                </>
              )}
            </section>
          )}
          {mine.status !== "cancelled" && (
            <section className="card dangerzone">
              <h2>Cancel</h2>
              <p className="note">
                You keep everything and can download it, but can't add new clients, installs, units or jobs.
                Choose a plan again whenever you like.
              </p>
              <button
                type="button"
                className="btn danger"
                disabled={act.busy}
                onClick={() =>
                  confirm("Cancel your Air Ledger plan?") &&
                  void act.run(async () => {
                    await p.plans.cancel(p.orgId);
                    p.reload();
                  })
                }
              >
                Cancel plan
              </button>
            </section>
          )}
        </>
      )}
    </>
  );
}
