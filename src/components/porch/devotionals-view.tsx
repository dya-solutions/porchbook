// 12 Dec 2026 (JT): the church's own devotionals (devotionals.ts).
//   OwnDevotional: Read → Today's devotional (today's, "Previous days", and "Write devotional" for admins).
//   DevotionalList: Manage → Settings → Devotional ("+ New devotional", edit and delete).
import { loadProblem } from "@/lib/auth/connection";
import { useEffect, useState } from "react";
import { deleteDevotional, devotionalToday, listDevotionals, openDevotional, saveDevotional, type Devotional, type DevotionalCard } from "@/lib/porch/devotionals";

/** The phone's date, "2026-12-12". */
export function localDay(offset = 0) {
  const d = new Date(Date.now() + offset * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** "Saturday 12 December 2026". */
export function longDay(day: string) {
  const d = new Date(`${day}T12:00:00`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}
const shortDay = (day: string) => {
  const d = new Date(`${day}T12:00:00`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
};

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line, index) => (
          <p key={index} className="dvo-p">
            {line}
          </p>
        ))}
    </>
  );
}

/** One devotional, as members read it. */
export function DevotionalPage({ devotional }: { devotional: Devotional }) {
  return (
    <article className="dvo-page">
      <p className="dvo-day">{longDay(devotional.day)}</p>
      <h2 className="dvo-title">{devotional.title}</h2>
      {devotional.verse ? (
        <blockquote className="dvo-verse">
          <Paragraphs text={devotional.verse} />
          {devotional.reference ? <cite>{devotional.reference}</cite> : null}
        </blockquote>
      ) : devotional.reference ? (
        <p className="dvo-ref">{devotional.reference}</p>
      ) : null}
      <Paragraphs text={devotional.message} />
      {devotional.prayer ? (
        <section className="dvo-prayer">
          <h3>Prayer</h3>
          <Paragraphs text={devotional.prayer} />
        </section>
      ) : null}
    </article>
  );
}

type Draft = { id: number; day: string; title: string; verse: string; reference: string; message: string; prayer: string };
const EMPTY = (day: string): Draft => ({ id: 0, day, title: "", verse: "", reference: "", message: "", prayer: "" });

/** Write or edit a devotional: date, title, scripture verse and reference, message, prayer (optional). */
export function DevotionalForm({ initial, onDone, onCancel }: { initial: Draft; onDone: (saved: Draft) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key: keyof Draft) => (event: { target: { value: string } }) => setDraft((d) => ({ ...d, [key]: event.target.value }));
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await saveDevotional({ data: draft }).catch(() => null);
    setBusy(false);
    if (!result?.ok) return setError(result?.error ?? "That didn't save. Check the connection and try again.");
    onDone({ ...draft, id: result.id });
  }
  const future = draft.day > localDay();
  return (
    <form className="pb-card dvo-form" onSubmit={(event) => void save(event)}>
      <h2 className="pb-ttl dvo-form-title">{initial.id ? "Edit devotional" : "Write devotional"}</h2>
      <label className="ofc-lbl">
        Date
        <input className="ofc-input" type="date" required value={draft.day} onChange={set("day")} />
      </label>
      {future ? <p className="pb-quiet dvo-hint">Members see it on {longDay(draft.day)}.</p> : null}
      <label className="ofc-lbl">
        Title
        <input className="ofc-input" required maxLength={120} value={draft.title} onChange={set("title")} placeholder="For example: Abiding in the Vine" />
      </label>
      <label className="ofc-lbl">
        Scripture verse
        <textarea className="ofc-input dvo-area is-short" maxLength={1500} value={draft.verse} onChange={set("verse")} placeholder="I am the vine; you are the branches…" />
      </label>
      <label className="ofc-lbl">
        Reference
        <input className="ofc-input" maxLength={80} value={draft.reference} onChange={set("reference")} placeholder="John 15:5" />
      </label>
      <label className="ofc-lbl">
        Message
        <textarea className="ofc-input dvo-area" required maxLength={8000} value={draft.message} onChange={set("message")} placeholder="Today's message" />
      </label>
      <label className="ofc-lbl">
        Prayer (optional)
        <textarea className="ofc-input dvo-area is-short" maxLength={2000} value={draft.prayer} onChange={set("prayer")} placeholder="A short prayer" />
      </label>
      {error ? (
        <p className="mbk-error" role="alert">
          {error}
        </p>
      ) : null}
      <span className="dvo-keys">
        <button type="submit" className="pb-btn" disabled={busy}>
          {busy ? "Saving…" : "Save devotional"}
        </button>
        <button type="button" className="pb-btn2" onClick={onCancel}>
          Cancel
        </button>
      </span>
    </form>
  );
}

