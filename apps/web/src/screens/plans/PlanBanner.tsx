// The trial or payment banner, and the plan's links on the Business page.
import { isNative } from "../../native";
import { STATUS_LABEL, planState, type PlansApi } from "../../plans";
import { todayIso } from "../../dates";
import { useLoad } from "../../useLoad";
import { formatDate } from "@airledger/domain";

/** Across the top of every page: how long the trial has left (last week only), or that it's ended. */
export function PlanBanner({ plans, orgId, owner }: { plans: PlansApi; orgId: string; owner: boolean }) {
  const mine = useLoad(() => plans.mine(orgId).catch(() => null), [plans, orgId]);
  const o = mine.value;
  if (!o) return null;
  const s = planState(o, todayIso());
  const show =
    !s.live ||
    o.status === "past_due" ||
    (s.daysLeft !== null && s.daysLeft <= 7 && o.dd_status !== "active");
  if (!show || !s.message) return null;
  return (
    <p className={`banner${s.live ? "" : " bad"}`} role="status">
      {s.message}{" "}
      {isNative() ? (
        "Your plan is managed on the Air Ledger website."
      ) : owner ? (
        <a href="#/plan">{s.live ? "Choose a plan" : "Choose a plan now"}</a>
      ) : (
        "Ask the business's owner to choose a plan."
      )}
    </p>
  );
}

/** On the Business page: the plan, and Air Ledger Ltd's own page for its admins. */
export function PlanLinks({ plans, orgId }: { plans: PlansApi; orgId: string }) {
  const data = useLoad(
    () => Promise.all([plans.mine(orgId).catch(() => null), plans.isAdmin()]),
    [plans, orgId],
  );
  const [mine, admin] = data.value ?? [];
  return (
    <nav className="card linkcard" aria-label="Plan">
      <ul className="rows">
        <li>
          <a className="item" href="#/plan">
            <span className="main">
              <span className="t">Plan and billing</span>
              <span className="m">
                {mine
                  ? `${STATUS_LABEL[mine.status]}${mine.status === "trial" ? ` until ${formatDate(mine.trial_ends)}` : ""}`
                  : "Your plan and Direct Debit"}
              </span>
            </span>
          </a>
        </li>
        {admin && (
          <li>
            <a className="item" href="#/platform">
              <span className="main">
                <span className="t">Air Ledger: every business</span>
                <span className="m">Plans, who to bill this month, sign-up</span>
              </span>
            </a>
          </li>
        )}
      </ul>
    </nav>
  );
}
