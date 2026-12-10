// 10 Dec 2026 (UX rebuild of Read): the Bible reader.
// - A calm page inside Porchbook (top bar with Back, menu bar below), or EXPANDED to full screen:
//   the bars step aside while reading; tap the page to bring the controls back.
// - Book and chapter picker, previous / next chapter, remembers where you stopped (book, chapter, verse).
// - Text size, and Light / Sepia / Dark reading, with a comfortable line width and spacing.
// - Tap verses to select them: highlight (4 colours), save, copy or share. Saved verses are listed.
// The text is the KJV kept on the phone (bible-engine.ts), so it opens without data once loaded.
import { useEffect, useMemo, useRef, useState } from "react";
import { BOOKS, chapterVerses, openBible, readPlace, searchBible, writePlace, type BiblePlace } from "@/lib/porch/bible-engine";
import { HIGHLIGHTS, SIZES, copyText, setFullReading, shareText, useReadingLook, useReadingSize, useVerseMarks, verseKey, type VerseMark } from "@/lib/porch/reading-prefs";
import { Sheet } from "@/components/porch/sheet";
import { PbIcon } from "@/components/porch/pb-shell";

const nameOf = (book: number) => BOOKS[book - 1]?.name ?? "";

export function BibleView({ onStudyTools }: { onStudyTools?: () => void }) {
  const [place, setPlace] = useState<BiblePlace>(() => ({ translation: "kjv", book: 43, chapter: 3, verse: 1 }));
  const [verses, setVerses] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [sheet, setSheet] = useState<"" | "books" | "text" | "saved" | "search">("");
  const [pickBook, setPickBook] = useState(0);
  const [full, setFull] = useState(false);
  const [controls, setControls] = useState(true);
  const [toast, setToast] = useState("");
  const [size, setSize] = useReadingSize();
  const [look, setLook] = useReadingLook();
  const [marks, setMarks] = useVerseMarks();
  const top = useRef<HTMLDivElement>(null);
  const firstLoad = useRef(true);

  // Where you stopped.
  useEffect(() => setPlace(readPlace()), []);

  useEffect(() => {
    let cancel = false;
    setVerses(null);
    setError("");
    openBible()
      .then(() => {
        if (cancel) return;
        const list = chapterVerses("kjv", place.book, place.chapter);
        if (!list) setError("Couldn't open this chapter.");
        setVerses(list ?? []);
      })
      .catch(() => !cancel && setError("The Bible couldn't load. Check your data, then try again."));
    writePlace(place);
    return () => {
      cancel = true;
    };
  }, [place.book, place.chapter]); // eslint-disable-line react-hooks/exhaustive-deps

  // Back at the verse you stopped at (first open); a new chapter starts at the top.
  useEffect(() => {
    if (!verses?.length) return;
    if (firstLoad.current && place.verse > 1) document.getElementById(`v-${place.verse}`)?.scrollIntoView({ block: "start" });
    else if (!firstLoad.current) top.current?.scrollIntoView({ block: "start" });
    firstLoad.current = false;
  }, [verses]); // eslint-disable-line react-hooks/exhaustive-deps

  // Remember the verse at the top of the screen as you read.
  useEffect(() => {
    if (!verses?.length) return;
    const seen = new IntersectionObserver(
      (entries) => {
        const first = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        const verse = Number(first?.target.getAttribute("data-v"));
        if (verse) writePlace({ ...place, verse });
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    document.querySelectorAll(".bv-verse").forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, [verses]); // eslint-disable-line react-hooks/exhaustive-deps

  // Full screen: bars step aside. Leaving the reader always brings them back.
  useEffect(() => {
    setFullReading(full);
    setControls(true);
    return () => setFullReading(false);
  }, [full]);

  const markOf = useMemo(() => new Map(marks.map((m) => [m.key, m])), [marks]);
  const say = (text: string) => {
    setToast(text);
    window.setTimeout(() => setToast(""), 2200);
  };
  const go = (book: number, chapter: number) => {
    setPicked([]);
    setPlace({ translation: "kjv", book, chapter, verse: 1 });
  };
  const prev = () => (place.chapter > 1 ? go(place.book, place.chapter - 1) : place.book > 1 ? go(place.book - 1, BOOKS[place.book - 2].chapters) : undefined);
  const next = () => {
    const count = BOOKS[place.book - 1]?.chapters ?? 1;
    if (place.chapter < count) go(place.book, place.chapter + 1);
    else if (place.book < 66) go(place.book + 1, 1);
  };
  const reference = (list: number[]) => {
    const sorted = [...list].sort((a, b) => a - b);
    const runs: string[] = [];
    for (let i = 0; i < sorted.length; i += 1) {
      let j = i;
      while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
      runs.push(i === j ? String(sorted[i]) : `${sorted[i]}-${sorted[j]}`);
      i = j;
    }
    return `${nameOf(place.book)} ${place.chapter}:${runs.join(",")}`;
  };
  const pickedText = () =>
    `${[...picked]
      .sort((a, b) => a - b)
      .map((v) => verses?.[v - 1] ?? "")
      .join(" ")}\n${reference(picked)} (KJV)`;
  function mark(color: string | null, save?: boolean) {
    const now = new Date().toISOString();
    const keys = picked.map((v) => verseKey(place.book, place.chapter, v));
    let next: VerseMark[] = marks.filter((m) => !keys.includes(m.key));
    for (const v of picked) {
      const key = verseKey(place.book, place.chapter, v);
      const old = markOf.get(key);
      const c = color === null ? (old?.color ?? "") : color;
      const s = save === undefined ? Boolean(old?.saved) : save;
      if (c || s) next = [...next, { key, color: c, saved: s, text: verses?.[v - 1] ?? "", at: now }];
    }
    setMarks(next);
    setPicked([]);
  }

  const count = BOOKS[place.book - 1]?.chapters ?? 1;
  const saved = marks.filter((m) => m.saved || m.color).sort((a, b) => b.at.localeCompare(a.at));
  const lookClass = look ? ` is-${look}` : "";

  return (
    <div className={`bv${lookClass}${full ? " is-full" : ""}${full && !controls ? " is-quiet" : ""}`} style={{ ["--bv-size" as string]: `${size}px` }}>
      <div className="bv-bar" role="toolbar" aria-label="Bible">
        <button type="button" className="bv-where" onClick={() => { setPickBook(0); setSheet("books"); }} aria-label={`Choose a book and chapter. Now ${nameOf(place.book)} ${place.chapter}`}>
          <span>{nameOf(place.book)} {place.chapter}</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </button>
        <span className="bv-spacer" />
        <button type="button" className="bv-icon" aria-label="Search the Bible" onClick={() => setSheet("search")}>
          <PbIcon name="search" size={20} />
        </button>
        <button type="button" className="bv-icon bv-aa" aria-label="Text size and look" onClick={() => setSheet("text")}>
          Aa
        </button>
        <button type="button" className="bv-icon" aria-label={full ? "Leave full screen" : "Full screen"} onClick={() => setFull((v) => !v)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {full ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
          </svg>
        </button>
      </div>

      <div
        className="bv-page"
        ref={top}
        onClick={(event) => {
          // In full screen, a tap on the page (not on a verse) brings the controls back, or hides them.
          if (full && !(event.target as HTMLElement).closest(".bv-verse")) setControls((v) => !v);
        }}
      >
        <h1 className="bv-title">
          {nameOf(place.book)} <span>{place.chapter}</span>
        </h1>
        {error ? (
          <div className="bv-empty">
            <p>{error}</p>
            <button type="button" className="pb-btn" onClick={() => setPlace({ ...place })}>
              Try again
            </button>
          </div>
        ) : verses === null ? (
          <div className="bv-skeleton" aria-label="Opening the chapter">
            {Array.from({ length: 8 }, (_, i) => (
              <span key={i} style={{ width: `${70 + ((i * 37) % 30)}%` }} />
            ))}
          </div>
        ) : (
          <div className="bv-text">
            {verses.map((text, index) => {
              const v = index + 1;
              const m = markOf.get(verseKey(place.book, place.chapter, v));
              const on = picked.includes(v);
              return (
                <span
                  key={v}
                  id={`v-${v}`}
                  data-v={v}
                  role="button"
                  tabIndex={0}
                  aria-pressed={on}
                  className={`bv-verse${m?.color ? ` hl-${m.color}` : ""}${on ? " is-picked" : ""}`}
                  onClick={() => setPicked((list) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]))}
                  onKeyDown={(event) => (event.key === "Enter" || event.key === " ") && (event.preventDefault(), setPicked((list) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])))}
                >
                  <sup>{v}</sup>
                  {text}
                  {m?.saved ? <span className="bv-saved-dot" aria-label="Saved" /> : null}{" "}
                </span>
              );
            })}
          </div>
        )}
        {verses?.length ? (
          <div className="bv-turn">
            <button type="button" className="pb-btn2" onClick={prev} disabled={place.book === 1 && place.chapter === 1}>
              ← Previous
            </button>
            <button type="button" className="pb-btn" onClick={next} disabled={place.book === 66 && place.chapter === count}>
              Next chapter →
            </button>
          </div>
        ) : null}
        <div className="bv-foot">
          <button type="button" className="pb-link" onClick={() => setSheet("saved")}>
            Saved and highlighted verses{saved.length ? ` (${saved.length})` : ""}
          </button>
          {onStudyTools ? (
            <button type="button" className="pb-link" onClick={onStudyTools}>
              Dictionary and word study
            </button>
          ) : null}
        </div>
      </div>

      {picked.length ? (
        <div className="bv-actions" role="toolbar" aria-label="Selected verses">
          <p>{reference(picked)}</p>
          <div className="bv-colors">
            {HIGHLIGHTS.map((h) => (
              <button key={h.key} type="button" className={`bv-color hl-${h.key}`} aria-label={`Highlight ${h.name}`} onClick={() => mark(h.key)} />
            ))}
            <button type="button" className="bv-color is-clear" aria-label="Remove highlight" onClick={() => mark("")}>
              ✕
            </button>
          </div>
          <div className="bv-acts">
            <button type="button" onClick={() => { const allSaved = picked.every((v) => markOf.get(verseKey(place.book, place.chapter, v))?.saved); mark(null, !allSaved); say(allSaved ? "Removed from saved" : "Saved"); }}>
              {picked.every((v) => markOf.get(verseKey(place.book, place.chapter, v))?.saved) ? "Unsave" : "Save"}
            </button>
            <button type="button" onClick={() => void copyText(pickedText()).then((ok) => { say(ok ? "Copied" : "Couldn't copy"); setPicked([]); })}>
              Copy
            </button>
            <button type="button" onClick={() => void shareText(pickedText(), reference(picked)).then((how) => { if (how === "copied") say("Copied, ready to paste"); setPicked([]); })}>
              Share
            </button>
            <button type="button" onClick={() => setPicked([])}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {toast ? (
        <p className="bv-toast" role="status">
          {toast}
        </p>
      ) : null}

      <Sheet open={sheet === "books"} onClose={() => setSheet("")} title={pickBook ? nameOf(pickBook) : "Choose a book"} tag="bible:books" closeLabel={pickBook ? "Books" : "Cancel"}>
        {pickBook ? (
          <div className="bv-chapters">
            {Array.from({ length: BOOKS[pickBook - 1].chapters }, (_, i) => (
              <button
                key={i}
                type="button"
                className={pickBook === place.book && i + 1 === place.chapter ? "is-on" : ""}
                onClick={() => {
                  go(pickBook, i + 1);
                  setSheet("");
                }}
              >
                {i + 1}
              </button>
            ))}
          </div>
        ) : (
          <>
            {(["old", "new"] as const).map((part) => (
              <div key={part}>
                <p className="bv-part">{part === "old" ? "Old Testament" : "New Testament"}</p>
                <div className="bv-books">
                  {BOOKS.filter((b) => b.testament === part).map((b) => (
                    <button key={b.number} type="button" className={b.number === place.book ? "is-on" : ""} onClick={() => (b.chapters === 1 ? (go(b.number, 1), setSheet("")) : setPickBook(b.number))}>
                      {b.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </>
        )}
      </Sheet>

      <Sheet open={sheet === "text"} onClose={() => setSheet("")} title="Text" tag="bible:text" closeLabel="Done">
        <p className="bv-part">Size</p>
        <div className="bv-sizes">
          <button type="button" aria-label="Smaller text" onClick={() => setSize(SIZES[Math.max(0, SIZES.indexOf(size) - 1)] ?? 18)} disabled={size <= SIZES[0]}>
            A−
          </button>
          <span style={{ fontSize: size }}>Aa</span>
          <button type="button" aria-label="Larger text" onClick={() => setSize(SIZES[Math.min(SIZES.length - 1, SIZES.indexOf(size) + 1)] ?? 20)} disabled={size >= SIZES[SIZES.length - 1]}>
            A+
          </button>
        </div>
        <p className="bv-part">Reading look</p>
        <div className="bv-looks">
          {([["", "Like the app"], ["light", "Light"], ["sepia", "Sepia"], ["dark", "Dark"]] as const).map(([key, label]) => (
            <button key={key || "app"} type="button" className={`bv-look is-${key || "app"}${look === key ? " is-on" : ""}`} aria-pressed={look === key} onClick={() => setLook(key)}>
              {label}
            </button>
          ))}
        </div>
      </Sheet>

      <Sheet open={sheet === "saved"} onClose={() => setSheet("")} title="Saved verses" tag="bible:saved" closeLabel="Done">
        {saved.length === 0 ? (
          <p className="pb-quiet">Nothing saved yet. Tap a verse, then Save or a colour.</p>
        ) : (
          <div className="bv-saved">
            {saved.map((m) => {
              const [b, c, v] = m.key.split(":").map(Number);
              return (
                <button
                  key={m.key}
                  type="button"
                  className={m.color ? `hl-${m.color}` : ""}
                  onClick={() => {
                    setSheet("");
                    firstLoad.current = true;
                    setPlace({ translation: "kjv", book: b, chapter: c, verse: v });
                  }}
                >
                  <strong>
                    {nameOf(b)} {c}:{v}
                  </strong>
                  <span>{m.text}</span>
                </button>
              );
            })}
          </div>
        )}
      </Sheet>

      <BibleSearch open={sheet === "search"} onClose={() => setSheet("")} onPick={(b, c, v) => { setSheet(""); firstLoad.current = true; setPlace({ translation: "kjv", book: b, chapter: c, verse: v }); }} />
    </div>
  );
}

function BibleSearch({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (book: number, chapter: number, verse: number) => void }) {
  const [words, setWords] = useState("");
  const hits = useMemo(() => (words.trim().length >= 3 ? searchBible("kjv", words, 80) : []), [words]);
  return (
    <Sheet open={open} onClose={onClose} title="Search the Bible" tag="bible:search">
      <input className="ofc-input" value={words} onChange={(e) => setWords(e.target.value)} placeholder="Words to find, e.g. be still" autoFocus style={{ minHeight: 44, width: "100%" }} />
      {words.trim().length >= 3 && hits.length === 0 ? <p className="pb-quiet">No verses have those words.</p> : null}
      <div className="bv-saved" style={{ marginTop: 10 }}>
        {hits.map((h) => (
          <button key={`${h.book}:${h.chapter}:${h.verse}`} type="button" onClick={() => onPick(h.book, h.chapter, h.verse)}>
            <strong>
              {nameOf(h.book)} {h.chapter}:{h.verse}
            </strong>
            <span>{h.text}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
