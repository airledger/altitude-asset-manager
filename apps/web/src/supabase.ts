import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../../supabase/database";
import { readEnv } from "./env";
import { cachingFetch } from "./offline";

const env = readEnv();

/** The database client, with every table, view and function typed from the migrations (supabase/database.types.ts). */
export type Db = SupabaseClient<Database>;
export type { Database };
export type { Insert, Json, Returns, Row, Update } from "../../../supabase/database";

export const supabase: Db | null = env
  ? createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true },
      // Reads are kept on the device so the app still works with no signal (offline.ts).
      global: { fetch: cachingFetch() },
    })
  : null;
