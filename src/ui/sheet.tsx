// R2 (16 Dec 2026): the panel rebuilt screens open over the page (UX-RULES.md rule 1).
// - A title, and Close at the top.
// - Closes on Close, tapping outside, Escape, swiping down on its handle, and the phone's Back / iPhone
//   swipe-back (it leaves a back step).
// - It stops above the menu bar (rule 2) and has one scroller of its own (rule 3).
// - On tablets and computers it is a centred column instead of a full-width panel (rule 7).

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBackLayer } from "@/lib/porch/back-stack";

export function Sheet({
  open,
  onClose,
  title,
  tag,
  children,
  closeLabel = "Close",
  head,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** A short name for its back step, e.g. "porch:bell". */
  tag: string;
  children: ReactNode;
  closeLabel?: string;
  /** Something extra under the title (tabs). */
  head?: ReactNode;
}) {
  useBackLayer(open, onClose, `sheet:${tag}`);
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", key);
    panel.current?.focus();
    return () => window.removeEventListener("keydown", key);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const grip = {
    onPointerDown: (event: React.PointerEvent) => {
      start.current = event.clientY;
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (start.current !== null) setDrag(Math.max(0, event.clientY - start.current));
    },
    onPointerUp: () => {
      if (start.current === null) return;
      start.current = null;
      if (drag > 90) onClose();
      setDrag(0);
    },
    onPointerCancel: () => {
      start.current = null;
      setDrag(0);
    },
  };

  return createPortal(
    <div className="ui-shade" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="ui-sheet"
        style={drag ? { transform: `translateY(${drag}px)`, transition: "none" } : undefined}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ui-sheet-grip" {...grip}>
          <span aria-hidden="true" />
        </div>
        <div className="ui-sheet-head" {...grip}>
          <h2>{title}</h2>
          <button type="button" className="ui-btn is-quiet" onClick={onClose}>
            {closeLabel}
          </button>
        </div>
        {head}
        <div className="ui-sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
