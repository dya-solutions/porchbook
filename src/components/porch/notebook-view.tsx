// 12 Dec 2026 (JT): My notebook, redesigned in the Porchbook brand.
//   The list: search, "+ New note", and each note's title, first line and date (pinned notes first).
//   The writing page: Back, title, simple formatting (bold, heading, bullet and numbered lists),
//   pin and delete. Everything is saved on the phone as you type (notebook-store.ts) and synced to
//   the account when there's data; a small status says "Offline · saved on this phone" or "Synced".
// The old notebook (notebook-page.tsx) is kept, switched off (on-hold.ts: oldNotebook).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bold, ChevronLeft, CloudOff, Check, Heading, List, ListOrdered, Pin, Plus, Search, Trash2, RefreshCw } from "lucide-react";
import { useBackLayer } from "@/lib/porch/back-stack";
import {
  addPrefix,
  applyFmt,
  dropPrefix,
  fmtAt,
  linesIn,
  marksToHtml,
  nextNumber,
  placeCaretAfter,
  plainOfMarks,
  readMarks,
  rowPrefix,
  selectNodes,
  setRowCode,
} from "@/lib/porch/note-markup";
import {
  NOTEBOOK_CHANGED,
  currentId,
  everSynced,
  localNote,
  localNotes,
  newLocalNote,
  offline,
  pinNote,
  putNote,
  removeNote,
  syncNotebook,
  undoRemove,
  waitingToSync,
  type LocalNote,
} from "@/lib/porch/notebook-store";

type Status = "synced" | "offline" | "saving" | "problem";

/** The words of a note without its formatting codes, line by line. */
function lines(body: string) {
  return plainOfMarks(body)
    .replace(/▣/g, "")
    .split("\n")
    .map((line) => line.replace(/^(•|\d{1,3}\.|[☐☑])\s*/, "").trim())
    .filter(Boolean);
}
function firstLine(note: LocalNote) {
  const all = lines(note.body);
  const first = all[0] === note.title.trim() ? all[1] : all[0];
  return first ?? "";
}
function when(at: number) {
  const d = new Date(at);
  if (!at || Number.isNaN(d.getTime())) return "";
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const yesterday = new Date(now.getTime() - 86400000);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, d.getFullYear() === now.getFullYear() ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
}

