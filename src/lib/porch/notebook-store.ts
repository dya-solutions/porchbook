// 12 Dec 2026 (JT): My notebook, saved on the phone first. Every note lives in this phone's storage
// (one store per account), so notes can be created, edited and read with no data. Changes are sent
// to the account by syncNotebook() whenever there's data (notebook-sync.ts keeps both versions if a
// note was changed in two places). The old notebook's waiting changes are brought in once.
import { notebookAll, notebookPush, type SyncedNote } from "@/lib/porch/notebook-sync";

export type LocalNote = SyncedNote & {
  /** Changed on this phone and not sent yet. */
  dirty: boolean;
  deleted: boolean;
  /** When it was last changed (on this phone, or the server's version time). */
  at: number;
};

type Store = { notes: Record<string, LocalNote>; syncedAt: number };
export const NOTEBOOK_CHANGED = "pb-notebook-changed";

const keyFor = (userId: string) => `pb-notebook-v2:${userId}`;

/** A new note gets its account id when it's first synced: anything still holding the phone's id follows it. */
const renamed = new Map<string, string>();
export function currentId(id: string) {
  let now = id;
  for (let i = 0; i < 5 && renamed.has(now); i += 1) now = renamed.get(now) ?? now;
  return now;
}

function load(userId: string): Store {
  try {
    const raw = localStorage.getItem(keyFor(userId));
    if (raw) return JSON.parse(raw) as Store;
  } catch {
    /* unreadable: start empty (the account still has every synced note) */
  }
  return { notes: {}, syncedAt: 0 };
}
function save(userId: string, store: Store) {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}
function changed() {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(NOTEBOOK_CHANGED));
}

export const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** The notes on this phone (not the deleted ones), pinned first, then the newest. */
export function localNotes(userId: string): LocalNote[] {
  return Object.values(load(userId).notes)
    .filter((note) => !note.deleted)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at);
}
export function localNote(userId: string, id: string): LocalNote | null {
  const note = load(userId).notes[currentId(id)];
  return note && !note.deleted ? note : null;
}
export function waitingToSync(userId: string) {
  return Object.values(load(userId).notes).filter((note) => note.dirty).length;
}
export function everSynced(userId: string) {
  return load(userId).syncedAt > 0;
}

/** Make a new, empty note on the phone. */
export function newLocalNote(userId: string): LocalNote {
  const note: LocalNote = { id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, title: "", subtitle: "", phaneroo: "", kind: "personal", body: "", pinned: false, ver: 0, dirty: false, deleted: false, at: Date.now() };
  return note;
}

/** Save a note's words on the phone (instantly). Returns false if the phone's storage is full. */
export function putNote(userId: string, input: Pick<LocalNote, "id"> & Partial<LocalNote>): boolean {
  const note = { ...input, id: currentId(input.id) };
  const store = load(userId);
  const before = store.notes[note.id] ?? newLocalNote(userId);
  const next: LocalNote = { ...before, ...note, id: note.id, dirty: true, at: Date.now() };
  // An empty new note that was never sent isn't kept.
  if (next.id.startsWith("local-") && !next.title.trim() && !next.body.trim()) {
    delete store.notes[next.id];
  } else {
    store.notes[next.id] = next;
  }
  const ok = save(userId, store);
  changed();
  return ok;
}

export function pinNote(userId: string, given: string, pinned: boolean) {
  const id = currentId(given);
  const store = load(userId);
  const note = store.notes[id];
  if (!note) return;
  // Pinning doesn't move the note's "last changed" time.
  store.notes[id] = { ...note, pinned, dirty: true };
  save(userId, store);
  changed();
}

export function removeNote(userId: string, given: string) {
  const id = currentId(given);
  const store = load(userId);
  const note = store.notes[id];
  if (!note) return;
  if (id.startsWith("local-")) delete store.notes[id];
  else store.notes[id] = { ...note, deleted: true, dirty: true };
  save(userId, store);
  changed();
}

export function undoRemove(userId: string, note: LocalNote) {
  const store = load(userId);
  store.notes[note.id] = { ...note, deleted: false, dirty: true };
  save(userId, store);
  changed();
}

