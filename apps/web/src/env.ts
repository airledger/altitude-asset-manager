export type AppEnv = {
  supabaseUrl: string;
  supabaseAnonKey: string;
};

/**
 * True unless this is the live build (`vite build --mode live`), so the beta badge, test-version note and
 * "(beta)" title never reach app.airledger.co.uk (review B9).
 */
export const isTestVersion = (mode: string = import.meta.env.MODE): boolean => mode !== "live";

/** Reads the build-time settings. Returns null when the app hasn't been pointed at a database yet. */
export function readEnv(source: Record<string, string | undefined> = import.meta.env): AppEnv | null {
  const supabaseUrl = source.VITE_SUPABASE_URL?.trim();
  const supabaseAnonKey = source.VITE_SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !supabaseAnonKey) return null;
  return { supabaseUrl, supabaseAnonKey };
}
