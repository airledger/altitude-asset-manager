// The database's types for the app and the functions: database.types.ts is written by `supabase gen types` from
// the migrations (CI checks it's current); this file adds the one thing the generator gets wrong.
import type { Database as Generated } from "./database.types.ts";

export type { Json } from "./database.types.ts";

/**
 * Postgres passes null to any argument of a function that isn't declared strict (none here are), and the
 * functions use null on purpose (no engineer, no date, the whole business). The generator types the arguments as
 * never null; this lets them be.
 */
type NullableArgs<F> = {
  [N in keyof F]: F[N] extends { Args: infer A }
    ? Omit<F[N], "Args"> & { Args: { [K in keyof A]: A[K] | null } }
    : F[N];
};

/** Columns a trigger fills in on insert (the generator only sees defaults): a unit's asset number. */
type FilledByTrigger = { units: "asset_no" };

/**
 * Text columns a check constraint limits to a list (`check (col in (...))`), which the generator types as plain
 * text. Kept in step with the migrations by supabase/tests/26_checked_values.sql.
 */
type Checked = {
  client_billing: { plan_billing: "separate" | "visit" };
  contract_prices: { billing: "monthly" | "quarterly" | "yearly" | "visit" };
  contracts: { status: "active" | "cancelled" };
  cylinders: { kind: "new" | "recovery"; status: "in_use" | "empty" | "returned" };
  documents: { kind: "warranty" | "rams" | "other" | "insurance" | "certificate" };
  equipment_models: { role: "indoor" | "outdoor" };
  invoices: {
    status: "draft" | "exported";
    external_system: "xero" | "quickbooks" | "sage";
    sync_status: "pending" | "synced" | "failed";
  };
  job_leak_checks: { result: "pass" | "fail" };
  jobs: {
    status: "booked" | "completed" | "cancelled";
    customer_response: "accepted" | "change";
    sub_reply: "" | "accepted" | "declined";
  };
  members: { role: "owner" | "member" | "sub" };
  org_plans: {
    billing: "monthly" | "yearly";
    status: "trial" | "active" | "past_due" | "cancelled" | "free";
    dd_status: "none" | "requested" | "active" | "failed" | "cancelled";
  };
  org_settings: { accounts_app: "xero" | "quickbooks" | "sage" };
  report_sends: { via: "email" | "share" | "download" | "mail-app" };
  sub_charges: { status: "submitted" | "approved" | "rejected" };
  units: { role: "outdoor" | "indoor" };
};

/** Narrows each listed column, keeping null where the column allows it. */
type Narrow<R, C> = {
  [K in keyof R]: K extends keyof C
    ? null extends R[K]
      ? C[K] | null
      : undefined extends R[K]
        ? C[K] | undefined
        : C[K]
    : R[K];
};
type WithChecked<T> = {
  [N in keyof T]: N extends keyof Checked
    ? T[N] extends { Row: infer R; Insert: infer I; Update: infer U }
      ? Omit<T[N], "Row" | "Insert" | "Update"> & {
          Row: Narrow<R, Checked[N]>;
          Insert: Narrow<I, Checked[N]>;
          Update: Narrow<U, Checked[N]>;
        }
      : T[N]
    : T[N];
};

type WithTriggers<T> = {
  [N in keyof T]: N extends keyof FilledByTrigger
    ? T[N] extends { Insert: infer I }
      ? Omit<T[N], "Insert"> & {
          Insert: Omit<I, FilledByTrigger[N] & keyof I> & Partial<Pick<I, FilledByTrigger[N] & keyof I>>;
        }
      : T[N]
    : T[N];
};

export type Database = {
  [S in keyof Generated]: Omit<Generated[S], "Functions" | "Tables"> & {
    Tables: WithTriggers<WithChecked<Generated[S]["Tables"]>>;
    Functions: NullableArgs<Generated[S]["Functions"]>;
  };
};

type Public = Database["public"];
/** A table's row as read. */
export type Row<T extends keyof Public["Tables"]> = Public["Tables"][T]["Row"];
/** A table's row as written. */
export type Insert<T extends keyof Public["Tables"]> = Public["Tables"][T]["Insert"];
export type Update<T extends keyof Public["Tables"]> = Public["Tables"][T]["Update"];
/** What a database function returns. */
export type Returns<F extends keyof Public["Functions"]> = Public["Functions"][F] extends { Returns: infer R }
  ? R
  : never;
