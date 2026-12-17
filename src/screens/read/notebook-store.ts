// R4 (17 Dec 2026): My notebook, written fresh. Notes are saved on the phone first, filed under the
// person signed in (`lasting`, lib/data/phone.ts), so they're written and read with no data, kept
// through updates, and never opened for anyone else on the same phone. Changes go to the account
// whenever there's data (notebook-sync.ts keeps both versions if a note was changed in two places).
// The notebook kept by older versions ("pb-notebook-v2:<id>") is brought in once.

import { lasting } from "@/lib/data/phone";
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
const NAME = "notebook";

/** A new note gets its account id when it's first synced: anything still holding the phone's id follows it. */
const renamed = new Map<string, string>();
export function currentId(id: string) {
  let now = id;
  for (let i = 0; i < 5 && renamed.has(now); i += 1) now = renamed.get(now) ?? now;
  return now;
}

function load(me: string): Store {
  if (!me) return { notes: {}, syncedAt: 0 };
  const kept = lasting.get<Store>(NAME);
  if (kept && typeof kept === "object" && kept.notes) return kept;
  // Older versions kept the notebook under its own name: move it in, once.
  const old = `pb-notebook-v2:${me}`;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(old);
  } catch {
    return { notes: {}, syncedAt: 0 }; // storage refused (private mode)
  }
  if (!raw) return { notes: {}, syncedAt: 0 };
  try {
    const store = JSON.parse(raw) as Store;
    if (store?.notes && lasting.set(NAME, store)) localStorage.removeItem(old);
    return store?.notes ? store : { notes: {}, syncedAt: 0 };
  } catch {
    return { notes: {}, syncedAt: 0 }; // unreadable: the account still has every synced note
  }
}
function save(store: Store) {
  return lasting.set(NAME, store);
}
function changed() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(NOTEBOOK_CHANGED));
}

export const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** The notes on this phone (not the deleted ones), pinned first, then the newest. */
export function localNotes(me: string): LocalNote[] {
  return Object.values(load(me).notes)
    .filter((note) => !note.deleted)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at);
}
export function localNote(me: string, id: string): LocalNote | null {
  const note = load(me).notes[currentId(id)];
  return note && !note.deleted ? note : null;
}
export function waitingToSync(me: string) {
  return Object.values(load(me).notes).filter((note) => note.dirty).length;
}
export function everSynced(me: string) {
  return load(me).syncedAt > 0;
}

/** A new, empty note (kept once it has words). */
export function newLocalNote(_me: string): LocalNote {
  return { id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, title: "", subtitle: "", phaneroo: "", kind: "personal", body: "", pinned: false, ver: 0, dirty: false, deleted: false, at: Date.now() };
}

/** Save a note's words on the phone, at once. False when the phone's storage is full. */
export function putNote(me: string, input: Pick<LocalNote, "id"> & Partial<LocalNote>): boolean {
  const id = currentId(input.id);
  const store = load(me);
  const before = store.notes[id] ?? newLocalNote(me);
  const next: LocalNote = { ...before, ...input, id, dirty: true, at: Date.now() };
  // An empty new note that was never sent isn't kept.
  if (id.startsWith("local-") && !next.title.trim() && !next.body.trim()) delete store.notes[id];
  else store.notes[id] = next;
  const ok = save(store);
  changed();
  return ok;
}

export function pinNote(me: string, given: string, pinned: boolean) {
  const id = currentId(given);
  const store = load(me);
  const note = store.notes[id];
  if (!note) return false;
  // Pinning doesn't move the note's "last changed" time.
  store.notes[id] = { ...note, pinned, dirty: true };
  const ok = save(store);
  changed();
  return ok;
}

export function removeNote(me: string, given: string) {
  const id = currentId(given);
  const store = load(me);
  const note = store.notes[id];
  if (!note) return;
  if (id.startsWith("local-")) delete store.notes[id];
  else store.notes[id] = { ...note, deleted: true, dirty: true };
  save(store);
  changed();
}

export function undoRemove(me: string, note: LocalNote) {
  const store = load(me);
  store.notes[note.id] = { ...note, deleted: false, dirty: true };
  save(store);
  changed();
}

export type SyncResult = { ok: boolean; offline: boolean; sent: number; both: number; error: string };
let running: Promise<SyncResult> | null = null;

/** Send this phone's changes, then bring every note from the account. Safe to call often. */
export function syncNotebook(me: string): Promise<SyncResult> {
  if (!me) return Promise.resolve({ ok: false, offline: false, sent: 0, both: 0, error: "" });
  if (running) return running;
  running = (async (): Promise<SyncResult> => {
    if (offline()) return { ok: false, offline: true, sent: 0, both: 0, error: "" };
    let store = load(me);
    let sent = 0;
    let both = 0;
    let error = "";
    try {
      for (const note of Object.values(store.notes).filter((n) => n.dirty)) {
        const result = await notebookPush({ data: { id: note.id, base: note.ver, title: note.title, subtitle: note.subtitle, phaneroo: note.phaneroo, kind: note.kind, body: note.body, pinned: note.pinned, deleted: note.deleted } });
        store = load(me); // the person may have typed meanwhile
        const now = store.notes[note.id];
        const typedSince = Boolean(now) && now.at !== note.at;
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
          // Words typed since stay, and go next time.
          store.notes[fresh.id] = typedSince ? { ...now, id: fresh.id, ver: fresh.ver } : { ...fresh, dirty: false, deleted: false, at: fresh.ver };
          if ("copy" in result && result.copy) {
            both += 1;
            store.notes[result.copy.id] = { ...result.copy, dirty: false, deleted: false, at: result.copy.ver };
          }
        }
        save(store);
      }
      const all = await notebookAll();
      store = load(me);
      const onServer = new Set(all.notes.map((n) => n.id));
      for (const fresh of all.notes) {
        if (store.notes[fresh.id]?.dirty) continue; // waiting to send: the phone's words stay
        store.notes[fresh.id] = { ...fresh, dirty: false, deleted: false, at: fresh.ver };
      }
      // Deleted on another device (and not changed here): gone here too.
      for (const note of Object.values(store.notes)) if (!note.dirty && !note.id.startsWith("local-") && !onServer.has(note.id)) delete store.notes[note.id];
      store.syncedAt = Date.now();
      save(store);
      changed();
      return { ok: !error, offline: false, sent, both, error };
    } catch (problem) {
      changed();
      // Lost the connection on the way: everything stays saved on the phone.
      if (offline() || /fetch|network|load failed/i.test(String(problem))) return { ok: false, offline: true, sent, both, error: "" };
      return { ok: false, offline: false, sent, both, error: "Couldn't sync just now." };
    }
  })().finally(() => {
    running = null;
  });
  return running;
}
