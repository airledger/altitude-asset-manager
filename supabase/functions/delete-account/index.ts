// Deletes a business, or the signed-in user's whole account, together with its stored files.
// The records go first, through database functions only the service key can call (delete_business_for,
// delete_account_for), given the signed-in user's id so the owner checks still apply; nobody can delete records
// straight from the browser and leave the files behind. Then every file under
// each deleted business's folder is removed with the service key, because issued reports are write-once
// and no signed-in user can delete them. App stores require in-app account deletion; this is it.
// Businesses whose files are still to be removed are listed in file_purges until they're gone: a clean-up that
// fails is tried again on the next deletion. Any Xero or QuickBooks connection is ended at their side too.
// Body: { "business": "<org id>" } to delete one business, or { "account": true } for the whole account.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { revoke, type Connection } from "../accounts/provider.ts";
import { adminClient, caller } from "../_shared/caller.ts";
import { json, serve, UUID } from "../_shared/http.ts";
import type { Database } from "../_shared/database.ts";

/** Every file path under a folder, walking sub-folders. */
async function filesUnder(admin: SupabaseClient<Database>, bucket: string, folder: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 1000, offset });
    if (error) throw error;
    for (const f of data ?? []) {
      const path = `${folder}/${f.name}`;
      if (f.id) out.push(path);
      else out.push(...(await filesUnder(admin, bucket, path)));
    }
    if (!data || data.length < 1000) return out;
  }
}

/** Removes everything stored for a deleted business, then takes it off the list of those still to do. */
async function purge(admin: SupabaseClient<Database>, org: string): Promise<number> {
  let n = 0;
  for (const bucket of ["photos", "logos"]) {
    const paths = await filesUnder(admin, bucket, org);
    for (let i = 0; i < paths.length; i += 500) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 500));
      if (error) throw error;
    }
    n += paths.length;
  }
  const { error } = await admin.from("file_purges").delete().eq("org_id", org);
  if (error) throw error;
  return n;
}

/** Xero and QuickBooks connections of the businesses this person owns, read before they're deleted. */
async function connections(admin: SupabaseClient<Database>, userId: string): Promise<Connection[]> {
  const owned = await admin.from("members").select("org_id").eq("user_id", userId).eq("role", "owner");
  if (owned.error) throw owned.error;
  const found = await admin
    .from("accounts_connections")
    .select("*")
    .in("org_id", owned.data.map((m) => m.org_id));
  if (found.error) throw found.error;
  return found.data as Connection[];
}

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const { user } = await caller(req);
  if (!user) return json({ error: "Please sign in again" }, 401);

  const admin = adminClient();
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }

  const linked = await connections(admin, user.id);
  let orgs: string[];
  if (b.account === true) {
    const del = await admin.rpc("delete_account_for", { p_user: user.id });
    // The only refusal is "you're the only owner of …", which is written for the person deleting.
    if (del.error) return json({ error: del.error.message }, 409);
    orgs = (del.data ?? []) as string[];
  } else if (typeof b.business === "string" && UUID.test(b.business)) {
    const del = await admin.rpc("delete_business_for", { p_user: user.id, p_org: b.business });
    if (del.error) return json({ error: "Only the business owner can delete it" }, 403);
    orgs = [b.business];
  } else return json({ error: "Bad request" }, 400);

  await Promise.all(linked.filter((c) => orgs.includes(c.org_id)).map((c) => revoke(c)));

  let files: number | null = 0;
  for (const org of orgs)
    try {
      const n = await purge(admin, org);
      if (files !== null) files += n;
    } catch (e) {
      // The records are already gone and nobody can reach the folder; file_purges has it to try again.
      console.error("File clean-up failed", org, e);
      files = null;
    }
  // Any earlier clean-up that failed.
  const left = await admin.from("file_purges").select("org_id").order("deleted_at").limit(5);
  if (left.error) console.error("Couldn't read the files still to remove", left.error);
  for (const { org_id } of (left.data ?? []).filter((x) => !orgs.includes(x.org_id)))
    await purge(admin, org_id).catch((e) => console.error("File clean-up failed again", org_id, e));
  return json({ deleted: orgs.length, files });
});
