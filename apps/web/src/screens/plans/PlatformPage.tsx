// Air Ledger Ltd's own page (#/platform): every business, who to bill this month, and sign-up settings.
import { useState } from "react";
import {
  DD_LABEL,
  STATUS_LABEL,
  billFor,
  billingCsv,
  dueThisMonth,
  type OrgPlan,
  type Plan,
  type PlanStatus,
  type PlansApi,
  type PlatformBusiness,
  type PlatformSettings,
} from "../../plans";
import { Loading, PageHead } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import { todayIso } from "../../dates";
import { useLoad } from "../../useLoad";
import { download } from "../../files";
import { formatDate } from "@airledger/domain";

const STATUSES: PlanStatus[] = ["trial", "active", "past_due", "cancelled", "free"];

/** Air Ledger Ltd only: every business, this month's billing, and how sign-up works. */
export function PlatformPage({ plans }: { plans: PlansApi }) {
  const data = useLoad(async () => {
    if (!(await plans.isAdmin())) throw new Error("This page is only for Air Ledger's own team.");
    return Promise.all([plans.businesses(), plans.settings(), plans.plans()]);
  }, [plans]);
  const [rows, settings, list] = data.value ?? [];
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const [editing, setEditing] = useState<string | null>(null);
  const [invite, setInvite] = useState("");
  const act = useAction();
  const due = rows ? dueThisMonth(rows, month) : [];
  const total = due.reduce(
    (n, r) => n + billFor(r, r.status === "trial" ? r.trial_ends : `${month}-01`).amount,
    0,
  );
  const foundingTaken = (rows ?? []).filter((r) => r.founding_place != null).length;
  return (
    <>
      <PageHead
        back={{ href: "#/business", label: "Business" }}
        title="Air Ledger"
        sub="Every business, their plans and billing"
      />
      <ErrorLine error={data.error || act.error} />
      {!rows || !settings || !list ? (
        <Loading />
      ) : (
        <>
          <section className="card">
            <div className="row spread">
              <h2>Bill this month</h2>
              <label className="row">
                Month
                <input
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.currentTarget.value || month)}
                />
              </label>
            </div>
            <p>
              {due.length} business{due.length === 1 ? "" : "es"} · £{total.toFixed(2)}
              {settings.vat_registered ? " plus VAT" : ""}
            </p>
            <p className="note">
              Import the file into Xero (Business → Invoices → Import), approve the invoices, and Adfin
              collects them by Direct Debit. Paying businesses are included, and trials that end this month if
              they've chosen a plan and set up the Direct Debit. Change a trial to Active once it's paying, or
              it won't be billed the month after.
            </p>
            <button
              type="button"
              className="btn pri"
              disabled={!due.length}
              onClick={() =>
                download(
                  new Blob([billingCsv(due, month, settings.vat_registered)], { type: "text/csv" }),
                  `air-ledger-billing-${month}.csv`,
                )
              }
            >
              Download for Xero (CSV)
            </button>
          </section>
          <section className="card">
            <h2>Businesses ({rows.length})</h2>
            <ul className="list">
              {rows.map((r) => (
                <li key={r.org_id}>
                  {editing === r.org_id ? (
                    <EditBusiness
                      plans={plans}
                      row={r}
                      list={list}
                      done={() => {
                        setEditing(null);
                        data.reload();
                      }}
                    />
                  ) : (
                    <>
                      <div>
                        <b>{r.name}</b> · {STATUS_LABEL[r.status]}
                        {r.status === "trial" && ` to ${formatDate(r.trial_ends)}`}
                        <div className="note">
                          {r.plan_name} {r.billing} · £{Number(r.amount).toFixed(2)} · {r.engineers} engineers
                          {r.subcontractors ? `, ${r.subcontractors} subcontractors` : ""} · {r.assets} assets
                        </div>
                        {r.founding_place != null && (
                          <div className="note">
                            Founding place {r.founding_place}
                            {r.founding_amount != null && r.founding_ends
                              ? ` · £${Number(r.founding_amount).toFixed(2)} until ${formatDate(r.founding_ends)}${r.founding_starts ? "" : " (from when paying starts)"}, then £${Number(r.normal_amount).toFixed(2)}`
                              : " · not on the founding plan paid monthly, so the normal price applies"}
                          </div>
                        )}
                        <div className="note">
                          {[
                            r.owner_email,
                            r.billing_email &&
                              r.billing_email !== r.owner_email &&
                              `invoices to ${r.billing_email}`,
                            DD_LABEL[r.dd_status],
                            r.dd_ref,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </div>
                      <button type="button" className="btn" onClick={() => setEditing(r.org_id)}>
                        Change
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <PlatformSettingsForm
            plans={plans}
            settings={settings}
            list={list}
            foundingTaken={foundingTaken}
            saved={data.reload}
          />
          <section className="card form">
            <h2>Invite a new business</h2>
            {settings.require_invite ? (
              <p className="note">
                Sign-up is invite-only. Make a code for the business to enter when they sign up.
              </p>
            ) : (
              <p className="note">
                Anyone can sign up and start a trial. You can still make a code if you like.
              </p>
            )}
            <div className="row">
              <button
                type="button"
                className="btn"
                disabled={act.busy}
                onClick={() => void act.run(async () => setInvite(await plans.businessInvite("")))}
              >
                Make an invite code
              </button>
              {invite && (
                <input
                  readOnly
                  value={invite}
                  aria-label="New business invite code"
                  onFocus={(e) => e.currentTarget.select()}
                />
              )}
            </div>
          </section>
          <PlansEditor plans={plans} list={list} saved={data.reload} />
        </>
      )}
    </>
  );
}

function EditBusiness(p: { plans: PlansApi; row: PlatformBusiness; list: Plan[]; done: () => void }) {
  const r = p.row;
  const act = useAction();
  return (
    <form
      className="form"
      aria-label={`Change ${r.name}`}
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const g = (k: string) => String(f.get(k) ?? "");
        void act.run(async () => {
          const founding = f.get("founding") === "on";
          await p.plans.setPlan(r.org_id, {
            ...(founding !== (r.founding_place != null) ? { founding } : {}),
            status: g("status") as PlanStatus,
            plan: g("plan"),
            billing: g("billing") as "monthly" | "yearly",
            trial_ends: g("trial_ends"),
            extra_engineers: Number(g("extra_engineers")) || 0,
            dd_status: g("dd_status") as OrgPlan["dd_status"],
            dd_ref: g("dd_ref").trim(),
            paid_until: g("paid_until") || null,
          });
          p.done();
        });
      }}
    >
      <h3>{r.name}</h3>
      <div className="grid2">
        <label>
          Status
          <select name="status" defaultValue={r.status}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Plan
          <select name="plan" defaultValue={r.plan}>
            {p.list.map((x) => (
              <option key={x.code} value={x.code}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Pays
          <select name="billing" defaultValue={r.billing}>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </label>
        <label>
          Trial ends
          <input type="date" name="trial_ends" defaultValue={r.trial_ends} />
        </label>
        <label>
          Extra engineers
          <input type="number" name="extra_engineers" min={0} defaultValue={r.extra_engineers} />
        </label>
        <label>
          Yearly: paid up to
          <input type="date" name="paid_until" defaultValue={r.paid_until ?? ""} />
        </label>
        <label>
          Direct Debit
          <select name="dd_status" defaultValue={r.dd_status}>
            {Object.entries(DD_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          Adfin reference
          <input name="dd_ref" defaultValue={r.dd_ref} />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" name="founding" defaultChecked={r.founding_place != null} />
        Founding offer place{r.founding_place != null ? ` (number ${r.founding_place})` : ""}
      </label>
      <ErrorLine error={act.error} />
      <div className="row">
        <button className="btn pri" type="submit" disabled={act.busy}>
          Save
        </button>
        <button className="btn" type="button" onClick={p.done}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function PlatformSettingsForm(p: {
  plans: PlansApi;
  settings: PlatformSettings;
  list: Plan[];
  foundingTaken: number;
  saved: () => void;
}) {
  const [s, setS] = useState(p.settings);
  const act = useAction();
  return (
    <section className="card form">
      <h2>Sign-up and billing</h2>
      <label className="check">
        <input
          type="checkbox"
          checked={!s.require_invite}
          onChange={(e) => setS({ ...s, require_invite: !e.currentTarget.checked })}
        />
        Anyone can sign up and start a free trial (otherwise they need an invite code)
      </label>
      <div className="grid2">
        <label>
          Free trial (days)
          <input
            type="number"
            min={0}
            max={90}
            value={s.trial_days}
            onChange={(e) => setS({ ...s, trial_days: Math.round(Number(e.currentTarget.value) || 0) })}
          />
        </label>
        <label>
          Adfin Direct Debit sign-up link
          <input
            value={s.dd_setup_url}
            placeholder="https://…"
            onChange={(e) => setS({ ...s, dd_setup_url: e.currentTarget.value.trim() })}
          />
        </label>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={s.vat_registered}
          onChange={(e) => setS({ ...s, vat_registered: e.currentTarget.checked })}
        />
        Air Ledger Ltd charges VAT (prices shown plus VAT)
      </label>
      <h3>Founding offer</h3>
      <p className="note">
        {p.foundingTaken} of {s.founding_places} places taken. A business gets a place when it picks the{" "}
        {p.list.find((x) => x.code === s.founding_plan)?.name ?? s.founding_plan} plan paid monthly. Its
        founding months start when it starts paying (when the free trial ends), then the normal price applies
        by itself.
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={s.founding_open}
          onChange={(e) => setS({ ...s, founding_open: e.currentTarget.checked })}
        />
        Founding offer open to new businesses (places already given are kept if you close it)
      </label>
      <div className="grid2">
        <label>
          Plan
          <select
            value={s.founding_plan}
            onChange={(e) => setS({ ...s, founding_plan: e.currentTarget.value })}
          >
            {p.list.map((x) => (
              <option key={x.code} value={x.code}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Founding price (£ a month)
          <input
            type="number"
            min={0}
            step="0.01"
            value={s.founding_monthly}
            onChange={(e) => setS({ ...s, founding_monthly: Number(e.currentTarget.value) || 0 })}
          />
        </label>
        <label>
          For how many months
          <input
            type="number"
            min={1}
            max={60}
            value={s.founding_months}
            onChange={(e) => setS({ ...s, founding_months: Math.round(Number(e.currentTarget.value) || 1) })}
          />
        </label>
        <label>
          Places
          <input
            type="number"
            min={0}
            max={10000}
            value={s.founding_places}
            onChange={(e) => setS({ ...s, founding_places: Math.round(Number(e.currentTarget.value) || 0) })}
          />
        </label>
      </div>
      <ErrorLine error={act.error} />
      <button
        type="button"
        className="btn pri"
        disabled={act.busy}
        onClick={() =>
          void act.run(async () => {
            await p.plans.saveSettings(s);
            p.saved();
          })
        }
      >
        Save
      </button>
    </section>
  );
}

function PlansEditor(p: { plans: PlansApi; list: Plan[]; saved: () => void }) {
  const act = useAction();
  return (
    <section className="card">
      <h2>Plans and prices</h2>
      <ErrorLine error={act.error} />
      {p.list.map((x) => (
        <form
          key={x.code}
          className="form"
          aria-label={`${x.name} plan`}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const n = (k: string) => Number(f.get(k) ?? 0);
            void act.run(async () => {
              await p.plans.savePlan({
                ...x,
                name: String(f.get("name") ?? x.name).trim() || x.name,
                monthly: n("monthly"),
                yearly: n("yearly"),
                engineers: Math.max(1, Math.round(n("engineers"))),
                assets: String(f.get("assets") ?? "").trim() ? Math.max(1, Math.round(n("assets"))) : null,
                extra_engineer: n("extra_engineer"),
                active: f.get("active") === "on",
              });
              p.saved();
            });
          }}
        >
          <div className="grid2">
            <label>
              Name
              <input name="name" defaultValue={x.name} />
            </label>
            <label>
              Monthly (£)
              <input name="monthly" type="number" step="0.01" min={0} required defaultValue={x.monthly} />
            </label>
            <label>
              Yearly (£)
              <input name="yearly" type="number" step="0.01" min={0} required defaultValue={x.yearly} />
            </label>
            <label>
              Engineers included
              <input name="engineers" type="number" min={1} required defaultValue={x.engineers} />
            </label>
            <label>
              Assets included (blank: unlimited)
              <input name="assets" type="number" min={1} defaultValue={x.assets ?? ""} />
            </label>
            <label>
              Extra engineer (£ a month)
              <input
                name="extra_engineer"
                type="number"
                step="0.01"
                min={0}
                required
                defaultValue={x.extra_engineer}
              />
            </label>
          </div>
          <label className="check">
            <input name="active" type="checkbox" defaultChecked={x.active} />
            Offered to new businesses
          </label>
          <button className="btn" type="submit" disabled={act.busy}>
            Save {x.name}
          </button>
        </form>
      ))}
    </section>
  );
}
