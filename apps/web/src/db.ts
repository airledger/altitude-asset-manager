// How every data file reads a database reply: one place that turns a failed call into an error the screens show,
// and that says whether a reply may be empty.

import type { Json } from "./supabase";

type Reply<T> = { data: T | null; error: { message: string } | null };

/** Throws the database's message if the call failed. */
export function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

/**
 * A change that must reach a row. When row rules stop an update or delete, or the row has gone, the database
 * reports success having changed nothing; this says so instead. The query must end in .select(...).
 */
export function changed(r: Reply<unknown[]>): void {
  fail(r.error);
  if (!r.data?.length)
    throw new Error(
      "That wasn't saved: it may have been removed, or you can't change it. Reload and try again.",
    );
}

/** The rows a query returned (none is fine). */
export function rows<T>(r: Reply<T[]>): T[] {
  fail(r.error);
  return r.data ?? [];
}

/** The value a query or function returned, where there must be one. */
export function one<T>(r: Reply<T>): T {
  fail(r.error);
  if (r.data === null || r.data === undefined)
    throw new Error("Nothing came back from the server. Reload and try again.");
  return r.data;
}

/**
 * A JSON document a database function builds itself (jsonb_build_object). Its shape is fixed by that function
 * and checked by its pgTAP test, not by the generated types, which only say "JSON"; T names that shape.
 */
export function built<T>(json: Json): T {
  return json as unknown as T;
}

/** The value a query or function returned, or null where there may be none. */
export function maybe<T>(r: Reply<T>): T | null {
  fail(r.error);
  return r.data ?? null;
}
