// The database's types for the app and the functions: database.types.ts is written by `supabase gen types` from
// the migrations (CI checks it's current); this file adds the one thing the generator gets wrong.
import type { Database as Generated } from "./database.types";

export type { Json } from "./database.types";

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
    Tables: WithTriggers<Generated[S]["Tables"]>;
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
