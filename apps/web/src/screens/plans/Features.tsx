// What the business's plan includes, for every screen: useFeature() says whether something can be started, and
// PlanNotice says why not. The database refuses whatever a screen lets through.
import { createContext, useContext, type ReactNode } from "react";
import { isNative } from "../../native";
import { planHas, whichPlans, type Feature, type OrgPlan, type Plan, type PlansApi } from "../../plans";
import { useLoad } from "../../useLoad";

type Value = { owner: boolean; mine: OrgPlan | null; list: Plan[] };
const PlanContext = createContext<Value>({ owner: false, mine: null, list: [] });

/** Loads the plan for the screens inside. `refresh`: loads it again when this changes. */
export function PlanFeatures(p: {
  plans: PlansApi;
  orgId: string;
  owner: boolean;
  /** Subcontractors can't read the plan, and have nothing that depends on it. */
  skip: boolean;
  refresh: unknown;
  children: ReactNode;
}) {
  const data = useLoad(
    async () =>
      p.skip ? null : { orgId: p.orgId, got: await Promise.all([p.plans.mine(p.orgId), p.plans.plans()]) },
    [p.plans, p.orgId, p.skip, p.refresh],
  );
  // Just after switching business, what's loaded is still the last one's.
  const [mine, list] = data.value?.orgId === p.orgId ? data.value.got : [null, []];
  return <PlanContext value={{ owner: p.owner, mine, list }}>{p.children}</PlanContext>;
}

/** Whether the plan includes something. Yes until the plan has loaded, or if it can't be (no signal). */
export function useFeature(feature: Feature): boolean {
  const { mine, list } = useContext(PlanContext);
  return planHas(mine, list, feature);
}

/** Says which plans include something, if this business's doesn't. Never a price: the phone apps show it too. */
export function PlanNotice({ feature, children }: { feature: Feature; children?: ReactNode }) {
  const { owner, mine, list } = useContext(PlanContext);
  if (planHas(mine, list, feature)) return null;
  return (
    <p className="banner" role="note">
      {whichPlans(list, feature)} {children}{" "}
      {isNative() ? (
        "Your plan is managed on the Air Ledger website."
      ) : owner ? (
        <a href="#/plan">See plans</a>
      ) : (
        "Ask the business's owner about changing plan."
      )}
    </p>
  );
}
