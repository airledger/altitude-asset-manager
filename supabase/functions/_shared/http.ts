// What every edge function shares: which sites may call it (spec 04 §5), JSON replies, and one place that turns
// an unexpected error into a plain message the app can read. Deployed with each function that imports it.

/** The app's own addresses: the live and beta sites, and the iPhone and Android apps. */
const ORIGINS = new Set([
  "https://app.airledger.co.uk",
  "https://beta.airledger.co.uk",
  "https://airledger-beta.lingering-grass-c687.workers.dev",
  "capacitor://localhost",
  "https://localhost",
]);
const DEV = /^http:\/\/localhost(:\d+)?$/;
const extra = () =>
  (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export function appOrigin(origin: string | null | undefined): boolean {
  return !!origin && (ORIGINS.has(origin) || DEV.test(origin) || extra().includes(origin));
}

/** A web address of the app itself, safe to send people back to after Stripe, Xero or QuickBooks. */
export function appUrl(url: unknown): string | null {
  if (typeof url !== "string" || url.length > 500) return null;
  try {
    const u = new URL(url);
    return u.protocol !== "capacitor:" && appOrigin(u.origin) ? url : null;
  } catch {
    return null;
  }
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/**
 * Deno.serve, plus: requests from a website that isn't the app are refused; preflights are answered; the reply
 * says which app origin may read it; and anything thrown becomes a 500 the app can read, with the detail logged.
 * `anyOrigin` is for what anyone may call (the public calendar feed). Requests with no Origin (Stripe's webhook,
 * a browser following a redirect, a calendar app) aren't affected: browsers always send one for cross-site calls.
 */
export function serve(handler: (req: Request) => Response | Promise<Response>, opts: { anyOrigin?: boolean } = {}) {
  Deno.serve(async (req) => {
    const origin = req.headers.get("Origin");
    if (origin && !opts.anyOrigin && !appOrigin(origin)) return json({ error: "Not allowed from this site" }, 403);
    const cors: Record<string, string> = {
      "Access-Control-Allow-Origin": opts.anyOrigin ? "*" : (origin ?? ""),
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      Vary: "Origin",
    };
    if (!origin && !opts.anyOrigin) delete cors["Access-Control-Allow-Origin"];
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    let res: Response;
    try {
      res = await handler(req);
    } catch (e) {
      console.error(e);
      res = json({ error: "Something went wrong. Try again in a minute." }, 500);
    }
    const out = new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
  });
}

/** Reads a JSON body, or null if it isn't one. */
export async function body(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const b = await req.json();
    return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
