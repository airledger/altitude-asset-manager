// How every data file reads a database reply: one place that turns a failed call into an error the screens show,
// and that says whether a reply may be empty.

import type { Db, Json } from "./supabase";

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

/** The most rows the server sends in one reply (supabase/config.toml max_rows; hosted Supabase's default). */
export const PAGE = 1000;

/**
 * Every row a list query matches. The server quietly stops at PAGE rows a reply, so a business past that would
 * lose its newest jobs or last units with no warning (review B3); this asks a page at a time until a short one.
 * `page` builds the query for rows `from`..`to` and must end its order on a unique column (usually id), so pages
 * neither overlap nor skip.
 */
export async function all<T>(page: (from: number, to: number) => PromiseLike<Reply<T[]>>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const got = rows(await page(from, from + PAGE - 1));
    out.push(...got);
    if (got.length < PAGE) return out;
  }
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

/**
 * Calls a server function and returns its reply. A refusal throws the function's own message ("Check the email
 * addresses"), which is more use than supabase-js's "non-2xx status code".
 */
export async function invoke<T>(sb: Db, name: string, body: Record<string, unknown>): Promise<T | null> {
  const r = await sb.functions.invoke<T>(name, { body });
  const error = r.error as { message: string; context?: Response } | null;
  if (error) {
    const ctx = error.context;
    const out = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
    throw new Error((out as { error?: string } | null)?.error || error.message);
  }
  return r.data;
}