/** Keeps the notebook in step: syncs at the start, when data returns, and a moment after each change. */
function useNotebook(userId: string) {
  const [notes, setNotes] = useState<LocalNote[]>(() => (userId ? localNotes(userId) : []));
  const [status, setStatus] = useState<Status>(() => (offline() ? "offline" : "saving"));
  const [problem, setProblem] = useState("");
  const [both, setBoth] = useState(0);
  const [loaded, setLoaded] = useState(() => (userId ? everSynced(userId) : false));
  const timer = useRef(0);

  const sync = useCallback(async () => {
    if (!userId) return;
    if (offline()) {
      setStatus("offline");
      return;
    }
    setStatus("saving");
    const result = await syncNotebook(userId);
    setLoaded(true);
    if (result.both) setBoth((n) => n + result.both);
    if (result.offline) setStatus("offline");
    else if (!result.ok) {
      setStatus("problem");
      setProblem(result.error);
    } else {
      setProblem("");
      setStatus(waitingToSync(userId) ? "saving" : "synced");
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const refresh = () => setNotes(localNotes(userId));
    const online = () => void sync();
    const off = () => setStatus("offline");
    window.addEventListener(NOTEBOOK_CHANGED, refresh);
    window.addEventListener("online", online);
    window.addEventListener("offline", off);
    const every = window.setInterval(() => {
      if (waitingToSync(userId)) void sync();
    }, 30000);
    refresh();
    void sync();
    return () => {
      window.removeEventListener(NOTEBOOK_CHANGED, refresh);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", off);
      window.clearInterval(every);
    };
  }, [userId, sync]);

  /** After a change: shown as saved on the phone at once, sent a moment later. */
  const soon = useCallback(() => {
    window.clearTimeout(timer.current);
    if (offline()) {
      setStatus("offline");
      return;
    }
    setStatus("saving");
    timer.current = window.setTimeout(() => void sync(), 1500);
  }, [sync]);

  return { notes, status, problem, both, clearBoth: () => setBoth(0), loaded, sync, soon };
}

export function SyncStatus({ status, problem, onRetry }: { status: Status; problem: string; onRetry: () => void }) {
  if (status === "offline") {
    return (
      <span className="nbk-status is-offline" role="status">
        <CloudOff size={14} aria-hidden="true" /> Offline · saved on this phone
      </span>
    );
  }
  if (status === "saving") {
    return (
      <span className="nbk-status" role="status">
        <RefreshCw size={14} aria-hidden="true" className="nbk-spin" /> Syncing…
      </span>
    );
  }
  if (status === "problem") {
    return (
      <button type="button" className="nbk-status is-problem" onClick={onRetry} title={problem}>
        Saved on this phone · {problem ? problem : "not synced yet"} · Try again
      </button>
    );
  }
  return (
    <span className="nbk-status is-synced" role="status">
      <Check size={14} aria-hidden="true" /> Synced
    </span>
  );
}

/** Read → My notebook. */
export function Notebook({ userId, onBack }: { userId: string; onBack: () => void }) {
  const book = useNotebook(userId);
  const [openId, setOpenId] = useState<string | null>(null);
  const [fresh, setFresh] = useState<LocalNote | null>(null);
  const [query, setQuery] = useState("");
  const [undo, setUndo] = useState<LocalNote | null>(null);

  useBackLayer(true, onBack, "notebook");

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return book.notes;
    return book.notes.filter((note) => `${note.title}\n${plainOfMarks(note.body)}`.toLowerCase().includes(q));
  }, [book.notes, query]);

  useEffect(() => {
    if (!undo) return;
    const t = window.setTimeout(() => setUndo(null), 7000);
    return () => window.clearTimeout(t);
  }, [undo]);

  if (openId) {
    return (
      <NoteEditor
        userId={userId}
        id={openId}
        start={fresh}
        status={book.status}
        problem={book.problem}
        onRetry={() => void book.sync()}
        onChange={book.soon}
        onBack={() => {
          setOpenId(null);
          setFresh(null);
          void book.sync();
        }}
        onDeleted={(note) => {
          setOpenId(null);
          setFresh(null);
          setUndo(note);
          book.soon();
        }}
      />
    );
  }

  const pinned = shown.filter((n) => n.pinned);
  const rest = shown.filter((n) => !n.pinned);
  const row = (note: LocalNote) => (
    <button key={note.id} type="button" className="nbk-row" onClick={() => setOpenId(note.id)}>
      <span className="nbk-row-top">
        <b className="nbk-row-title">{note.title.trim() || lines(note.body)[0] || "Untitled note"}</b>
        <small className="nbk-row-date">{when(note.at)}</small>
      </span>
      <span className="nbk-row-line">
        {note.pinned ? <Pin size={13} aria-label="Pinned" className="nbk-row-pin" /> : null}
        {firstLine(note) || <i>No more words</i>}
        {note.dirty ? <CloudOff size={13} aria-label="Not synced yet" className="nbk-row-wait" /> : null}
      </span>
    </button>
  );

  return (
    <div className="pb nbk fixed inset-0 z-[80]">
      <header className="nbk-bar">
        <button type="button" className="nbk-icon" aria-label="Back" onClick={onBack}>
          <ChevronLeft size={24} />
        </button>
        <h1 className="nbk-h1">My notebook</h1>
        <SyncStatus status={book.status} problem={book.problem} onRetry={() => void book.sync()} />
      </header>
      <div className="nbk-scroll">
        <div className="nbk-tools">
          <label className="nbk-search">
            <Search size={18} aria-hidden="true" />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search your notes" aria-label="Search your notes" />
          </label>
          <button
            type="button"
            className="pb-btn nbk-new"
            aria-label="New note"
            onClick={() => {
              const note = newLocalNote(userId);
              setFresh(note);
              setOpenId(note.id);
            }}
          >
            <Plus size={18} aria-hidden="true" /> New<span className="nbk-new-word"> note</span>
          </button>
        </div>
        {book.both ? (
          <p className="nbk-notice" role="status">
            A note was changed on this phone and on another device, so both versions are kept. Look for &quot;(copy from this phone)&quot;.{" "}
            <button type="button" className="nbk-link" onClick={book.clearBoth}>
              OK
            </button>
          </p>
        ) : null}
        {undo ? (
          <p className="nbk-notice" role="status">
            Note deleted.{" "}
            <button
              type="button"
              className="nbk-link"
              onClick={() => {
                undoRemove(userId, undo);
                setUndo(null);
                book.soon();
              }}
            >
              Undo
            </button>
          </p>
        ) : null}
        {pinned.length ? <p className="nbk-sec">Pinned</p> : null}
        {pinned.map(row)}
        {pinned.length && rest.length ? <p className="nbk-sec">Notes</p> : null}
        {rest.map(row)}
        {!shown.length ? (
          <div className="nbk-empty">
            {query ? (
              <p>No note has &quot;{query}&quot; in it.</p>
            ) : !book.loaded && book.status === "offline" ? (
              <p>No data, and this phone hasn&apos;t kept your notes yet. You can still write a new one: it&apos;s saved here and synced later.</p>
            ) : !book.loaded ? (
              <p>Bringing your notes…</p>
            ) : (
              <>
                <p className="nbk-empty-title">No notes yet</p>
                <p>Write sermon notes, prayers and thoughts. They&apos;re kept on this phone, so they work with no data too.</p>
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

type Tool = "b" | "h" | "bullet" | "number";

/** The writing page. */
function NoteEditor({
  userId,
  id,
  start,
  status,
  problem,
  onRetry,
  onChange,
  onBack,
  onDeleted,
}: {
  userId: string;
  id: string;
  start: LocalNote | null;
  status: Status;
  problem: string;
  onRetry: () => void;
  onChange: () => void;
  onBack: () => void;
  onDeleted: (note: LocalNote) => void;
}) {
  const [noteId, setNoteId] = useState(id);
  const first = useRef<LocalNote | null>(start ?? localNote(userId, id));
  const [title, setTitle] = useState(first.current?.title ?? "");
  const [pinned, setPinned] = useState(first.current?.pinned ?? false);
  const [asking, setAsking] = useState(false);
  const [on, setOn] = useState<Set<Tool>>(new Set());
  const [full, setFull] = useState(false);
  const editor = useRef<HTMLDivElement | null>(null);
  const saveTimer = useRef(0);
  const idRef = useRef(id);
  idRef.current = noteId;

  useEffect(() => {
    if (editor.current) editor.current.innerHTML = marksToHtml(first.current?.body ?? "");
    if (!first.current?.title && !first.current?.body) window.setTimeout(() => document.querySelector<HTMLInputElement>(".nbk-title")?.focus(), 60);
  }, []);

  // A new note that was synced gets its account id: follow it.
  useEffect(() => {
    const follow = () => {
      const now = currentId(idRef.current);
      if (now !== idRef.current) setNoteId(now);
    };
    window.addEventListener(NOTEBOOK_CHANGED, follow);
    return () => window.removeEventListener(NOTEBOOK_CHANGED, follow);
  }, []);

  const keep = useCallback(
    (now = false) => {
      window.clearTimeout(saveTimer.current);
      const go = () => {
        const body = readMarks(editor.current);
        const titleNow = (document.querySelector<HTMLInputElement>(".nbk-title")?.value ?? "").slice(0, 60);
        const ok = putNote(userId, { id: idRef.current, title: titleNow, body });
        setFull(!ok);
        onChange();
      };
      if (now) go();
      else saveTimer.current = window.setTimeout(go, 350);
    },
    [userId, onChange],
  );

  const back = () => {
    keep(true);
    onBack();
  };
  useBackLayer(true, back, "note");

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
        // No words chosen: make the word at the cursor bold.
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
      const allHave = rows.every((row) => {
        const prefix = rowPrefix(row);
        return tool === "number" ? /^\d/.test(prefix) : prefix.startsWith("•");
      });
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

  const tools: { tool: Tool; label: string; icon: React.ReactNode }[] = [
    { tool: "b", label: "Bold", icon: <Bold size={18} /> },
    { tool: "h", label: "Heading", icon: <Heading size={18} /> },
    { tool: "bullet", label: "Bullet list", icon: <List size={18} /> },
    { tool: "number", label: "Numbered list", icon: <ListOrdered size={18} /> },
  ];

  return (
    <div className="pb nbk fixed inset-0 z-[80]">
      <header className="nbk-bar">
        <button type="button" className="nbk-icon" aria-label="Back to my notes" onClick={back}>
          <ChevronLeft size={24} />
        </button>
        <SyncStatus status={status} problem={problem} onRetry={onRetry} />
        <span className="nbk-bar-keys">
          <button
            type="button"
            className={`nbk-icon${pinned ? " is-on" : ""}`}
            aria-label={pinned ? "Unpin this note" : "Pin this note"}
            aria-pressed={pinned}
            onClick={() => {
              keep(true);
              pinNote(userId, idRef.current, !pinned);
              setPinned(!pinned);
              onChange();
            }}
          >
            <Pin size={20} />
          </button>
          <button type="button" className="nbk-icon" aria-label="Delete this note" onClick={() => setAsking(true)}>
            <Trash2 size={20} />
          </button>
        </span>
      </header>
      {asking ? (
        <div className="nbk-ask" role="alertdialog" aria-label="Delete this note?">
          <p>Delete this note?</p>
          <span>
            <button
              type="button"
              className="pb-btn nbk-danger"
              onClick={() => {
                keep(true);
                const note = localNote(userId, idRef.current);
                removeNote(userId, idRef.current);
                onDeleted(note ?? { ...newLocalNote(userId), id: idRef.current });
              }}
            >
              Delete
            </button>
            <button type="button" className="pb-btn2" onClick={() => setAsking(false)}>
              Keep it
            </button>
          </span>
        </div>
      ) : null}
      {full ? <p className="nbk-notice is-warn">This phone&apos;s storage is full: the note can&apos;t be saved here. Connect to data to sync it.</p> : null}
      <div className="nbk-tools-bar" role="toolbar" aria-label="Formatting">
        {tools.map((item) => (
          <button
            key={item.tool}
            type="button"
            className={`nbk-tool${on.has(item.tool) ? " is-on" : ""}`}
            aria-label={item.label}
            aria-pressed={on.has(item.tool)}
            onPointerDown={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => use(item.tool)}
          >
            {item.icon}
          </button>
        ))}
      </div>
      <div className="nbk-scroll nbk-paper">
        <input
          className="nbk-title"
          value={title}
          maxLength={60}
          placeholder="Title"
          aria-label="Title"
          onChange={(event) => {
            setTitle(event.target.value);
            keep();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              editor.current?.focus();
            }
          }}
        />
        <div
          ref={editor}
          className="nbk-body nb-sheet"
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Your note"
          data-placeholder="Start writing…"
          onInput={(event) => {
            const kind = (event.nativeEvent as InputEvent).inputType;
            if (kind === "insertParagraph" || kind === "insertLineBreak") carryList();
            keep();
          }}
          onKeyUp={look}
          onMouseUp={look}
          onFocus={look}
          onBlur={() => keep(true)}
        />
      </div>
    </div>
  );
}