type Today = Extract<Awaited<ReturnType<typeof devotionalToday>>, { ok: true }>;

/** Read → Today's devotional, for a church that writes its own. */
export function OwnDevotional({ startWriting = false }: { startWriting?: boolean }) {
  const [info, setInfo] = useState<Today | null>(null);
  const [error, setError] = useState("");
  const [shown, setShown] = useState<Devotional | null>(null);
  const [writing, setWriting] = useState<Draft | null>(startWriting ? EMPTY(localDay()) : null);
  const [note, setNote] = useState("");
  const load = () =>
    devotionalToday({ data: { today: localDay() } })
      .then((result) => {
        if (!result.ok) return setError(result.error);
        setInfo(result);
        setShown(result.devotional);
      })
      .catch(() => setError(navigator.onLine === false ? "No data: the devotional opens when you're back online." : "Couldn't open the devotional."));
  useEffect(() => {
    void load();
  }, []);

  async function pick(card: DevotionalCard) {
    const result = await openDevotional({ data: { id: card.id, today: localDay() } }).catch(() => null);
    if (result?.ok) {
      setShown(result.devotional);
      document.querySelector(".dvo-scroll")?.scrollTo({ top: 0 });
    }
  }

  if (error) return <p className="dvo-empty">{error}</p>;
  if (!info) return <p className="dvo-empty">Opening the devotional…</p>;
  if (writing) {
    return (
      <div className="dvo-scroll">
        <DevotionalForm
          initial={writing}
          onCancel={() => setWriting(null)}
          onDone={(saved) => {
            setWriting(null);
            setNote(saved.day > localDay() ? `Saved. Members see it on ${longDay(saved.day)}.` : "Saved. Members see it now.");
            void load();
          }}
        />
      </div>
    );
  }
  const isToday = shown && shown.id === info.devotional?.id;
  return (
    <div className="dvo-scroll">
      {info.canWrite ? (
        <div className="dvo-admin">
          <button type="button" className="pb-btn" onClick={() => setWriting(EMPTY(localDay()))}>
            Write devotional
          </button>
          {shown ? (
            <button type="button" className="pb-btn2" onClick={() => setWriting({ ...shown })}>
              Edit this one
            </button>
          ) : null}
          <small>{info.waiting ? `${info.waiting} written ahead for later days. ` : ""}All of them: Manage → Settings → Devotional.</small>
        </div>
      ) : null}
      {note ? (
        <p className="dvo-note" role="status">
          {note}
        </p>
      ) : null}
      {shown ? (
        <>
          {!isToday ? (
            <button type="button" className="dvo-back" onClick={() => setShown(info.devotional)}>
              ← Back to today's
            </button>
          ) : null}
          <DevotionalPage devotional={shown} />
        </>
      ) : (
        <p className="dvo-empty">{info.canWrite ? "No devotional yet. Write the first one: members see it on its day." : "Your church hasn't added a devotional yet."}</p>
      )}
      {info.previous.length ? (
        <section className="dvo-prev">
          <h3>Previous days</h3>
          {info.previous.map((card) => (
            <button key={card.id} type="button" className={`dvo-prev-row${shown?.id === card.id ? " is-on" : ""}`} onClick={() => void pick(card)}>
              <span>{shortDay(card.day)}</span>
              <b>{card.title}</b>
            </button>
          ))}
        </section>
      ) : null}
    </div>
  );
}

type Listed = Extract<Awaited<ReturnType<typeof listDevotionals>>, { ok: true }>;

