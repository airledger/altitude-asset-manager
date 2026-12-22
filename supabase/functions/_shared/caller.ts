// Who is calling: the database as the signed-in caller (row-level security applies), as the service, and the user.
import { createClient, type SupabaseClient, type User } from "jsr:@supabase/supabase-js@2";
import type { Database } from "./database.ts";

const env = (k: string) => Deno.env.get(k) ?? "";

/** The database with the service key: row-level security doesn't apply, so check the caller first. */
export const adminClient = (): SupabaseClient<Database> =>
  createClient<Database>(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));

/** `user` is null when the caller isn't signed in; `sb` is the database as them. */
export async function caller(req: Request): Promise<{ sb: SupabaseClient<Database>; user: User | null }> {
  const sb = createClient<Database>(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data } = await sb.auth.getUser();
  return { sb, user: data.user };
}
