import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../../supabase/functions/_shared/database";
import { readEnv } from "./env";
import { cachingFetch } from "./offline";

const env = readEnv();

/** The database client, with every table, view and function typed from the migrations (supabase/functions/_shared/database.types.ts). */
export type Db = SupabaseClient<Database>;
export type { Database };
export type { Insert, Json, Returns, Row, Update } from "../../../supabase/functions/_shared/database";
import type { Insert } from "../../../supabase/functions/_shared/database";

/** A row as the app saves it: the business is added by the save, and the id is there only for a change. */
export type Write<T extends keyof Database["public"]["Tables"]> = Omit<Insert<T>, "org_id" | "id"> & {
  id?: string | undefined;
};

export const supabase: Db | null = env
  ? createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true },
      // Reads are kept on the device so the app still works with no signal (offline.ts).
      global: { fetch: cachingFetch() },
    })
  : null;
