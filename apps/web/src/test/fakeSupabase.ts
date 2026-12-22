// A stand-in for the Supabase client: canned table rows and RPC results, and a record of what the app asked for.
import type { SupabaseClient } from "@supabase/supabase-js";

type Call = { kind: "rpc" | "from" | "auth"; name: string; args?: unknown };

export function fakeSupabase(opts: {
  signedInAs?: { id: string; email: string };
  tables?: Record<string, unknown[]>;
  rpc?: Record<string, unknown>;
  /** RPCs that fail with this message. */
  rpcErrors?: Record<string, string>;
  /** Table writes that fail, keyed "<table>.<insert|update|upsert|delete>", as Postgres reports them. */
  tableErrors?: Record<string, { message: string; code: string }>;
  /** Table writes that match no rows (a filter or row rule stopped them), keyed "<table>.<write>". */
  noRows?: string[];
}) {
  const calls: Call[] = [];
  const session = opts.signedInAs ? { user: opts.signedInAs } : null;
  const result = (data: unknown) => Promise.resolve({ data, error: null });

  function query(table: string) {
    const chain: Record<string, unknown> = {};
    let one = false;
    let write = "";
    let range: [number, number] | null = null;
    let limit: number | null = null;
    for (const m of [
      "select",
      "eq",
      "is",
      "in",
      "gt",
      "gte",
      "lte",
      "lt",
      "neq",
      "order",
      "delete",
      "insert",
      "update",
      "upsert",
      "limit",
      "single",
      "maybeSingle",
      "range",
      "or",
      "not",
    ])
      chain[m] = (...args: unknown[]) => {
        calls.push({ kind: "from", name: `${table}.${m}`, args });
        if (m === "single" || m === "maybeSingle") one = true;
        if (m === "insert" || m === "update" || m === "upsert" || m === "delete") write = m;
        if (m === "range") range = [Number(args[0]), Number(args[1])];
        if (m === "limit") limit = Number(args[0]);
        return chain;
      };
    const rows = () => opts.tables?.[table] ?? [];
    // Writes answer with a new id; single rows are the table's first row.
    chain.then = (ok: (v: unknown) => unknown) => {
      const error = opts.tableErrors?.[`${table}.${write}`];
      if (error) return Promise.resolve({ data: null, error }).then(ok);
      // Writes answer as Supabase does with .select(): the changed row, or a list of them.
      if (write && opts.noRows?.includes(`${table}.${write}`)) return result(one ? null : []).then(ok);
      if (write) return result(one ? { id: `new-${table}` } : [{ id: `new-${table}` }]).then(ok);
      // Like the real server, a list reply holds at most 1,000 rows (max_rows), from range() or limit() if given.
      const from = range?.[0] ?? 0;
      const to = Math.min(range ? range[1] + 1 : Infinity, limit === null ? Infinity : from + limit);
      return result(one ? (rows()[0] ?? null) : rows().slice(from, to).slice(0, 1000)).then(ok);
    };
    return chain;
  }

  const client = {
    auth: {
      getSession: () => result({ session }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
      signInWithPassword: (args: unknown) => (calls.push({ kind: "auth", name: "signIn", args }), result({})),
      signUp: (args: unknown) => (
        calls.push({ kind: "auth", name: "signUp", args }),
        result({ session: null })
      ),
      resetPasswordForEmail: (email: string) => (
        calls.push({ kind: "auth", name: "reset", args: email }),
        result({})
      ),
      signOut: () => (calls.push({ kind: "auth", name: "signOut" }), result({})),
    },
    rpc: (name: string, args: unknown) => {
      calls.push({ kind: "rpc", name, args });
      const err = opts.rpcErrors?.[name];
      if (err) return Promise.resolve({ data: null, error: { message: err } });
      return result(opts.rpc?.[name] ?? null);
    },
    from: query,
    functions: {
      invoke: (name: string, args: unknown) => {
        calls.push({ kind: "rpc", name: `fn.${name}`, args });
        const err = opts.rpcErrors?.[`fn.${name}`];
        if (err) return Promise.resolve({ data: null, error: { message: err } });
        return result(opts.rpc?.[`fn.${name}`] ?? { id: "email-1" });
      },
    },
    storage: {
      from: (bucket: string) => ({
        upload: (path: string) => (
          calls.push({ kind: "from", name: `storage.${bucket}.upload`, args: [path] }),
          result({})
        ),
        download: (path: string) => (
          calls.push({ kind: "from", name: `storage.${bucket}.download`, args: [path] }),
          result(new Blob(["%PDF-1.3"], { type: "application/pdf" }))
        ),
        getPublicUrl: () => ({ data: { publicUrl: "" } }),
        createSignedUrl: (path: string) => result({ signedUrl: `https://signed/${path}` }),
        remove: (paths: string[]) => (
          calls.push({ kind: "from", name: `storage.${bucket}.remove`, args: [paths] }),
          result([])
        ),
        createSignedUrls: (paths: string[]) =>
          result(paths.map((path) => ({ path, signedUrl: `https://signed/${path}` }))),
      }),
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}
