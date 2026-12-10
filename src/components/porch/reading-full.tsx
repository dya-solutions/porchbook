// 10 Dec 2026 (UX rebuild of Read): full screen for the notebook, the devotional and church books.
// A round button at the bottom right; in full screen the top bar and menu bar step aside, and the
// same button (or the phone's Back) brings them back.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { setFullReading } from "@/lib/porch/reading-prefs";
import { useBackLayer } from "@/lib/porch/back-stack";

export function ReadingFullButton() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    setFullReading(full);
    return () => setFullReading(false);
  }, [full]);
  useBackLayer(full, () => setFull(false), "read:full");
  if (typeof document === "undefined") return null;
  return createPortal(
    <button type="button" className="pb read-full-btn" aria-label={full ? "Leave full screen" : "Full screen"} aria-pressed={full} onClick={() => setFull((v) => !v)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {full ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
      </svg>
    </button>,
    document.body,
  );
}
