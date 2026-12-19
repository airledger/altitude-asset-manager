// @vitest-environment node
// Runs public/sw.js against a stand-in for the browser's service worker world (review B8).
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

type Handler = (e: {
  request: Request;
  respondWith: (p: Promise<Response>) => void;
  waitUntil: (p: Promise<unknown>) => void;
}) => void;

function worker(source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8")) {
  const store = new Map<string, Response>();
  const handlers: Record<string, Handler> = {};
  let online = true;
  const pages: Record<string, string> = { "/": "the app", "/privacy.html": "privacy policy" };
  const self = {
    location: { origin: "https://app.test" },
    addEventListener: (name: string, h: Handler) => (handlers[name] = h),
    skipWaiting: () => Promise.resolve(),
    clients: { claim: () => Promise.resolve() },
  };
  const key = (r: Request | string) =>
    new URL(typeof r === "string" ? r : r.url, "https://app.test").pathname;
  const cache = {
    put: (r: Request, res: Response) => (store.set(key(r), res), Promise.resolve()),
    addAll: () => Promise.resolve(),
  };
  const caches = {
    open: () => Promise.resolve(cache),
    keys: () => Promise.resolve([]),
    delete: () => Promise.resolve(true),
    match: (r: Request | string) => Promise.resolve(store.get(key(r))?.clone()),
  };
  const fetch = (r: Request) =>
    online
      ? Promise.resolve(new Response(pages[key(r)] ?? "", { status: 200 }))
      : Promise.reject(new Error("offline"));
  // In a browser a relative address is read against the site; Node's Request needs it spelled out.
  class SiteRequest extends Request {
    constructor(input: string | Request, init?: RequestInit) {
      super(typeof input === "string" ? new URL(input, "https://app.test") : input, init);
    }
  }
  runInNewContext(source, { self, caches, fetch, Request: SiteRequest, Response, URL, Promise });

  const open = async (path: string) => {
    let answer: Promise<Response> | undefined;
    const request = { method: "GET", mode: "navigate", url: `https://app.test${path}` } as Request;
    handlers.fetch?.({ request, respondWith: (p) => (answer = p), waitUntil: () => undefined });
    const res = await answer;
    await new Promise((r) => setTimeout(r, 0));
    return res ? res.text() : undefined;
  };
  return { open, goOffline: () => (online = false) };
}

describe("offline copy of the app", () => {
  it("opening the privacy page doesn't replace the saved app (review B8)", async () => {
    const w = worker();
    expect(await w.open("/")).toBe("the app");
    expect(await w.open("/privacy.html")).toBe("privacy policy");
    w.goOffline();
    expect(await w.open("/")).toBe("the app");
  });
});
