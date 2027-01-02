import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App, claimDevice } from "./App";
import { keys, local } from "./local";
import { cachingFetch, isNetworkError } from "./offline";
import {
  discard,
  enqueue,
  enqueuePhotos,
  flush,
  outboxItems,
  resetOutboxForTests,
  sendOrSave,
  startOutbox,
} from "./outbox";
import { fakeSupabase } from "./test/fakeSupabase";
import type { Completion } from "./data/jobs";
import { todayIso } from "./dates";

// jsdom can't decode images, so the shrinker is replaced by one that returns a small stand-in.
const small = new Blob(["small"], { type: "image/jpeg" });
vi.mock("./photos", () => ({ shrinkPhoto: vi.fn(() => Promise.resolve(small)) }));

const setOnline = (v: boolean) =>
  Object.defineProperty(navigator, "onLine", { value: v, configurable: true });
const completion: Completion = {
  date: "2026-11-03",
  engineer: "Ed",
  type: "Annual service",
  duration_hrs: 1,
  completion_notes: "All good",
  photo_file_ids: [],
  unit_checks: [],
  leak_check: null,
  commissioning: null,
  parts_used: [],
};

beforeEach(() => {
  resetOutboxForTests();
  setOnline(true);
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  setOnline(true);
  window.location.hash = "";
});

describe("outbox", () => {
  it("saves work when there's no signal and sends it, photos first, when it's back", async () => {
    setOnline(false);
    const online = vi.fn();
    const how = await sendOrSave(online, async () => {
      const ids = await enqueuePhotos("org-a", "Annual service", [new Blob(["x"], { type: "image/jpeg" })]);
      await enqueue({
        kind: "complete",
        orgId: "org-a",
        label: "Annual service",
        jobId: "j1",
        completion: { ...completion, photo_file_ids: ["old", ...ids] },
      });
    });
    expect(how).toBe("saved");
    expect(online).not.toHaveBeenCalled();
    expect(outboxItems()).toHaveLength(2);

    setOnline(true);
    const fake = fakeSupabase({});
    await flush(fake.client);
    expect(outboxItems()).toHaveLength(0);
    const names = fake.calls.map((c) => c.name);
    expect(names.indexOf("storage.photos.upload")).toBeLessThan(names.indexOf("complete_job"));
    expect(fake.calls.find((c) => c.name === "complete_job")?.args).toMatchObject({
      p_job: "j1",
      p: { completion_notes: "All good", photo_file_ids: ["old", "new-files"] },
    });
  });

  it("discarding a photo that won't upload lets the job completion send without it (review B10)", async () => {
    const [stuck] = await enqueuePhotos("org-a", "Annual service", [new Blob(["x"], { type: "image/jpeg" })]);
    await enqueue({
      kind: "complete",
      orgId: "org-a",
      label: "Annual service",
      jobId: "j1",
      completion: { ...completion, photo_file_ids: ["kept", stuck ?? ""] },
    });
    const photo = outboxItems().find((i) => i.kind === "photo");
    await discard(photo?.id ?? "");
    const fake = fakeSupabase({});
    await flush(fake.client);
    expect(outboxItems()).toHaveLength(0);
    expect(fake.calls.find((c) => c.name === "complete_job")?.args).toMatchObject({
      p: { photo_file_ids: ["kept"] },
    });
  });

  it("discarding a job completion discards the photos only it was waiting for (review B10)", async () => {
    await enqueuePhotos("org-a", "Annual service", [new Blob(["x"], { type: "image/jpeg" })]).then((ids) =>
      enqueue({
        kind: "complete",
        orgId: "org-a",
        label: "Annual service",
        jobId: "j1",
        completion: { ...completion, photo_file_ids: ids },
      }),
    );
    const job = outboxItems().find((i) => i.kind === "complete");
    await discard(job?.id ?? "");
    expect(outboxItems()).toHaveLength(0);
  });

  it("falls back to saving when the connection drops mid-send", async () => {
    const how = await sendOrSave(
      () => Promise.reject(new TypeError("Failed to fetch")),
      () =>
        enqueue({
          kind: "contact",
          orgId: "org-a",
          label: "Harbour Dental",
          row: { system_id: "s1", date: "2026-11-03", method: "Email", note: "" },
        }),
    );
    expect(how).toBe("saved");
    expect(outboxItems()).toHaveLength(1);
  });

  it("keeps something the server turned down, with the reason", async () => {
    await enqueue({ kind: "complete", orgId: "org-a", label: "Annual service", jobId: "j1", completion });
    const fake = fakeSupabase({ rpcErrors: { complete_job: "This job is cancelled. Re-open it first." } });
    await flush(fake.client);
    expect(outboxItems()[0]?.error).toBe("This job is cancelled. Re-open it first.");
  });

  it("one person's unsent work is never shown to, or sent as, the next person on the phone", async () => {
    setOnline(false);
    const down = fakeSupabase({ rpcErrors: { complete_job: "Failed to fetch" } });
    startOutbox(down.client, "u-ed")();
    await enqueue({ kind: "complete", orgId: "org-a", label: "Ed's job", jobId: "j1", completion });
    expect(outboxItems()).toHaveLength(1);

    // Ed's sign-in runs out and Sam signs in.
    setOnline(true);
    const sam = fakeSupabase({});
    startOutbox(sam.client, "u-sam")();
    await flush(sam.client);
    await waitFor(() => expect(outboxItems()).toHaveLength(0));
    expect(sam.calls.some((c) => c.name === "complete_job")).toBe(false);

    // Ed's is still there when Ed is back.
    const ed = fakeSupabase({});
    startOutbox(ed.client, "u-ed")();
    await waitFor(() => expect(ed.calls.some((c) => c.name === "complete_job")).toBe(true));
  });

  it("leaves sending to the other window if one is already sending", async () => {
    await enqueue({ kind: "complete", orgId: "org-a", label: "Annual service", jobId: "j1", completion });
    const request = vi.fn((_name: string, _opts: unknown, run: (lock: unknown) => Promise<void>) =>
      run(null),
    );
    Object.defineProperty(navigator, "locks", { value: { request }, configurable: true });
    try {
      const fake = fakeSupabase({});
      await flush(fake.client);
      expect(fake.calls).toHaveLength(0);
      expect(outboxItems()).toHaveLength(1);
      request.mockImplementation((_name, _opts, run) => run({}));
      await flush(fake.client);
      expect(fake.calls.some((c) => c.name === "complete_job")).toBe(true);
    } finally {
      Reflect.deleteProperty(navigator, "locks");
    }
  });

  it("tells network failures from refusals", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkError({ message: "TypeError: Load failed" })).toBe(true);
    expect(isNetworkError(new Error("permission denied for table jobs"))).toBe(false);
  });
});

