// R2 (16 Dec 2026): small shared pieces for rebuilt screens (porch.css, section 3): a person's face,
// text with links, grey loading shapes, an empty note, a status note, and chips.

import type { ReactNode } from "react";
import { ProblemNote } from "@/frame/problem";

export function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "?"
  );
}

/** The same person always gets the same soft colour (1–4). */
export function toneFor(key: string) {
  let sum = 0;
  for (const ch of key) sum = (sum + ch.charCodeAt(0)) % 997;
  return (sum % 4) + 1;
}

/** A person's picture, or their initials on a soft colour. */
export function Face({ name, imageUrl, id, size = 40 }: { name: string; imageUrl?: string | null; id?: string; size?: number }) {
  return (
    <span
      className={`ui-face${imageUrl ? "" : ` is-tone-${toneFor(id || name)}`}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
      aria-hidden="true"
    >
      {imageUrl ? <img src={imageUrl} alt="" draggable={false} /> : initials(name)}
    </span>
  );
}

/** Text with its web links made tappable. Keeps the writer's line breaks. */
export function LinkedText({ text, className = "" }: { text: string; className?: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <p className={`ui-text ${className}`}>
      {parts.map((part, index) =>
        /^https?:\/\//.test(part) ? (
          // 24 Dec 2026: a link to a Porchbook page (a Market post in a chat) opens right here.
          typeof window !== "undefined" && part.startsWith(`${window.location.origin}/`) ? (
            <a key={index} href={part.slice(window.location.origin.length)}>
              {part}
            </a>
          ) : (
            <a key={index} href={part} target="_blank" rel="noreferrer">
              {part}
            </a>
          )
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </p>
  );
}

/** Grey shapes where cards will be, while the first answer loads (UX-RULES.md rule 5). */
export function CardShapes({ count = 3, label }: { count?: number; label: string }) {
  return (
    <div className="ui-shapes" role="status" aria-label={label}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="ui-card ui-shape-card">
          <div className="ui-row-start">
            <span className="ui-shape" style={{ width: 40, height: 40, borderRadius: 20 }} />
            <span className="ui-shape" style={{ width: "45%", height: 14 }} />
          </div>
          <span className="ui-shape" style={{ width: "92%", height: 14 }} />
          <span className="ui-shape" style={{ width: "70%", height: 14 }} />
        </div>
      ))}
    </div>
  );
}

/** An empty screen says what to do next. */
export function EmptyNote({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="ui-card ui-empty-card">
      <p className="ui-empty-title">{title}</p>
      {children ? <p className="ui-empty-words">{children}</p> : null}
      {action}
    </div>
  );
}

/** Data on screen: loading shapes, a kind problem note with Try again, or the content. */
export function Loaded<T>({
  state,
  shapes,
  children,
}: {
  state: { data: T | undefined; status: string; problem: string | null; retry: () => void };
  shapes: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (state.data === undefined) {
    return state.status === "problem" ? <ProblemNote words={state.problem ?? "Couldn't load this just now. Trying again…"} onRetry={state.retry} /> : <>{shapes}</>;
  }
  return (
    <>
      {state.problem ? <ProblemNote words={state.problem} onRetry={state.retry} /> : null}
      {children(state.data)}
    </>
  );
}

/** A line saying what just happened ("Saved", or what went wrong). */
export function Said({ text, bad = false }: { text: string; bad?: boolean }) {
  if (!text) return null;
  return (
    <p className={`ui-said${bad ? " is-bad" : ""}`} role={bad ? "alert" : "status"}>
      {text}
    </p>
  );
}

/** A row of choices (rooms, kinds). */
export function Chip({ on, onClick, children, label }: { on: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button type="button" className={`ui-chip${on ? " is-on" : ""}`} aria-pressed={on} aria-label={label} onClick={onClick}>
      {children}
    </button>
  );
}