/** Manage → Settings → Devotional: "+ New devotional", and every devotional with Edit and Delete. */
export function DevotionalList() {
  const [info, setInfo] = useState<Listed | null>(null);
  const [error, setError] = useState("");
  const [writing, setWriting] = useState<Draft | null>(null);
  const [asking, setAsking] = useState(0);
  const [note, setNote] = useState("");
  const load = () =>
    listDevotionals({ data: { today: localDay() } })
      .then((result) => (result.ok ? setInfo(result) : setError(result.error)))
      .catch(() => setError(loadProblem("the devotionals")));
  useEffect(() => {
    void load();
  }, []);

  async function remove(item: Devotional) {
    setAsking(0);
    const result = await deleteDevotional({ data: { id: item.id } }).catch(() => null);
    if (!result?.ok) return setNote(result?.error ?? "That didn't go through.");
    setNote(`Deleted: ${item.title} (${shortDay(item.day)}).`);
    void load();
  }

  if (error) return <p className="text-danger">{error}</p>;
  if (!info) return <p className="pb-quiet">Loading…</p>;
  if (writing) {
    return (
      <DevotionalForm
        initial={writing}
        onCancel={() => setWriting(null)}
        onDone={(saved) => {
          setWriting(null);
          setNote(saved.day > info.today ? `Saved. Members see it on ${longDay(saved.day)}.` : "Saved. Members see it now.");
          void load();
        }}
      />
    );
  }
  const upcoming = info.devotionals.filter((d) => d.day > info.today).reverse();
  const past = info.devotionals.filter((d) => d.day <= info.today);
  const row = (item: Devotional, label: string) => (
    <div key={item.id} className="st-file">
      <span>
        <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{item.title}</span>
        <small className="pb-quiet">
          {longDay(item.day)} · {label}
        </small>
        {asking === item.id ? (
          <span role="alert" style={{ display: "block", fontSize: 14, marginTop: 4 }}>
            Delete this devotional? This can&apos;t be undone.{" "}
            <button type="button" className="pb-btn mbk-key is-danger-fill" onClick={() => void remove(item)}>
              Yes, delete
            </button>{" "}
            <button type="button" className="pb-btn2 mbk-key" onClick={() => setAsking(0)}>
              Keep it
            </button>
          </span>
        ) : null}
      </span>
      {asking === item.id ? null : (
        <span className="dvo-row-keys">
          <button type="button" className="pb-btn2 mbk-key" aria-label={`Edit ${item.title}`} onClick={() => setWriting({ ...item })}>
            Edit
          </button>
          <button type="button" className="pb-btn2 mbk-key is-danger" aria-label={`Delete ${item.title}`} onClick={() => setAsking(item.id)}>
            Delete
          </button>
        </span>
      )}
    </div>
  );
  return (
    <div className="pb-card mg-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <button type="button" className="pb-btn" style={{ alignSelf: "flex-start" }} onClick={() => {
          // The first day from today that has no devotional yet.
          const taken = new Set(info.devotionals.map((d) => d.day));
          let offset = 0;
          while (taken.has(localDay(offset)) && offset < 400) offset += 1;
          setWriting(EMPTY(localDay(offset)));
        }}>
        + New devotional
      </button>
      {info.source !== "own" && info.source !== "none" ? (
        <p className="pb-quiet mg-small" style={{ margin: 0 }}>
          Members see {info.source === "phaneroo" ? "Phaneroo's daily devotional" : "your devotional website"} now. Saving a devotional here switches members to your own devotionals instead.
        </p>
      ) : (
        <p className="pb-quiet mg-small" style={{ margin: 0 }}>
          Write devotionals ahead of time: each appears on its own day. Members can read earlier days under &quot;Previous days&quot;.
        </p>
      )}
      {note ? (
        <p role="status" className="mg-small" style={{ margin: 0 }}>
          {note}
        </p>
      ) : null}
      {upcoming.length ? <p style={{ margin: "6px 0 0", fontWeight: 700 }}>Coming up</p> : null}
      {upcoming.map((item) => row(item, "coming up"))}
      {past.length ? <p style={{ margin: "6px 0 0", fontWeight: 700 }}>Today and earlier</p> : null}
      {past.map((item, index) => row(item, index === 0 ? "showing now" : "past"))}
      {!info.devotionals.length ? (
        <p className="pb-quiet mg-small" style={{ margin: 0 }}>
          No devotionals yet.
        </p>
      ) : null}
    </div>
  );
}
