// R9 (22 Dec 2026): "Edit words", rebuilt on the shared data layer.
// Headings, buttons and help lines carry a key. A church's admin turns on Edit words (Manage →
// Settings), presses and holds any outlined words, and saves new ones for the whole church.
// Words in {curly} braces are filled in by Porchbook (a name, a date) and should stay.
//
// - The church's words are one shared answer ("words"), kept on the phone so they show at once,
//   loaded by the frame's <WordsEditor/> while someone is signed in, and forgotten when the person
//   changes (resetData).
// - Whether Edit words is on is a phone setting (it isn't personal data).
// - Saving goes through `act`, so it always answers.

import { useEffect, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { useBackLayer } from "@/lib/porch/back-stack";
import { getWords, setWord } from "@/lib/porch/words";
import { setting } from "@/lib/data/phone";
import { peek, setData, subscribe } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { act } from "@/ui/act";

type Words = Record<string, string>;
const KEY = "words";
const EDITING = "porch-words-editing";

// ---- Edit words on/off, and which words are open in the editor (this phone, this visit) ----
type Edit = { editing: boolean; open: { key: string; original: string } | null };
let edit: Edit = { editing: false, open: null };
let editRead = false;
const watchers = new Set<() => void>();
function setEdit(next: Partial<Edit>) {
  edit = { ...edit, ...next };
  for (const watcher of watchers) watcher();
}
function watchEdit(watcher: () => void) {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
}
function readEdit() {
  if (!editRead && typeof window !== "undefined") {
    editRead = true;
    edit = { ...edit, editing: setting.get(EDITING) === "1" };
  }
  return edit;
}
const serverEdit = () => edit;

export function setEditingWords(on: boolean) {
  setting.set(EDITING, on ? "1" : "0");
  setEdit({ editing: on, open: null });
}

function useEdit() {
  return useSyncExternalStore(watchEdit, readEdit, serverEdit);
}

function useChurchWords(): Words {
  const snap = useSyncExternalStore(
    (listener) => subscribe(KEY, listener),
    () => peek<Words>(KEY),
    () => peek<Words>(KEY),
  );
  return snap.data ?? NONE;
}
const NONE: Words = {};

export function useWordsState() {
  const words = useChurchWords();
  const { editing, open } = useEdit();
  return { words, editing, open };
}

function fill(text: string, vars?: Record<string, string | number>) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all));
}

/** The words for a key (the church's own, or Porchbook's), with {names} filled in. For placeholders and labels. */
export function useWord(key: string, original: string, vars?: Record<string, string | number>) {
  const words = useChurchWords();
  return fill(words[key] ?? original, vars);
}

/** Words a church can change. While Edit words is on they're outlined, and press-and-hold opens the editor. */
export function W({ k, children, vars }: { k: string; children: string; vars?: Record<string, string | number> }) {
  const words = useChurchWords();
  const { editing } = useEdit();
  const text = fill(words[k] ?? children, vars);
  if (!editing) return <>{text}</>;
  return (
    <span className={`ui-w${words[k] ? " is-changed" : ""}`} {...holdToEdit(k, children)}>
      {text}
    </span>
  );
}

// One press at a time, kept outside the words so a button redrawn mid-press can't lose it.
const hold = { timer: 0, x: 0, y: 0, swallow: false };
function holdToEdit(key: string, original: string) {
  const cancel = () => window.clearTimeout(hold.timer);
  return {
    onPointerDown: (event: ReactPointerEvent) => {
      hold.x = event.clientX;
      hold.y = event.clientY;
      cancel();
      hold.timer = window.setTimeout(() => {
        hold.swallow = true;
        navigator.vibrate?.(30);
        setEdit({ open: { key, original } });
      }, 500);
    },
    onPointerMove: (event: ReactPointerEvent) => {
      if (Math.abs(event.clientX - hold.x) > 10 || Math.abs(event.clientY - hold.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    // The tap that ends a long press doesn't also press the button underneath.
    onClickCapture: (event: SyntheticEvent) => {
      if (!hold.swallow) return;
      hold.swallow = false;
      event.preventDefault();
      event.stopPropagation();
    },
    onContextMenu: (event: SyntheticEvent) => event.preventDefault(),
  };
}

/** A small ✎ shown only while editing, for words you can't press (the grey hint inside a box). */
export function WHint({ k, children }: { k: string; children: string }) {
  const words = useChurchWords();
  const { editing } = useEdit();
  if (!editing) return null;
  return (
    <button
      type="button"
      className="ui-w-hint"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setEdit({ open: { key: k, original: children } });
      }}
    >
      ✎ {words[k] ?? children}
    </button>
  );
}

/**
 * Mounted once by the frame while someone is signed in: loads the church's words, and shows the
 * "Editing words" strip and the editor when they're in use.
 */
export function WordsEditor() {
  useData(KEY, async () => (await getWords()).words as Words, { phone: true, fresh: 5 * 60_000, what: "your church's words" });
  const { words, editing, open } = useWordsState();
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => setEdit({ open: null });
  useBackLayer(Boolean(open), close, "words");

  useEffect(() => {
    if (!open) return;
    setDraft(words[open.key] ?? open.original);
    setNote("");
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (typeof document === "undefined" || (!editing && !open)) return null;

  async function save(text: string) {
    if (!open) return;
    const clean = text.trim();
    const putBack = !clean || clean === open.original;
    setBusy(true);
    setNote("");
    const result = await act("words:save", () => setWord({ data: { key: open.key, text: putBack ? "" : clean } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) {
      setNote(result.error);
      return;
    }
    setData<Words>(KEY, (old) => {
      const next = { ...(old ?? {}) };
      if (putBack) delete next[open.key];
      else next[open.key] = clean;
      return next;
    });
    close();
  }

  const fills = open ? [...new Set(open.original.match(/\{\w+\}/g) ?? [])] : [];
  return createPortal(
    <>
      {editing ? (
        <div className="ui-w-strip" role="status">
          <span>Editing words: press and hold any outlined words</span>
          <button type="button" className="ui-btn" onClick={() => setEditingWords(false)}>
            Done
          </button>
        </div>
      ) : null}
      {open ? (
        <div className="ui-shade is-middle" onClick={close}>
          <div className="ui-w-box" role="dialog" aria-modal="true" aria-label="Change these words" onClick={(event) => event.stopPropagation()}>
            <h2 className="ui-w-title">Change these words</h2>
            <p className="ui-w-quiet">Porchbook's words: {open.original}</p>
            <label className="ui-label" htmlFor="ui-w-text">
              New words
            </label>
            <textarea id="ui-w-text" className="ui-field" value={draft} onChange={(event) => setDraft(event.target.value)} rows={3} maxLength={600} autoFocus />
            {fills.length ? <p className="ui-w-quiet">Keep {fills.join(", ")}: Porchbook fills {fills.length === 1 ? "it" : "them"} in.</p> : null}
            {note ? <p className="ui-said is-bad">{note}</p> : null}
            <div className="ui-row">
              <button type="button" className="ui-btn" disabled={busy || !draft.trim()} onClick={() => void save(draft)}>
                {busy ? "Saving…" : "Save for everyone"}
              </button>
              {words[open.key] ? (
                <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => void save("")}>
                  Put back Porchbook's words
                </button>
              ) : null}
              <button type="button" className="ui-btn is-quiet" onClick={close}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>,
    document.body,
  );
}
