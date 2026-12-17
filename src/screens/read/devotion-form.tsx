// R4 (17 Dec 2026): a church's own devotionals (devotionals.ts), written fresh.
//   DevotionalPage: one devotional as members read it.
//   DevotionalForm: write or edit one (date, title, verse and reference, message, prayer).
//   DevotionalList: Manage → Settings → Devotional ("+ New devotional", Edit, Delete).

import { useEffect, useState, type FormEvent } from "react";
import { useData } from "@/lib/data/use-data";
import { refreshData } from "@/lib/data/store";
import { deleteDevotional, listDevotionals, saveDevotional, type Devotional } from "@/lib/porch/devotionals";
import { act } from "@/ui/act";
import { CardShapes, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { localDay } from "./read-data";

/** "Saturday 12 December 2026". */
export function longDay(day: string) {
  const d = new Date(`${day}T12:00:00`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}
export function shortDay(day: string) {
  const d = new Date(`${day}T12:00:00`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line, i) => (
          <p key={i}>{line}</p>
        ))}
    </>
  );
}

export function DevotionalPage({ devotional }: { devotional: Devotional }) {
  return (
    <article className="rd-devo-page">
      <p className="rd-devo-day">{longDay(devotional.day)}</p>
      <h1 className="rd-devo-title">{devotional.title}</h1>
      {devotional.verse ? (
        <figure className="rd-scripture">
          <Paragraphs text={devotional.verse} />
          {devotional.reference ? <figcaption>{devotional.reference}</figcaption> : null}
        </figure>
      ) : devotional.reference ? (
        <p className="rd-quiet">{devotional.reference}</p>
      ) : null}
      <Paragraphs text={devotional.message} />
      {devotional.prayer ? (
        <section className="rd-prayer">
          <h2>Prayer</h2>
          <Paragraphs text={devotional.prayer} />
        </section>
      ) : null}
    </article>
  );
}

export type Draft = { id: number; day: string; title: string; verse: string; reference: string; message: string; prayer: string };
export const emptyDraft = (day: string): Draft => ({ id: 0, day, title: "", verse: "", reference: "", message: "", prayer: "" });

/** While writing on a phone the app's bars step aside, so the menu can never rise over the keyboard. */
export function useWritingBars() {
  useEffect(() => {
    document.body.classList.add("pb-writing");
    return () => document.body.classList.remove("pb-writing");
  }, []);
}