/** The old notebook (notes-offline.ts) kept unsent changes in an outbox: bring them in once. */
function bringOldOutbox(store: Store) {
  try {
    const raw = localStorage.getItem("porch-notes-outbox");
    if (!raw) return false;
    const box = JSON.parse(raw) as { id: string; title: string; subtitle: string; phaneroo: string; kind: string; body: string; at: number }[];
    for (const w of box) {
      const id = w.id.startsWith("local-") ? w.id : w.id;
      const there = store.notes[id];
      store.notes[id] = {
        id,
        title: w.title ?? "",
        subtitle: w.subtitle ?? "",
        phaneroo: w.phaneroo ?? "",
        kind: w.kind === "office" ? "office" : "personal",
        body: w.body ?? "",
        pinned: there?.pinned ?? false,
        // Its version is when it was written: a later change elsewhere keeps both.
        ver: there?.ver ?? (w.id.startsWith("local-") ? 0 : w.at),
        dirty: true,
        deleted: false,
        at: w.at,
      };
    }
    localStorage.removeItem("porch-notes-outbox");
    return box.length > 0;
  } catch {
    return false;
  }
}

export type SyncResult = { ok: boolean; offline: boolean; sent: number; both: number; error: string };
let running: Promise<SyncResult> | null = null;

/** Send this phone's changes, then bring every note from the account. Safe to call often. */
export function syncNotebook(userId: string): Promise<SyncResult> {
  if (!userId) return Promise.resolve({ ok: false, offline: false, sent: 0, both: 0, error: "" });
  if (running) return running;
  running = (async (): Promise<SyncResult> => {
    if (offline()) return { ok: false, offline: true, sent: 0, both: 0, error: "" };
    let store = load(userId);
    if (bringOldOutbox(store)) save(userId, store);
    let sent = 0;
    let both = 0;
    let error = "";
    try {
      for (const note of Object.values(store.notes).filter((n) => n.dirty)) {
        const result = await notebookPush({ data: { id: note.id, base: note.ver, title: note.title, subtitle: note.subtitle, phaneroo: note.phaneroo, kind: note.kind, body: note.body, pinned: note.pinned, deleted: note.deleted } });
        store = load(userId); // the person may have typed meanwhile
        const now = store.notes[note.id];
        const typedSince = now && now.at !== note.at;
        if (!result.ok) {
          error = result.error;
          continue;
        }
        sent += 1;
        if ("gone" in result && result.gone) {
          if (!typedSince) delete store.notes[note.id];
        } else if ("note" in result && result.note) {
          const fresh = result.note;
          if (note.id !== fresh.id) {
            delete store.notes[note.id];
            renamed.set(note.id, fresh.id);
          }
          store.notes[fresh.id] = typedSince
            ? { ...now, id: fresh.id, ver: fresh.ver } // keep what was typed since; it goes next time
            : { ...fresh, dirty: false, deleted: false, at: fresh.ver };
          if ("copy" in result && result.copy) {
            both += 1;
            store.notes[result.copy.id] = { ...result.copy, dirty: false, deleted: false, at: result.copy.ver };
          }
        }
        save(userId, store);
      }
      const all = await notebookAll();
      store = load(userId);
      const onServer = new Set(all.notes.map((n) => n.id));
      for (const fresh of all.notes) {
        const mine = store.notes[fresh.id];
        if (mine?.dirty) continue; // waiting to send: the phone's words stay
        store.notes[fresh.id] = { ...fresh, dirty: false, deleted: false, at: fresh.ver };
      }
      for (const note of Object.values(store.notes)) {
        // Deleted on another device (and not changed here): gone here too.
        if (!note.dirty && !note.id.startsWith("local-") && !onServer.has(note.id)) delete store.notes[note.id];
      }
      store.syncedAt = Date.now();
      save(userId, store);
      changed();
      return { ok: !error, offline: false, sent, both, error };
    } catch {
      changed();
      return { ok: false, offline: true, sent, both, error: "" };
    }
  })().finally(() => {
    running = null;
  });
  return running;
}
