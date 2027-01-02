// Working with no signal, part 2: writing. With no connection, work (each `kind` below) is saved on the device,
// then sent in order once it's back. Photos are uploaded first and the records that use them are updated with
// the real file ids.
//
// Each item belongs to whoever saved it. On a shared phone nobody else sees it or sends it as themselves; it waits
// until that person signs in again.
//
// Something the server turns down (say the office cancelled the job while you were offline) stays in
// the outbox marked as failed, with the reason, so it can be retried after fixing it or thrown away.
import type { Db } from "./supabase";
import { assets, type New } from "./data/assets";
import { type ContactLogRow } from "./data/contactLog";
import { type SiteRecordRow } from "./data/siteRecords";
import { jobsApi, type Completion } from "./data/jobs";
import { isNetworkError } from "./offline";
import { formsApi, type JobForm } from "./forms";
import { timesApi, type Stage } from "./timesheets";

export type OutboxItem = {
  id: string;
  orgId: string;
  /** Who saved it. Missing on items saved before this was recorded. */
  userId?: string;
  createdAt: string;
  /** Shown in the outbox list, e.g. "Annual service · Harbour Dental". */
  label: string;
  error?: string;
} & (
  | { kind: "photo"; tempId: string; blob: Blob }
  | { kind: "complete"; jobId: string; completion: Completion }
  | { kind: "contact"; row: Omit<ContactLogRow, "id"> }
  | { kind: "siteRecord"; row: New<SiteRecordRow> }
  | { kind: "time"; jobId: string; stage: Stage; at: string; name: string }
  | { kind: "form"; form: JobForm }
  | { kind: "rams"; documentId: string; jobId: string; name: string; at: string }
);

export type NewItem = OutboxItem extends infer T
  ? T extends OutboxItem
    ? Omit<T, "id" | "userId" | "createdAt" | "error">
    : never
  : never;

/** Photo ids made on the device start with this until the photo is uploaded. */
export const LOCAL_PHOTO = "local-";

// ---------- storage: IndexedDB on devices, memory where it isn't available (tests) ----------

interface Store {
  all(): Promise<OutboxItem[]>;
  put(item: OutboxItem): Promise<void>;
  remove(id: string): Promise<void>;
}

function memoryStore(): Store {
  const items = new Map<string, OutboxItem>();
  return {
    all: async () => [...items.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    put: async (i) => void items.set(i.id, i),
    remove: async (id) => void items.delete(id),
  };
}

function idbStore(): Store {
  const open = () =>
    new Promise<IDBDatabase>((ok, fail) => {
      const r = indexedDB.open("airledger-outbox", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("items", { keyPath: "id" });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => fail(r.error);
    });
  const tx = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await open();
    return new Promise<T>((ok, fail) => {
      const req = fn(db.transaction("items", mode).objectStore("items"));
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    }).finally(() => db.close());
  };
  return {
    all: async () =>
      ((await tx("readonly", (s) => s.getAll())) as OutboxItem[]).sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      ),
    put: async (i) => void (await tx("readwrite", (s) => s.put(i))),
    remove: async (id) => void (await tx("readwrite", (s) => s.delete(id))),
  };
}

let store: Store = typeof indexedDB === "undefined" ? memoryStore() : idbStore();
/** Tests start each case with an empty outbox. */
export const resetOutboxForTests = () => {
  store = memoryStore();
  items = [];
  owner = "";
  notify();
};

// ---------- state everyone can watch ----------

