// R3 (17 Dec 2026): what a one-to-one conversation and a group conversation share.
// - On a phone the conversation is the whole screen above the keyboard: its own header (Back, face,
//   name) on top, the typing box at the bottom; the app's top bar and menu bar step aside (UX-RULES.md).
// - On a tablet or computer it sits beside the chat list, with the bars (chat-panels.tsx).
// - One scroller of its own, which stays at the newest message unless you've scrolled up to read.

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, Send } from "lucide-react";
import { useVisibleScreen } from "@/lib/porch/shrink-picture";

/**
 * The conversation's frame. While it's open the app's bars step aside on a phone (body.pb-in-convo,
 * porch.css section 2), and it fills exactly the part of the screen the keyboard leaves.
 */
export function Convo({ label, head, bars, children, compose }: { label: string; head: ReactNode; bars?: ReactNode; children: ReactNode; compose: ReactNode }) {
  const screen = useVisibleScreen();
  useEffect(() => {
    document.body.classList.add("pb-in-convo");
    return () => document.body.classList.remove("pb-in-convo");
  }, []);
  const style = screen ? ({ "--convo-h": `${screen.height}px`, "--convo-top": `${screen.top}px` } as CSSProperties) : undefined;
  return (
    <section className="ch-convo" aria-label={label} style={style}>
      <header className="ch-convo-head">{head}</header>
      {bars}
      {children}
      {compose}
    </section>
  );
}

/** Back to Chat (always Chat: a conversation opened from an alert still goes back to the list). */
export function BackToChat() {
  return (
    <Link to="/messages" className="ui-iconbtn ch-back" aria-label="Back to Chat">
      <ChevronLeft size={22} aria-hidden="true" />
    </Link>
  );
}

/**
 * The messages' own scroller. It follows the newest message while you're at the bottom (or just sent
 * something: `follow` changes), and leaves you be while you're reading further up.
 */
export function Messages({ newest, follow, children }: { newest: string; follow: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  useLayoutEffect(() => {
    atBottom.current = true;
  }, [follow]);
  useLayoutEffect(() => {
    const el = box.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [newest, follow]);
  return (
    <div
      ref={box}
      className="ch-messages"
      role="log"
      aria-live="polite"
      onScroll={(event) => {
        const el = event.currentTarget;
        atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
      // A photo arriving after the words makes the list taller: stay with the newest message.
      onLoadCapture={() => {
        const el = box.current;
        if (el && atBottom.current) el.scrollTop = el.scrollHeight;
      }}
    >
      {children}
    </div>
  );
}

/** The typing box: Enter sends (Shift+Enter for a new line); `extra` sits on its left (the camera). */
export function Compose({
  id,
  value,
  onChange,
  onSend,
  placeholder,
  maxLength,
  canSend,
  extra,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  placeholder: string;
  maxLength: number;
  canSend: boolean;
  extra?: ReactNode;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  // The box grows with what's written, up to about five lines.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [value]);
  return (
    <form
      className="ch-compose"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (canSend) onSend();
      }}
    >
      {extra}
      <label className="sr-only" htmlFor={id}>
        Message
      </label>
      <textarea
        ref={box}
        id={id}
        className="ch-compose-box"
        rows={1}
        maxLength={maxLength}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <button type="submit" className="ch-send" aria-label="Send" disabled={!canSend}>
        <Send size={20} aria-hidden="true" />
      </button>
    </form>
  );
}
