// R4 (17 Dec 2026): My notebook, written fresh. /read/notebook lists your notes (search, New note,
// pinned first, Undo after deleting); /read/notebook/<id> is the writing page ("new" for a new note).
// Everything is saved on the phone at once and synced to the account when there's data; the small
// status says "Offline · saved on this phone", "Syncing…", "Synced", or what went wrong with Try again.
// On phones the writing page covers the whole screen and the app's bars step aside, so the menu can
// never rise over the keyboard while typing.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { reportProblem } from "@/lib/data/problems";
import { Bold, Check, ChevronLeft, CloudOff, Heading, List, ListOrdered, Pin, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { after, every } from "@/lib/data/live";
import { useBackLayer } from "@/lib/porch/back-stack";
import { addPrefix, applyFmt, dropPrefix, fmtAt, linesIn, marksToHtml, nextNumber, placeCaretAfter, plainOfMarks, readMarks, rowPrefix, selectNodes, setRowCode } from "@/lib/porch/note-markup";
import { Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { NOTEBOOK_CHANGED, currentId, everSynced, localNote, localNotes, newLocalNote, offline, pinNote, putNote, removeNote, syncNotebook, undoRemove, waitingToSync, type LocalNote } from "./notebook-store";
import { pictureIds, pictureSources } from "./note-pictures";

// ---------------- Keeping the notebook in step (one for the whole app) ----------------

type Status = "synced" | "offline" | "saving" | "problem";
type Sync = { status: Status; problem: string; both: number; loaded: boolean };
let state: Sync = { status: "saving", problem: "", both: 0, loaded: false };
const watchers = new Set<() => void>();
function setSync(next: Partial<Sync>) {
  state = { ...state, ...next };
  watchers.forEach((tell) => tell());
}

async function syncNow(me: string) {
  if (!me) return;
  if (offline()) return setSync({ status: "offline" });
  setSync({ status: "saving" });
  const result = await syncNotebook(me);
  const loaded = true;
  if (result.offline) setSync({ status: "offline", loaded: state.loaded || everSynced(me) });
  else if (!result.ok) setSync({ status: "problem", problem: result.error, loaded, both: state.both + result.both });
  else {
    // "Synced" only when the account has answered for every change on this phone. Words typed while
    // a save was on its way are sent straight after (not left for the 30-second retry).
    const waiting = waitingToSync(me);
    setSync({ status: waiting ? "saving" : "synced", problem: "", loaded, both: state.both + result.both });
    if (waiting) syncSoon(me);
  }
}
/** After a change: saved on the phone at once, sent a moment later. */
function syncSoon(me: string) {
  if (offline()) return setSync({ status: "offline" });
  setSync({ status: "saving" });
  after("notebook:sync", 1500, () => void syncNow(me));
}

/** The notes and the sync status. Syncs on opening, when data returns, and every 30 s while changes wait. */
function useNotebook(me: string) {
  const sync = useSyncExternalStore(
    (tell) => {
      watchers.add(tell);
      return () => watchers.delete(tell);
    },
    () => state,
    () => state,
  );
  const [notes, setNotes] = useState<LocalNote[]>([]);
  useEffect(() => {
    if (!me) return;
    const refresh = () => setNotes(localNotes(me));
    const online = () => void syncNow(me);
    const off = () => setSync({ status: "offline" });
    refresh();
    setSync({ loaded: state.loaded || everSynced(me) });
    void syncNow(me);
    window.addEventListener(NOTEBOOK_CHANGED, refresh);
    window.addEventListener("online", online);
    window.addEventListener("offline", off);
    const stop = every(
      "notebook:retry",
      30_000,
      () => {
        if (waitingToSync(me)) void syncNow(me);
      },
      { hidden: 0 },
    );
    return () => {
      window.removeEventListener(NOTEBOOK_CHANGED, refresh);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", off);
      stop();
    };
  }, [me]);
  return { notes, ...sync, retry: () => void syncNow(me), soon: () => syncSoon(me) };
}

function SyncStatus({ status, problem, onRetry }: { status: Status; problem: string; onRetry: () => void }) {
  if (status === "offline")
    return (
      <span className="rd-sync is-offline" role="status">
        <CloudOff size={14} aria-hidden="true" /> Offline · saved on this phone
      </span>
    );
  if (status === "saving")
    return (
      <span className="rd-sync" role="status">
        <RefreshCw size={14} aria-hidden="true" className="rd-spin" /> Syncing…
      </span>
    );
  if (status === "problem")
    return (
      <button type="button" className="rd-sync is-problem" onClick={onRetry} title={problem}>
        Saved on this phone · {problem || "not synced yet"} · Try again
      </button>
    );
  return (
    <span className="rd-sync is-synced" role="status">
      <Check size={14} aria-hidden="true" /> Synced
    </span>
  );
}

const lines = (body: string) =>
  plainOfMarks(body)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
function firstLine(note: LocalNote) {
  const all = lines(note.body);
  return (note.title.trim() ? all[0] : all[1]) ?? "";
}
function when(at: number) {
  const d = new Date(at);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === new Date(now.getTime() - 86400000).toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, d.getFullYear() === now.getFullYear() ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
}

// ---------------- The list ----------------

/** A deleted note, for Undo on the list (kept while the app is open). */
let lastDeleted: LocalNote | null = null;

export function NotebookList() {
  const me = useMe();
  const book = useNotebook(me.id);
  const router = useRouter();
  // The page for writing a note is fetched now, while there's data, so it opens with none too.
  useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    void router.preloadRoute({ to: "/read/notebook/$noteId", params: { noteId: "new" } }).catch((error: unknown) => reportProblem("notebook:ready", error));
  }, [router]);
  const [query, setQuery] = useState("");
  const [undo, setUndo] = useState<LocalNote | null>(null);

  useEffect(() => {
    if (!lastDeleted) return;
    setUndo(lastDeleted);
    lastDeleted = null;
    return after("notebook:undo", 7000, () => setUndo(null));
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? book.notes.filter((n) => `${n.title}\n${plainOfMarks(n.body)}`.toLowerCase().includes(q)) : book.notes;
  }, [book.notes, query]);
  const pinned = shown.filter((n) => n.pinned);
  const rest = shown.filter((n) => !n.pinned);
  const row = (note: LocalNote) => (
    <Link key={note.id} to="/read/notebook/$noteId" params={{ noteId: note.id }} className="rd-note-row">
      <span className="rd-note-top">
        <b>{note.title.trim() || lines(note.body)[0] || "Untitled note"}</b>
        <small>{when(note.at)}</small>
      </span>
      <span className="rd-note-line">
        {note.pinned ? <Pin size={13} aria-label="pinned" className="rd-note-pin" /> : null}
        {firstLine(note) || <i>No more words</i>}
        {note.dirty ? <CloudOff size={13} aria-label="Not synced yet" className="rd-note-wait" /> : null}
      </span>
    </Link>
  );

  return (
    <div className="rd-notebook rd-column">
      <div className="rd-note-head">
        <h1 className="rd-h1">My notebook</h1>
        <SyncStatus status={book.status} problem={book.problem} onRetry={book.retry} />
      </div>
      <div className="rd-note-tools">
        <label className="rd-note-search">
          <Search size={18} aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your notes" aria-label="Search your notes" />
        </label>
        <Link to="/read/notebook/$noteId" params={{ noteId: "new" }} className="ui-btn rd-note-new" aria-label="New note">
          <Plus size={18} aria-hidden="true" /> New note
        </Link>
      </div>
      {book.both ? (
        <p className="rd-notice" role="status">
          A note was changed on this phone and on another device, so both versions are kept. Look for &quot;(copy from this phone)&quot;.{" "}
          <button type="button" className="rd-link" onClick={() => setSync({ both: 0 })}>
            OK
          </button>
        </p>
      ) : null}
      {undo ? (
        <p className="rd-notice" role="status">
          Note deleted.{" "}
          <button
            type="button"
            className="rd-link"
            onClick={() => {
              undoRemove(me.id, undo);
              setUndo(null);
              book.soon();
            }}
          >
            Undo
          </button>
        </p>
      ) : null}
      {pinned.length ? <p className="rd-sec">Pinned</p> : null}
      {pinned.map(row)}
      {pinned.length && rest.length ? <p className="rd-sec">Notes</p> : null}
      {rest.map(row)}
      {!shown.length ? (
        <div className="rd-card rd-empty">
          {query ? (
            <p>No note has &quot;{query}&quot; in it.</p>
          ) : !book.loaded && book.status === "offline" ? (
            <p>No data, and this phone hasn&apos;t kept your notes yet. You can still write a new one: it&apos;s saved here and synced later.</p>
          ) : !book.loaded ? (
            <p role="status">Bringing your notes…</p>
          ) : (
            <>
              <p className="rd-empty-title">No notes yet</p>
              <p>Write sermon notes, prayers and thoughts. They&apos;re kept on this phone, so they work with no data too.</p>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

// ---------------- The writing page ----------------

type Tool = "b" | "h" | "bullet" | "number";
const TOOLS: { tool: Tool; label: string; icon: ReactNode }[] = [
  { tool: "b", label: "Bold", icon: <Bold size={18} /> },
  { tool: "h", label: "Heading", icon: <Heading size={18} /> },
  { tool: "bullet", label: "Bullet list", icon: <List size={18} /> },
  { tool: "number", label: "Numbered list", icon: <ListOrdered size={18} /> },
];

/** The app's bars step aside while writing (phones), and the page fits the screen above the keyboard. */
function useWritingPage() {
  useEffect(() => {
    document.body.classList.add("pb-writing");
    const view = window.visualViewport;
    const fit = () => document.documentElement.style.setProperty("--rd-visible", `${Math.round(view?.height ?? window.innerHeight)}px`);
    fit();
    view?.addEventListener("resize", fit);
    return () => {
      document.body.classList.remove("pb-writing");
      view?.removeEventListener("resize", fit);
      document.documentElement.style.removeProperty("--rd-visible");
    };
  }, []);
}

export function NoteEditor({ noteId }: { noteId: string }) {
  const me = useMe();
  const navigate = useNavigate();
  const book = useNotebook(me.id);
  const [id, setId] = useState(() => (noteId === "new" ? newLocalNote(me.id).id : noteId));
  const [title, setTitleShown] = useState("");
  // The title as it is now, even before the screen shows it (a save can come before the next paint).
  const titleNow = useRef("");
  const setTitle = (text: string) => {
    titleNow.current = text;
    setTitleShown(text);
  };
  const [pinned, setPinned] = useState(false);
  const [asking, setAsking] = useState(false);
  const [on, setOn] = useState<Set<Tool>>(new Set());
  const [full, setFull] = useState(false);
  const [missing, setMissing] = useState(false);
  const editor = useRef<HTMLDivElement | null>(null);
  const titleBox = useRef<HTMLInputElement | null>(null);
  const idRef = useRef(id);
  idRef.current = id;
  useWritingPage();

  // Open the note's words (with its pictures, through signed links or the copy on this phone).
  useEffect(() => {
    if (!me.id) return;
    const note = noteId === "new" ? null : localNote(me.id, noteId);
    if (noteId !== "new" && !note) {
      gone.current = true;
      setMissing(true);
      return;
    }
    setTitle(note?.title ?? "");
    setPinned(note?.pinned ?? false);
    const body = note?.body ?? "";
    if (editor.current) editor.current.innerHTML = marksToHtml(body, () => "");
    // A new, empty note starts in the title, unless the person has already tapped somewhere else.
    // (A plain timer: the shared clock ticks once a second, and a late jump moved the cursor mid-word.)
    const toTitle = !note?.title && !note?.body ? window.setTimeout(() => {
      const now = document.activeElement;
      if (!now || now === document.body) titleBox.current?.focus();
    }, 60) : 0;
    const ids = pictureIds(body);
    if (!ids.length) return () => window.clearTimeout(toTitle);
    let live = true;
    const made: string[] = [];
    void pictureSources(me.id, ids).then((shown) => {
      made.push(...Object.values(shown));
      if (!live) return;
      editor.current?.querySelectorAll<HTMLElement>("[data-pic]").forEach((box) => {
        const src = shown[box.dataset.pic ?? ""];
        if (!src) return box.classList.add("is-missing");
        box.classList.remove("is-missing");
        box.innerHTML = "";
        const img = document.createElement("img");
        img.src = src;
        img.alt = "";
        box.appendChild(img);
      });
    });
    return () => {
      window.clearTimeout(toTitle);
      live = false;
      made.forEach((url) => URL.revokeObjectURL(url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.id, noteId]);

  // A new note that was synced gets its account id: follow it.
  useEffect(() => {
    const follow = () => {
      const now = currentId(idRef.current);
      if (now !== idRef.current) setId(now);
    };
    window.addEventListener(NOTEBOOK_CHANGED, follow);
    return () => window.removeEventListener(NOTEBOOK_CHANGED, follow);
  }, []);

  /** Set once the note is deleted (or was never here): nothing more is kept. */
  const gone = useRef(false);
  const keepNow = useCallback(() => {
    const root = editor.current;
    if (!me.id || gone.current || !root) return;
    const title = titleNow.current.slice(0, 60);
    const body = readMarks(root);
    // Only opened and read: nothing to save (its date stays, nothing to sync).
    const was = localNote(me.id, idRef.current);
    if (was && was.title === title && was.body === body) return;
    const ok = putNote(me.id, { id: idRef.current, title, body });
    setFull(!ok);
    syncSoon(me.id);
  }, [me.id]);
  // Kept on the phone a moment after the last key (a plain timer: the shared clock ticks once a second,
  // which left up to ~1.4 s of words only on the screen; closing the app then lost them).
  const keepTimer = useRef(0);
  const keep = useCallback(() => {
    window.clearTimeout(keepTimer.current);
    keepTimer.current = window.setTimeout(keepNow, 300);
  }, [keepNow]);
  useEffect(() => () => window.clearTimeout(keepTimer.current), []);

  const back = () => {
    keepNow();
    void navigate({ to: "/read/notebook" });
  };
  // Leaving the page any other way (a tab, the phone's Back) keeps the words too, while they're still on the page.
  const keepLatest = useRef(keepNow);
  keepLatest.current = keepNow;
  useLayoutEffect(() => () => keepLatest.current(), []);

  function selectionIn(): Range | null {
    const root = editor.current;
    const sel = window.getSelection();
    if (!root || !sel || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    return root.contains(range.commonAncestorContainer) ? range : null;
  }
  function look() {
    const root = editor.current;
    const range = selectionIn();
    if (!root || !range) return setOn(new Set());
    const next = new Set<Tool>();
    if (fmtAt(root, range.startContainer).has("b")) next.add("b");
    const row = linesIn(root, range)[0];
    if (row?.dataset.line?.includes("h")) next.add("h");
    const prefix = row ? rowPrefix(row) : "";
    if (prefix.startsWith("•")) next.add("bullet");
    if (/^\d/.test(prefix)) next.add("number");
    setOn(next);
  }
  function use(tool: Tool) {
    const root = editor.current;
    if (!root) return;
    let range = selectionIn();
    if (!range) {
      root.focus();
      range = selectionIn();
      if (!range) return;
    }
    if (tool === "b") {
      if (range.collapsed) {
        // No words chosen: the word at the cursor.
        const sel = window.getSelection() as Selection & { modify?: (a: string, d: string, g: string) => void };
        sel.modify?.("move", "backward", "word");
        sel.modify?.("extend", "forward", "word");
        range = selectionIn();
        if (!range || range.collapsed || !range.toString().trim()) return;
      }
      selectNodes(applyFmt(root, range, "b"));
    } else if (tool === "h") {
      linesIn(root, range).forEach((row) => setRowCode(row, "h"));
    } else {
      const rows = linesIn(root, range);
      const allHave = rows.every((row) => (tool === "number" ? /^\d/.test(rowPrefix(row)) : rowPrefix(row).startsWith("•")));
      rows.forEach((row) => {
        dropPrefix(row);
        if (!allHave) addPrefix(row, tool, tool === "number" ? nextNumber(row) : 1);
      });
      const last = rows[rows.length - 1];
      if (last) placeCaretAfter(last);
    }
    look();
    keep();
  }
  /** Enter on a list line starts the next one the same way; Enter on an empty one ends the list. */
  function carryList() {
    const root = editor.current;
    const range = selectionIn();
    if (!root || !range) return;
    const row = linesIn(root, range)[0];
    const above = row?.previousElementSibling;
    if (!row || !(above instanceof HTMLElement)) return;
    if (row.dataset.line?.includes("h")) setRowCode(row, "h");
    const prefix = rowPrefix(above);
    if (!prefix || rowPrefix(row)) return;
    if (!(above.textContent ?? "").slice(prefix.length).trim()) {
      dropPrefix(above);
      if (!above.childNodes.length) above.appendChild(document.createElement("br"));
      return;
    }
    if (/^\d/.test(prefix)) addPrefix(row, "number", nextNumber(row));
    else if (prefix.startsWith("•")) addPrefix(row, "bullet");
    placeCaretAfter(row);
  }

  useBackLayer(asking, () => setAsking(false), "notebook:delete");

  if (missing) {
    return (
      <div className="rd-write">
        <div className="rd-write-bar">
          <Link to="/read/notebook" className="rd-icon" aria-label="Back to my notes">
            <ChevronLeft size={24} />
          </Link>
        </div>
        <p className="rd-card rd-empty">This note isn&apos;t on this phone. It may have been deleted on another device.</p>
      </div>
    );
  }

  return (
    <div className="rd-write">
      <header className="rd-write-bar">
        <button type="button" className="rd-icon" aria-label="Back to my notes" onClick={back}>
          <ChevronLeft size={24} />
        </button>
        <SyncStatus status={book.status} problem={book.problem} onRetry={book.retry} />
        <span className="rd-spacer" />
        <button
          type="button"
          className={`rd-icon${pinned ? " is-on" : ""}`}
          aria-label={pinned ? "Unpin this note" : "Pin this note"}
          aria-pressed={pinned}
          onClick={() => {
            keepNow();
            pinNote(me.id, idRef.current, !pinned);
            setPinned(!pinned);
            syncSoon(me.id);
          }}
        >
          <Pin size={20} />
        </button>
        <button type="button" className="rd-icon" aria-label="Delete this note" onClick={() => setAsking(true)}>
          <Trash2 size={20} />
        </button>
      </header>
      {asking ? (
        <div className="rd-ask" role="alertdialog" aria-label="Delete this note?">
          <p>Delete this note?</p>
          <button
            type="button"
            className="ui-btn is-danger"
            onClick={() => {
              keepNow();
              const note = localNote(me.id, idRef.current);
              gone.current = true;
              removeNote(me.id, idRef.current);
              lastDeleted = note;
              syncSoon(me.id);
              void navigate({ to: "/read/notebook", replace: true });
            }}
          >
            Delete
          </button>
          <button type="button" className="ui-btn is-quiet" onClick={() => setAsking(false)}>
            Keep it
          </button>
        </div>
      ) : null}
      {full ? <Said text="This phone's storage is full: the note can't be saved here. Connect to data to sync it." bad /> : null}
      <div className="rd-write-tools" role="toolbar" aria-label="Formatting">
        {TOOLS.map((item) => (
          <button
            key={item.tool}
            type="button"
            className={`rd-tool${on.has(item.tool) ? " is-on" : ""}`}
            aria-label={item.label}
            aria-pressed={on.has(item.tool)}
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => use(item.tool)}
          >
            {item.icon}
          </button>
        ))}
      </div>
      <div className="rd-write-paper">
        <input
          ref={titleBox}
          className="rd-note-title"
          value={title}
          maxLength={60}
          placeholder="Title"
          aria-label="Title"
          onChange={(e) => {
            setTitle(e.target.value);
            keep();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              editor.current?.focus();
            }
          }}
        />
        <div
          ref={editor}
          className="rd-note-body nb-sheet"
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Your note"
          data-placeholder="Start writing…"
          onInput={(e) => {
            const kind = (e.nativeEvent as InputEvent).inputType;
            if (kind === "insertParagraph" || kind === "insertLineBreak") carryList();
            keep();
          }}
          onKeyUp={look}
          onMouseUp={look}
          onFocus={look}
          onBlur={keepNow}
        />
      </div>
    </div>
  );
}
