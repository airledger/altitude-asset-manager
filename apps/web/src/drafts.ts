// What's been typed and photographed on a long form (job completion), kept on the phone as it's filled in, so a
// reload before tapping Complete loses nothing (Codex review, 2 Jan 2027). Cleared when the form is sent, and for
// everyone at sign-out (a shared phone mustn't show the last person's notes).

export type Draft = {
  userId: string;
  /** Every named field: text as typed, tick boxes as true/false. */
  fields: Record<string, string | boolean>;
  /** Anything kept outside the form's fields (the job type, parts used). */
  extra: Record<string, unknown>;
  savedAt: string;
};

type Stored = Draft & { photos: Blob[] };

interface Store {
  get(key: string): Promise<Stored | undefined>;
  put(key: string, d: Stored): Promise<void>;
  remove(key: string): Promise<void>;
  clear(): Promise<void>;
}

function memoryStore(): Store {
  const m = new Map<string, Stored>();
  return {
    get: async (k) => m.get(k),
    put: async (k, d) => void m.set(k, d),
    remove: async (k) => void m.delete(k),
    clear: async () => m.clear(),
  };
}

function idbStore(): Store {
  const open = () =>
    new Promise<IDBDatabase>((ok, fail) => {
      const r = indexedDB.open("airledger-drafts", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("drafts");
      r.onsuccess = () => ok(r.result);
      r.onerror = () => fail(r.error);
    });
  const tx = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await open();
    return new Promise<T>((ok, fail) => {
      const req = fn(db.transaction("drafts", mode).objectStore("drafts"));
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    }).finally(() => db.close());
  };
  return {
    get: async (k) => (await tx("readonly", (s) => s.get(k))) as Stored | undefined,
    put: async (k, d) => void (await tx("readwrite", (s) => s.put(d, k))),
    remove: async (k) => void (await tx("readwrite", (s) => s.delete(k))),
    clear: async () => void (await tx("readwrite", (s) => s.clear())),
  };
}

let store: Store = typeof indexedDB === "undefined" ? memoryStore() : idbStore();
/** Tests start each case with no drafts. */
export const resetDraftsForTests = () => {
  store = memoryStore();
};

/** The form's named fields as they are now. */
export function readFields(form: HTMLFormElement): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (const el of Array.from(form.elements)) {
    if (!(
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement
    ))
      continue;
    if (!el.name || (el instanceof HTMLInputElement && (el.type === "file" || el.type === "hidden")))
      continue;
    out[el.name] = el instanceof HTMLInputElement && el.type === "checkbox" ? el.checked : el.value;
  }
  return out;
}

/** Puts saved fields back into the form. Controlled fields are restored by their owners from `extra`. */
export function fillFields(form: HTMLFormElement, fields: Record<string, string | boolean>) {
  for (const el of Array.from(form.elements)) {
    if (!(
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement
    ))
      continue;
    const v = fields[el.name];
    if (v === undefined) continue;
    if (el instanceof HTMLInputElement && el.type === "checkbox") el.checked = v === true;
    else if (!(el instanceof HTMLInputElement && el.type === "file")) el.value = String(v);
  }
}

/** The draft for this form, if this person left one. */
export async function loadDraft(key: string, userId: string): Promise<Stored | null> {
  try {
    const d = await store.get(key);
    return d && d.userId === userId ? d : null;
  } catch {
    return null;
  }
}

export async function saveDraft(key: string, d: Omit<Draft, "savedAt">, photos: Blob[]): Promise<void> {
  try {
    await store.put(key, { ...d, photos, savedAt: new Date().toISOString() });
  } catch {
    // A phone that refuses storage just doesn't keep a draft.
  }
}

export async function dropDraft(key: string): Promise<void> {
  try {
    await store.remove(key);
  } catch {
    // Nothing kept.
  }
}

/** At sign-out: every draft on this phone. */
export async function clearDrafts(): Promise<void> {
  try {
    await store.clear();
  } catch {
    // Nothing kept.
  }
}
