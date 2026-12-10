// 10 Dec 2026 (UX rules, rule 1): the one bottom sheet every pop-up uses.
// - A title and a Cancel (or Done) button at the top.
// - Closes on Cancel, tapping outside, swiping it down, Escape, and the phone's Back / iPhone swipe-back
//   (it leaves a back step, like every panel).
// - Its content scrolls inside it (one scroller); it never grows past the screen, and it keeps clear
//   of the iPhone home bar and Android's gesture bar.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBackLayer } from "@/lib/porch/back-stack";

export function Sheet({
  open,
  onClose,
  title,
  tag,
  children,
  closeLabel = "Cancel",
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** A short name for its back step, e.g. "chat:menu". */
  tag: string;
  children: ReactNode;
  closeLabel?: string;
  wide?: boolean;
}) {
  useBackLayer(open, onClose, `sheet:${tag}`);
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    // Focus the sheet so screen readers and keyboards land inside it.
    panel.current?.focus();
    return () => window.removeEventListener("keydown", key);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const down = (y: number) => {
    start.current = y;
  };
  const move = (y: number) => {
    if (start.current === null) return;
    setDrag(Math.max(0, y - start.current));
  };
  const up = () => {
    if (start.current === null) return;
    start.current = null;
    if (drag > 90) onClose();
    setDrag(0);
  };

  return createPortal(
    <div className="pb pb-sheet-shade" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : undefined}
        tabIndex={-1}
        className={`pb-sheet${wide ? " is-wide" : ""}`}
        style={drag ? { transform: `translateY(${drag}px)`, transition: "none" } : undefined}
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className="pb-sheet-grip"
          onPointerDown={(event) => down(event.clientY)}
          onPointerMove={(event) => move(event.clientY)}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <span aria-hidden="true" />
        </div>
        <div className="pb-sheet-head" onPointerDown={(event) => down(event.clientY)} onPointerMove={(event) => move(event.clientY)} onPointerUp={up} onPointerCancel={up}>
          <h2 className="pb-ttl">{title}</h2>
          <button type="button" className="pb-sheet-close" onClick={onClose}>
            {closeLabel}
          </button>
        </div>
        <div className="pb-sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