describe("a phone passed to someone else", () => {
  it("clears the last person's saved copies, and leaves your own alone", async () => {
    const wipe = vi.fn(() => Promise.resolve(true));
    vi.stubGlobal("caches", { delete: wipe });
    await claimDevice("u-ed");
    await claimDevice("u-ed");
    expect(wipe).not.toHaveBeenCalled();
    await claimDevice("u-sam");
    expect(wipe).toHaveBeenCalledTimes(1);
    expect(local.get(keys.user)).toBe("u-sam");
    vi.unstubAllGlobals();
  });
});

describe("saved copies", () => {
  it("answers database reads from the last copy when offline", async () => {
    const store = new Map<string, Response>();
    vi.stubGlobal("caches", {
      open: async () => ({
        put: async (k: string, r: Response) => void store.set(k, r),
        match: async (k: string) => store.get(k)?.clone(),
      }),
      delete: async () => true,
    });
    let up = true;
    const base = vi.fn(async () => {
      if (!up) throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify([{ id: "j1" }]), { status: 200 });
    });
    const f = cachingFetch(base as unknown as typeof fetch);
    const url = "https://x.supabase.co/rest/v1/jobs?select=*";
    await (await f(url)).json();
    await new Promise((r) => setTimeout(r, 0));
    up = false;
    expect(await (await f(url)).json()).toEqual([{ id: "j1" }]);
    await expect(f("https://x.supabase.co/rest/v1/clients")).rejects.toThrow("Failed to fetch");
    vi.unstubAllGlobals();
  });
});

describe("completing a job with no signal", () => {
  it("saves it on the phone and says so", async () => {
    const system = {
      id: "s1",
      client_id: "c1",
      name: "Surgery",
      site_address: "",
      site_postcode: "",
      install_date: "2025-03-01",
      commissioned_by: "",
      service_interval_months: null,
      warranty_years: null,
      refrigerant: "R32",
      gwp: null,
      factory_charge_kg: 1,
      added_charge_kg: 0,
      hermetic: false,
      leak_detection: false,
      access_notes: "",
      notes: "",
      inactive: false,
    };
    const job = {
      id: "j1",
      system_id: "s1",
      type: "Annual service",
      status: "booked",
      date: todayIso(),
      time: null,
      duration_hrs: 1,
      engineer: "Ed",
      engineer_id: null,
      notes: "",
      materials_ordered: false,
      completed_at: null,
      completion_notes: "",
      billing: "none",
      systems: { ...system, clients: { name: "Harbour Dental" } },
      job_leak_checks: null,
    };
    const fake = fakeSupabase({
      signedInAs: { id: "u-ed", email: "ed@a.test" },
      tables: {
        members: [{ role: "member", orgs: { id: "org-a", name: "Business A", slug: "a", logo_url: null } }],
        systems: [system],
        units: [],
        jobs: [job],
        materials: [],
        org_settings: [{ default_engineer: "Ed" }],
      },
    });
    window.location.hash = "#/job/j1?do=complete";
    render(<App client={fake.client} />);
    fireEvent.change(await screen.findByLabelText("What was found and done"), {
      target: { value: "Done offline" },
    });
    const full = new File([new Uint8Array(4_000_000)], "IMG_0001.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Photos"), { target: { files: [full] } });
    setOnline(false);
    fireEvent.click(screen.getByRole("button", { name: /Complete job/ }));
    expect(await screen.findByText(/Completed on this phone at/)).toBeTruthy();
    expect(fake.calls.some((c) => c.name === "complete_job")).toBe(false);
    // The photo is kept shrunk, not at full size (review B10).
    const saved = outboxItems().find((i) => i.kind === "photo");
    expect(saved?.kind === "photo" ? saved.blob.size : null).toBe(small.size);
    expect(outboxItems().find((i) => i.kind === "complete")).toMatchObject({
      kind: "complete",
      jobId: "j1",
      completion: { completion_notes: "Done offline" },
    });
    // It can't be completed a second time over the top while it waits.
    expect(screen.queryByRole("link", { name: /Complete job/ })).toBeNull();
    window.location.hash = "#/job/j1?do=complete";
    expect(await screen.findByText(/already completed on this phone/)).toBeTruthy();
    window.location.hash = "#/job/j1";
    // Back online: it goes.
    setOnline(true);
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(fake.calls.some((c) => c.name === "complete_job")).toBe(true));
  });
});
