// R6 (18 Dec 2026): small parts the Offices screens share, written fresh: the Back header, the one
// status (Sent → Seen → Confirmed/Answered), the day-and-time pickers, a list of messages, the
// writing box, and "writing mode" (the menu bar steps aside while typing on a phone).

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Check } from "lucide-react";
import { useParentPage, type ParentPage } from "@/frame/parent-page";
import { STATUS_NAMES, type DeskStatus } from "@/lib/porch/office-desk";
import { Said } from "@/ui/parts";

export const when = (iso: string) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  if (d.toDateString() === new Date().toDateString()) return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

export const sizeOf = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** The page's title. `back` is its parent page: the top bar's Back goes there when the page was opened
 *  straight from a link (otherwise Back simply goes back one step). One Back on every page. */
export function OfficeHead({ title, back, children }: { title: string; back: ParentPage; children?: ReactNode }) {
  useParentPage(back);
  return (
    <header className="of-head">
      <span className="of-head-words">
        <h1 className="pp-h1 of-h1">{title}</h1>
        {children}
      </span>
    </header>
  );
}

/** One status, the same everywhere. */
export function StatusTag({ status }: { status: DeskStatus }) {
  return <span className={`of-tag${status === "sent" ? "" : " is-done"}`}>{STATUS_NAMES[status]}</span>;
}

/** Sent → Seen → Confirmed (appointments and letters) or Answered. */
export function Steps({ status, room }: { status: DeskStatus; room: string }) {
  const last = room === "appoint" || room === "letter" ? "Confirmed" : "Answered";
  const at = status === "sent" ? 0 : status === "seen" ? 1 : 2;
  return (
    <ol className="of-steps" aria-label={`Status: ${STATUS_NAMES[status]}`}>
      {["Sent", "Seen", last].map((step, index) => {
        const done = index < at || (index === 2 && at === 2);
        return (
          <li key={step} className={done ? "is-done" : index === at ? "is-now" : ""} aria-current={index === at ? "step" : undefined}>
            {done ? <Check size={15} aria-hidden="true" /> : null}
            {step}
          </li>
        );
      })}
    </ol>
  );
}

/** The phone's own date and time pickers; gives "YYYY-MM-DDTHH:MM" once both are chosen. */
export function TimePick({ value, onChange, dayLabel = "Day", timeLabel = "Time" }: { value: string; onChange: (value: string) => void; dayLabel?: string; timeLabel?: string }) {
  const [day, setDay] = useState(value.slice(0, 10));
  const [time, setTime] = useState(value.slice(11, 16));
  const today = new Date();
  const min = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const set = (d: string, t: string) => {
    setDay(d);
    setTime(t);
    onChange(d && t ? `${d}T${t}` : "");
  };
  return (
    <span className="of-two">
      <label className="pp-field">
        <span className="ui-label">{dayLabel}</span>
        <input className="ui-field" type="date" required value={day} min={min} onChange={(e) => set(e.target.value, time)} />
      </label>
      <label className="pp-field">
        <span className="ui-label">{timeLabel}</span>
        <input className="ui-field" type="time" required value={time} step={300} onChange={(e) => set(day, e.target.value)} />
      </label>
    </span>
  );
}

export type Said2 = { text: string; bad: boolean };
export const nothingSaid: Said2 = { text: "", bad: false };

type Message = { id: number; name: string; body: string; at: string; mine?: boolean; note?: boolean };

/** Messages in order, newest at the bottom; it follows the newest while you're at the bottom. */
export function Thread({ messages, empty, scroll = false }: { messages: Message[]; empty: string; scroll?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const newest = messages.length ? `${messages[messages.length - 1].id}` : "";
  useLayoutEffect(() => {
    const el = box.current;
    if (scroll && el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [newest, scroll]);
  if (!messages.length) return <p className="pp-quiet of-empty">{empty}</p>;
  return (
    <div
      ref={box}
      className={`of-thread${scroll ? " is-scroll" : ""}`}
      role="log"
      onScroll={(event) => {
        const el = event.currentTarget;
        atBottom.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 40;
      }}
    >
      {messages.map((m) => (
        <div key={m.id} className={`of-msg${m.mine ? " is-mine" : ""}${m.note ? " is-note" : ""}`}>
          <small>
            {m.note ? "Note for the team · " : ""}
            {m.mine ? "You" : m.name}
            {m.at ? ` · ${when(m.at)}` : ""}
          </small>
          <p>{m.body}</p>
        </div>
      ))}
    </div>
  );
}

/** A writing box with Send. `send` returns words to show when it fails (or "" when sent). */
export function WriteBox({ label, placeholder, send, button = "Send", max = 2000 }: { label: string; placeholder: string; send: (body: string) => Promise<string>; button?: string; max?: number }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    const words = body.trim();
    if (!words || busy) return;
    setBusy(true);
    setSaid("");
    const problem = await send(words);
    setBusy(false);
    if (problem) return setSaid(problem);
    setBody("");
  }
  return (
    <form className="ui-card of-write" onSubmit={(event) => void submit(event)}>
      <textarea className="ui-field of-area" aria-label={label} placeholder={placeholder} maxLength={max} value={body} onChange={(e) => setBody(e.target.value)} />
      <Said text={said} bad />
      <button type="submit" className="ui-btn" disabled={busy || !body.trim()}>
        {busy ? "Sending…" : button}
      </button>
    </form>
  );
}

/** While this page is open on a phone, the menu bar steps aside so it never rises over the keyboard. */
export function useWritingPage() {
  useEffect(() => {
    document.body.classList.add("pb-writing");
    return () => document.body.classList.remove("pb-writing");
  }, []);
}