let items: OutboxItem[] = [];
/** The signed-in person, whose work is shown and sent. */
let owner = "";
const belongsTo = (userId: string) => (i: OutboxItem) => !i.userId || i.userId === userId;
let sending = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());
export const outboxItems = () => items;
export const outboxSending = () => sending;
export function onOutboxChange(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
async function refresh() {
  items = (await store.all()).filter(belongsTo(owner));
  notify();
}

let counter = 0;
const newId = () =>
  `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export async function enqueue(item: NewItem): Promise<void> {
  await store.put({
    ...item,
    id: newId(),
    ...(owner ? { userId: owner } : {}),
    createdAt: new Date().toISOString(),
  } as OutboxItem);
  await refresh();
}

/** Saves photos on the device and returns ids to use in a record until they're uploaded. */
export async function enqueuePhotos(orgId: string, label: string, blobs: Blob[]): Promise<string[]> {
  const ids: string[] = [];
  for (const blob of blobs) {
    const tempId = LOCAL_PHOTO + newId();
    await enqueue({ kind: "photo", orgId, label, tempId, blob });
    ids.push(tempId);
  }
  return ids;
}

/** How much of this person's work is still on the device. */
export const unsentCount = async (userId: string) => (await store.all()).filter(belongsTo(userId)).length;

/** Empties this person's outbox, for signing out (review S9). The app asks first when there's unsent work. */
export async function clearOutbox(userId: string): Promise<void> {
  for (const i of (await store.all()).filter(belongsTo(userId))) await store.remove(i.id);
  items = [];
  notify();
}

/** The photos a record still waits for. */
const photosOf = (i: OutboxItem): string[] =>
  i.kind === "complete" ? i.completion.photo_file_ids : i.kind === "siteRecord" ? i.row.photo_file_ids : [];

/** The record without one of its photos. */
function withoutPhoto(i: OutboxItem, tempId: string): OutboxItem {
  const drop = (ids: string[]) => ids.filter((x) => x !== tempId);
  if (i.kind === "complete")
    return { ...i, completion: { ...i.completion, photo_file_ids: drop(i.completion.photo_file_ids) } };
  if (i.kind === "siteRecord") return { ...i, row: { ...i.row, photo_file_ids: drop(i.row.photo_file_ids) } };
  return i;
}

/**
 * Throws away something waiting to send. A discarded photo is taken off the records that list it, so they can
 * still send without it; a discarded record takes the photos only it was waiting for, which would otherwise
 * upload as files nothing points at (review B10).
 */
export async function discard(id: string) {
  const all = await store.all();
  const gone = all.find((i) => i.id === id);
  await store.remove(id);
  if (gone?.kind === "photo") {
    for (const other of all)
      if (other.id !== id && photosOf(other).includes(gone.tempId))
        await store.put(withoutPhoto(other, gone.tempId));
  } else if (gone) {
    const mine = new Set(photosOf(gone));
    const neededElsewhere = new Set(all.filter((i) => i.id !== id).flatMap(photosOf));
    for (const p of all)
      if (p.kind === "photo" && mine.has(p.tempId) && !neededElsewhere.has(p.tempId))
        await store.remove(p.id);
  }
  await refresh();
}

// ---------- sending ----------

const swap = (ids: string[], from: string, to: string) => ids.map((x) => (x === from ? to : x));

/**
 * Sends everything waiting, oldest first. Stops at the first network failure and tries again later. The app may be
 * open in two windows, which share what's saved on the device, so only one sends at a time.
 */
export async function flush(sb: Db): Promise<void> {
  // Older phones have no locks; there, one window at a time is as good as it gets.
  if (!("locks" in navigator)) return sendAll(sb);
  await navigator.locks.request("airledger-outbox", { ifAvailable: true }, async (lock) => {
    if (lock) await sendAll(sb);
  });
}

async function sendAll(sb: Db): Promise<void> {
  if (sending) return;
  sending = true;
  notify();
  const sender = owner;
  try {
    await refresh();
    for (const item of items) {
      if (item.error) continue;
      // Someone else signed in meanwhile: the rest isn't theirs to send.
      if (owner !== sender) break;
      try {
        await send(sb, item);
        await store.remove(item.id);
      } catch (e) {
        if (isNetworkError(e)) break;
        await store.put({ ...item, error: e instanceof Error ? e.message : String(e) });
      }
      await refresh();
    }
  } catch (e) {
    // The device's own storage failed (full, or blocked in a private window). It's tried again next time.
    console.warn("Couldn't read what's waiting to send", e);
  } finally {
    sending = false;
    await refresh().catch(notify);
  }
}

async function send(sb: Db, item: OutboxItem) {
  // A record still waiting on one of its photos isn't sent before it.
  const waitingOn = (ids: string[]) => ids.some((x) => x.startsWith(LOCAL_PHOTO));
  switch (item.kind) {
    case "photo": {
      const fileId = await assets(sb, item.orgId).uploadPhoto(item.blob);
      // Point every waiting record at the uploaded photo.
      for (const other of await store.all()) {
        if (other.kind === "complete" && other.completion.photo_file_ids.includes(item.tempId))
          await store.put({
            ...other,
            completion: {
              ...other.completion,
              photo_file_ids: swap(other.completion.photo_file_ids, item.tempId, fileId),
            },
          });
        if (other.kind === "siteRecord" && other.row.photo_file_ids.includes(item.tempId))
          await store.put({
            ...other,
            row: { ...other.row, photo_file_ids: swap(other.row.photo_file_ids, item.tempId, fileId) },
          });
      }
      return;
    }
    case "complete": {
      const latest = (await store.all()).find((x) => x.id === item.id);
      const c = latest?.kind === "complete" ? latest.completion : item.completion;
      if (waitingOn(c.photo_file_ids))
        throw new Error("A photo for this job didn't upload. Retry it, or discard it first.");
      return jobsApi(sb, item.orgId).complete(item.jobId, c);
    }
    case "contact":
      return assets(sb, item.orgId).logContact(item.row);
    case "siteRecord": {
      const latest = (await store.all()).find((x) => x.id === item.id);
      const row = latest?.kind === "siteRecord" ? latest.row : item.row;
      if (waitingOn(row.photo_file_ids))
        throw new Error("A photo for this note didn't upload. Retry it, or discard it first.");
      await assets(sb, item.orgId).saveSiteRecord(row);
      return;
    }
    case "time":
      return timesApi(sb, item.orgId).clock(item.jobId, item.stage, item.at, item.name);
    case "form":
      return formsApi(sb, item.orgId).saveForJob(item.form);
    case "rams":
      return assets(sb, item.orgId).signRams(item.documentId, item.jobId, item.name, item.at);
  }
}

/** Clears an item's failure so the next send tries it again. */
export async function retry(sb: Db, id: string) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  const { error: _, ...rest } = item;
  await store.put(rest as OutboxItem);
  await flush(sb);
}

/**
 * Runs `online` and, if there's no connection (before or during), saves the work with `offline` instead.
 * Returns "sent" or "saved" so the screen can say which happened.
 */
export async function sendOrSave(
  online: () => Promise<unknown>,
  offline: () => Promise<void>,
): Promise<"sent" | "saved"> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    await offline();
    return "saved";
  }
  try {
    await online();
    return "sent";
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    await offline();
    return "saved";
  }
}

/** Sends the outbox now, whenever the connection comes back, when the app is reopened, and every 30 s. */
export function startOutbox(sb: Db, userId: string): () => void {
  owner = userId;
  const go = () => void flush(sb);
  go();
  const visible = () => document.visibilityState === "visible" && go();
  window.addEventListener("online", go);
  document.addEventListener("visibilitychange", visible);
  const timer = window.setInterval(() => items.some((i) => !i.error) && go(), 30_000);
  return () => {
    window.removeEventListener("online", go);
    document.removeEventListener("visibilitychange", visible);
    window.clearInterval(timer);
  };
}
