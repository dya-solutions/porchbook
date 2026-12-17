// R4 (17 Dec 2026): small pieces the Read pages share: full-screen reading, a short "Copied" line, the
// reading look (size, Light / Sepia / Dark), sharing, and the help for book files that are too big.

import { useEffect, useState, type ReactNode } from "react";
import { after } from "@/lib/data/live";
import { useBackLayer } from "@/lib/porch/back-stack";
export { copyWords, shareWords } from "@/ui/share";
import { SIZES, useReadingLook, useReadingSize, type ReadingLook } from "./read-store";

/** Full screen: the app's top bar and menu bar step aside. Back (or leaving the page) brings them back. */
export function useFullReading(): [boolean, (on: boolean) => void] {
  const [full, setFull] = useState(false);
  useEffect(() => {
    document.body.classList.toggle("pb-read-full", full);
    return () => document.body.classList.remove("pb-read-full");
  }, [full]);
  useBackLayer(full, () => setFull(false), "read:full");
  return [full, setFull];
}

/** A short line that says what just happened, gone after a moment (the shared clock). */
export function useSaid() {
  const [text, setText] = useState("");
  return {
    text,
    show(words: string) {
      setText(words);
      after("read:said", 2600, () => setText(""));
    },
  };
}

/** The page in your reading look and size. */
export function ReadingPage({ className, children }: { className: string; children: ReactNode }) {
  const [size] = useReadingSize();
  const [look] = useReadingLook();
  return (
    <div className={`${className}${look ? ` is-${look}` : ""}`} style={{ ["--rd-size" as string]: `${size}px` }}>
      {children}
    </div>
  );
}

/** Text size and the reading look, for the Bible, the devotional and books. */
export function LookChoices() {
  const [size, setSize] = useReadingSize();
  const [look, setLook] = useReadingLook();
  const at = SIZES.indexOf(size);
  const looks: [ReadingLook, string][] = [
    ["", "Like the app"],
    ["light", "Light"],
    ["sepia", "Sepia"],
    ["dark", "Dark"],
  ];
  return (
    <>
      <p className="rd-part">Text size</p>
      <div className="rd-sizes">
        <button type="button" className="ui-btn is-quiet" aria-label="Smaller text" onClick={() => setSize(SIZES[Math.max(0, at - 1)])} disabled={at <= 0}>
          A−
        </button>
        <span style={{ fontSize: size }}>Aa</span>
        <button type="button" className="ui-btn is-quiet" aria-label="Larger text" onClick={() => setSize(SIZES[Math.min(SIZES.length - 1, at + 1)])} disabled={at >= SIZES.length - 1}>
          A+
        </button>
      </div>
      <p className="rd-part">Reading look</p>
      <div className="rd-looks">
        {looks.map(([key, label]) => (
          <button key={key || "app"} type="button" className={`rd-look is-${key || "app"}${look === key ? " is-on" : ""}`} aria-pressed={look === key} onClick={() => setLook(key)}>
            {label}
          </button>
        ))}
      </div>
    </>
  );
}

// ---- Book files that are too big (iLovePDF is only linked to; Porchbook never sends anything there) ----

const COMPRESS_URL = "https://www.ilovepdf.com/compress_pdf";
const OUTSIDE = "iLovePDF is an outside service; use it only for files meant to be shared.";

/** Always under a PDF upload button. */
export function CompressLine() {
  return (
    <span className="rd-compress">
      <span>
        File too big?{" "}
        <a href={COMPRESS_URL} target="_blank" rel="noopener noreferrer">
          Compress it free at iLovePDF ↗
        </a>
      </span>
      <small>{OUTSIDE}</small>
    </span>
  );
}
/** When a PDF is refused for size: the message, and the same link as a button. */
export function CompressRefusal({ message }: { message: string }) {
  return (
    <span className="rd-refused" role="alert">
      <span>{message}</span>
      <a href={COMPRESS_URL} target="_blank" rel="noopener noreferrer" className="ui-btn">
        Compress it free, then upload again ↗
      </a>
      <small>{OUTSIDE}</small>
    </span>
  );
}