export function DevotionalForm({ initial, onDone, onCancel }: { initial: Draft; onDone: (saved: Draft) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useWritingBars();
  const set = (key: keyof Draft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [key]: e.target.value }));
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const result = await act("read:devotional-save", () => saveDevotional({ data: draft }), "That didn't save. Check the connection and try again.");
    setBusy(false);
    if (!result.ok) return setError(result.error);
    onDone({ ...draft, id: result.id });
  }
  return (
    <form className="rd-card rd-form" onSubmit={(e) => void save(e)}>
      <h2 className="rd-h2">{initial.id ? "Edit devotional" : "Write devotional"}</h2>
      <label className="ui-label">
        Date
        <input className="ui-field" type="date" required value={draft.day} onChange={set("day")} />
      </label>
      {draft.day > localDay() ? <p className="rd-quiet">Members see it on {longDay(draft.day)}.</p> : null}
      <label className="ui-label">
        Title
        <input className="ui-field" required maxLength={120} value={draft.title} onChange={set("title")} placeholder="For example: Abiding in the Vine" />
      </label>
      <label className="ui-label">
        Scripture verse
        <textarea className="ui-field rd-area is-short" maxLength={1500} value={draft.verse} onChange={set("verse")} placeholder="I am the vine; you are the branches…" />
      </label>
      <label className="ui-label">
        Reference
        <input className="ui-field" maxLength={80} value={draft.reference} onChange={set("reference")} placeholder="John 15:5" />
      </label>
      <label className="ui-label">
        Message
        <textarea className="ui-field rd-area" required maxLength={8000} value={draft.message} onChange={set("message")} placeholder="Today's message" />
      </label>
      <label className="ui-label">
        Prayer (optional)
        <textarea className="ui-field rd-area is-short" maxLength={2000} value={draft.prayer} onChange={set("prayer")} placeholder="A short prayer" />
      </label>
      {error ? <Said text={error} bad /> : null}
      <div className="rd-btns">
        <button type="submit" className="ui-btn" disabled={busy}>
          {busy ? "Saving…" : "Save devotional"}
        </button>
        <button type="button" className="ui-btn is-quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

type Listed = Extract<Awaited<ReturnType<typeof listDevotionals>>, { ok: true }>;

/** Manage → Settings → Devotional. */
export function DevotionalList() {
  const me = useMe();
  const key = me.id ? `read:devotionals:${me.id}` : null;
  const list = useData<Listed>(
    key,
    async () => {
      const result = await listDevotionals({ data: { today: localDay() } });
      if (!result.ok) throw new Error(result.error);
      return result;
    },
    { fresh: 30_000, what: "the devotionals" },
  );
  const [writing, setWriting] = useState<Draft | null>(null);
  const [asking, setAsking] = useState(0);
  const [note, setNote] = useState({ text: "", bad: false });
  const again = () => {
    if (key) void refreshData(key);
    if (me.id) void refreshData(`read:own-devotion:${me.id}`);
  };

  async function remove(item: Devotional) {
    setAsking(0);
    const result = await act("read:devotional-delete", () => deleteDevotional({ data: { id: item.id } }), "That didn't go through. Try again.");
    if (!result.ok) return setNote({ text: result.error, bad: true });
    setNote({ text: `Deleted: ${item.title} (${shortDay(item.day)}).`, bad: false });
    again();
  }

  return (
    <Loaded state={list} shapes={<CardShapes count={2} label="Opening the devotionals" />}>
      {(info) => {
        if (writing)
          return (
            <DevotionalForm
              initial={writing}
              onCancel={() => setWriting(null)}
              onDone={(saved) => {
                setWriting(null);
                setNote({ text: saved.day > info.today ? `Saved. Members see it on ${longDay(saved.day)}.` : "Saved. Members see it now.", bad: false });
                again();
              }}
            />
          );
        const upcoming = info.devotionals.filter((d) => d.day > info.today).reverse();
        const past = info.devotionals.filter((d) => d.day <= info.today);
        const row = (item: Devotional, label: string) => (
          <div key={item.id} className="rd-devo-row">
            <span className="rd-words">
              <b>{item.title}</b>
              <small>
                {longDay(item.day)} · {label}
              </small>
              {asking === item.id ? (
                <span role="alert" className="rd-ask-inline">
                  Delete this devotional? This can&apos;t be undone.{" "}
                  <button type="button" className="ui-btn is-danger" onClick={() => void remove(item)}>
                    Yes, delete
                  </button>{" "}
                  <button type="button" className="ui-btn is-quiet" onClick={() => setAsking(0)}>
                    Keep it
                  </button>
                </span>
              ) : null}
            </span>
            {asking === item.id ? null : (
              <span className="rd-btns">
                <button type="button" className="ui-btn is-quiet" aria-label={`Edit ${item.title}`} onClick={() => setWriting({ ...item })}>
                  Edit
                </button>
                <button type="button" className="ui-btn is-quiet is-danger-text" aria-label={`Delete ${item.title}`} onClick={() => setAsking(item.id)}>
                  Delete
                </button>
              </span>
            )}
          </div>
        );
        return (
          <div className="rd-card rd-devo-list">
            <button
              type="button"
              className="ui-btn rd-start"
              onClick={() => {
                // The first day from today that has no devotional yet.
                const taken = new Set(info.devotionals.map((d) => d.day));
                let offset = 0;
                while (taken.has(localDay(offset)) && offset < 400) offset += 1;
                setWriting(emptyDraft(localDay(offset)));
              }}
            >
              + New devotional
            </button>
            <p className="rd-quiet">
              {info.source !== "own" && info.source !== "none"
                ? `Members see ${info.source === "phaneroo" ? "Phaneroo's daily devotional" : "your devotional website"} now. Saving a devotional here switches members to your own devotionals instead.`
                : 'Write devotionals ahead of time: each appears on its own day. Members can read earlier days under "Previous days".'}
            </p>
            <Said text={note.text} bad={note.bad} />
            {upcoming.length ? <p className="rd-part">Coming up</p> : null}
            {upcoming.map((item) => row(item, "coming up"))}
            {past.length ? <p className="rd-part">Today and earlier</p> : null}
            {past.map((item, i) => row(item, i === 0 ? "showing now" : "past"))}
            {!info.devotionals.length ? <p className="rd-quiet">No devotionals yet.</p> : null}
          </div>
        );
      }}
    </Loaded>
  );
}
