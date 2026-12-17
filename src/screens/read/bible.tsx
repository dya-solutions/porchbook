// R4 (17 Dec 2026): the Bible, written fresh. One reader for reading and study (the old simple reader
// and the old study reader are both gone):
// - The chapter in a calm centred column, at your text size and reading look; full screen moves the
//   app's bars aside. Opens where you stopped (book, chapter and the verse at the top of the screen).
// - Book and chapter picker, previous / next chapter, chapters read today, and "Discuss this chapter"
//   (the church's public groups on it).
// - Tap verses to pick them: highlight (4 colours), save, copy, share, study a word, other versions.
// - "Tap words to study" (Aa): tapping a word shows its Hebrew or Greek at once (Strong's), with
//   "Study this word" for the full word study.
// - Search (words, a reference like "jn 3 16", a Strong's number or a Hebrew / Greek word), dictionary.
// - In the Porchbook Android app, its extra Bibles (modules) can be read and searched here too.
// The KJV is kept on the phone (bible-engine.ts), so it opens with no data once loaded.

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Expand, Search, Shrink } from "lucide-react";
import { useData } from "@/lib/data/use-data";
import { after } from "@/lib/data/live";
import { BOOKS, chapterCount, chapterVerses, openBible, type BiblePlace } from "@/lib/porch/bible-engine";
import type { TaggedWord } from "@/lib/porch/strongs";
import { ProblemNote } from "@/frame/problem";
import { Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { biblePlace, chaptersToday, countChapter, keepBiblePlace, useReadingLook, useReadingSize, useStudyWords, useVerseMarks, verseKey, type VerseMark } from "./read-store";
import { BooksSheet, DictionarySheet, SavedSheet, SearchSheet, StudySheet, TalkSheet, TextSheet, VerseActions, WordCard, verseWords, type Study } from "./bible-sheets";
import { BibleSites } from "./bible-sites";
import { useFullReading, useSaid } from "./read-parts";

// ---- The Porchbook Android app's own Bibles ----
type Bridge = {
  prepareBibles?: () => string;
  listBibles?: () => string;
  bibleBooks?: (file: string) => string;
  bibleChapter?: (file: string, book: number, chapter: number) => string;
  bibleSearch?: (file: string, query: string) => string;
};
export type Module = { file: string; title: string };
export const bridge = (): Bridge | null => (typeof window === "undefined" ? null : ((window as Window & { PorchApp?: Bridge }).PorchApp ?? null));
export function fromBridge<T>(raw: string | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null; // the app answered something unreadable: treated as no answer
  }
}

const bookName = (book: number) => BOOKS[book - 1]?.name ?? "";

/** "John 3:16-18,20" for picked verses. */
function referenceOf(book: number, chapter: number, verses: number[]) {
  const sorted = [...verses].sort((a, b) => a - b);
  const runs: string[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    runs.push(i === j ? String(sorted[i]) : `${sorted[i]}-${sorted[j]}`);
    i = j;
  }
  return `${bookName(book)} ${chapter}:${runs.join(",")}`;
}

export function BibleScreen() {
  const me = useMe();
  const kjv = useData("read:bible", async () => {
    await openBible();
    return true;
  }, { fresh: Number.MAX_SAFE_INTEGER, what: "the Bible", limit: 45_000 });
  const [place, setPlace] = useState<BiblePlace | null>(null);
  const [modules, setModules] = useState<Module[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  const [sheet, setSheet] = useState<"" | "books" | "text" | "saved" | "search" | "dictionary" | "study" | "talk">("");
  const [study, setStudy] = useState<Study | null>(null);
  const [word, setWord] = useState<{ verse: number; index: number; word: TaggedWord; all: TaggedWord[] } | null>(null);
  const [sitesAt, setSitesAt] = useState<number | null>(null);
  const [dictWord, setDictWord] = useState("");
  const [read, setRead] = useState(0);
  const [size] = useReadingSize();
  const [look] = useReadingLook();
  const [studyWords] = useStudyWords();
  const [marks, setMarks] = useVerseMarks();
  const [full, setFull] = useFullReading();
  const said = useSaid();
  const landing = useRef(true);

  // Where you stopped, and the Android app's own Bibles.
  useEffect(() => {
    setPlace(biblePlace());
    setRead(chaptersToday());
    const app = bridge();
    app?.prepareBibles?.();
    const listed = fromBridge<Module[]>(app?.listBibles?.());
    if (Array.isArray(listed)) setModules(listed.filter((m) => m.file && m.title));
  }, []);

  const local = !place?.translation.startsWith("module:");
  const moduleFile = place && !local ? place.translation.slice(7) : "";
  const verses = useMemo<string[] | null>(() => {
    if (!place) return null;
    if (local) return kjv.data ? (chapterVerses("kjv", place.book, place.chapter) ?? []) : null;
    const books = fromBridge<{ ok?: boolean; books?: { number: number }[] }>(bridge()?.bibleBooks?.(moduleFile));
    const book = books?.books?.find((b) => b.number === place.book);
    const chapter = book ? fromBridge<{ ok?: boolean; verses?: { text: string }[] }>(bridge()?.bibleChapter?.(moduleFile, book.number, place.chapter)) : null;
    return chapter?.ok ? (chapter.verses ?? []).map((v) => v.text) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place?.translation, place?.book, place?.chapter, kjv.data]);

  // Keep the place; a chapter you stay on for 30 seconds counts as read today.
  useEffect(() => {
    if (!place) return;
    keepBiblePlace(place);
    return after("read:chapter-read", 30_000, () => setRead(countChapter(place.book, place.chapter)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place?.book, place?.chapter, place?.translation]);

  // Opening: back at the verse you stopped at. A new chapter starts at its top.
  useEffect(() => {
    if (!verses?.length || !place) return;
    if (landing.current && place.verse > 1) document.getElementById(`v-${place.verse}`)?.scrollIntoView({ block: "start" });
    else if (!landing.current) document.querySelector(".rd-bible-top")?.scrollIntoView({ block: "start" });
    landing.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verses]);

  // Remember the verse at the top of the screen as you read.
  useEffect(() => {
    if (!verses?.length || !place) return;
    const seen = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        const verse = Number(top?.target.getAttribute("data-v"));
        if (verse) keepBiblePlace({ ...place, verse });
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    document.querySelectorAll(".rd-verse").forEach((el) => seen.observe(el));
    return () => seen.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verses]);

  if (!place) return <div className="rd-bible" />;

  const count = local ? chapterCount("kjv", place.book) : (BOOKS[place.book - 1]?.chapters ?? 1);
  const markOf = new Map(marks.map((m) => [m.key, m]));
  const go = (next: Partial<BiblePlace>, land = false) => {
    setPicked([]);
    setWord(null);
    landing.current = land;
    setPlace({ ...place, verse: 1, ...next });
  };
  const turn = (step: 1 | -1) => {
    const chapter = place.chapter + step;
    if (chapter >= 1 && chapter <= count) return go({ chapter });
    const book = place.book + step;
    if (book < 1 || book > 66) return;
    go({ book, chapter: step > 0 ? 1 : chapterCount("kjv", book) });
  };
  const pick = (v: number) => setPicked((list) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]));

  function mark(color: string | null, save?: boolean) {
    if (!place || !verses) return;
    const at = new Date().toISOString();
    const keys = picked.map((v) => verseKey(place.book, place.chapter, v));
    let next: VerseMark[] = marks.filter((m) => !keys.includes(m.key));
    for (const v of picked) {
      const key = verseKey(place.book, place.chapter, v);
      const old = markOf.get(key);
      const c = color === null ? (old?.color ?? "") : color;
      const s = save === undefined ? Boolean(old?.saved) : save;
      if (c || s) next = [...next, { key, color: c, saved: s, text: verses[v - 1] ?? "", at }];
    }
    if (!setMarks(next)) said.show("This phone's storage is full: the highlight couldn't be kept.");
    setPicked([]);
  }

  /** Tap a word (study words on): its Hebrew or Greek at once. */
  async function tapWord(verse: number, text: string, index: number, raw: string) {
    const all = await verseWords(place!.book, place!.chapter, verse, text, local);
    setWord({ verse, index, word: all[index] ?? { index, word: raw, ids: [] }, all });
  }
  /** The full word study for a verse (the first word, or the one tapped). */
  async function openStudy(verse: number, chosen?: TaggedWord, all?: TaggedWord[]) {
    const text = verses?.[verse - 1] ?? "";
    const words = all ?? (await verseWords(place!.book, place!.chapter, verse, text, local));
    const first = chosen ?? words.find((w) => w.ids.length) ?? words[0] ?? { index: 0, word: "", ids: [] };
    setWord(null);
    setStudy({ reference: `${bookName(place!.book)} ${place!.chapter}:${verse}`, word: first, words, id: first.ids[0] ?? "" });
    setSheet("study");
  }

  const lookClass = look ? ` is-${look}` : "";
  const translationName = local ? "KJV" : (modules.find((m) => `module:${m.file}` === place.translation)?.title ?? "Other");

  return (
    <div className={`rd-bible${lookClass}`} style={{ ["--rd-size" as string]: `${size}px` }}>
      <div className="rd-bar" role="toolbar" aria-label="Bible">
        <button type="button" className="rd-where" onClick={() => setSheet("books")} aria-label={`Choose a book and chapter. Now ${bookName(place.book)} ${place.chapter}`}>
          <span>
            {bookName(place.book)} {place.chapter}
          </span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
        {modules.length ? (
          <button type="button" className="rd-chipbtn" onClick={() => setSheet("text")} aria-label={`Translation: ${translationName}. Change it`}>
            {translationName}
          </button>
        ) : null}
        <span className="rd-spacer" />
        <button type="button" className="rd-icon" aria-label="Search the Bible" onClick={() => setSheet("search")}>
          <Search size={20} />
        </button>
        <button type="button" className="rd-icon rd-aa" aria-label="Text size, look and word study" onClick={() => setSheet("text")}>
          Aa
        </button>
        <button type="button" className="rd-icon" aria-label={full ? "Leave full screen" : "Full screen"} aria-pressed={full} onClick={() => setFull(!full)}>
          {full ? <Shrink size={20} /> : <Expand size={20} />}
        </button>
      </div>

      <article className="rd-column rd-page">
        <h1 className="rd-bible-top">
          {bookName(place.book)} <span>{place.chapter}</span>
        </h1>
        {local && kjv.status === "problem" && !kjv.data ? (
          <ProblemNote words={kjv.problem ?? "The Bible couldn't open. Check your data, then try again."} onRetry={kjv.retry} />
        ) : verses === null ? (
          <div className="rd-lines" role="status" aria-label="Opening the chapter">
            {Array.from({ length: 9 }, (_, i) => (
              <span key={i} className="ui-shape" style={{ width: `${70 + ((i * 37) % 30)}%` }} />
            ))}
          </div>
        ) : verses.length === 0 ? (
          <p className="rd-quiet">This chapter isn&apos;t in {translationName}. Choose another chapter or translation.</p>
        ) : (
          <div className="rd-text">
            {verses.map((text, index) => {
              const v = index + 1;
              const m = markOf.get(verseKey(place.book, place.chapter, v));
              const on = picked.includes(v);
              return (
                <span key={v} id={`v-${v}`} data-v={v} className={`rd-verse${m?.color ? ` hl-${m.color}` : ""}${on ? " is-picked" : ""}`}>
                  <button type="button" className="rd-vnum" aria-pressed={on} aria-label={`Verse ${v}${on ? ", picked" : ""}`} onClick={() => pick(v)}>
                    {v}
                  </button>
                  {studyWords ? (
                    <Words text={text} marked={word?.verse === v ? word.index : -1} onWord={(at, raw) => void tapWord(v, text, at, raw)} />
                  ) : (
                    <span className="rd-vtext" onClick={() => pick(v)}>
                      {text}
                    </span>
                  )}
                  {m?.saved ? <span className="rd-saved-dot" role="img" aria-label="Saved" /> : null}{" "}
                </span>
              );
            })}
          </div>
        )}
        {verses?.length ? (
          <>
            <div className="rd-turn">
              <button type="button" className="ui-btn is-quiet" onClick={() => turn(-1)} disabled={place.book === 1 && place.chapter === 1}>
                ← Previous
              </button>
              <button type="button" className="ui-btn" onClick={() => turn(1)} disabled={place.book === 66 && place.chapter === count}>
                Next chapter →
              </button>
            </div>
            <p className="rd-read-today">
              Chapters read today <b>{read}</b>
            </p>
          </>
        ) : null}
        <div className="rd-foot">
          <button type="button" className="rd-link" onClick={() => setSheet("saved")}>
            Saved and highlighted verses{marks.length ? ` (${marks.length})` : ""}
          </button>
          <button type="button" className="rd-link" onClick={() => setSheet("dictionary")}>
            Bible dictionary
          </button>
          <button type="button" className="rd-link" onClick={() => setSheet("talk")}>
            Discuss this chapter
          </button>
        </div>
      </article>

      {picked.length && verses ? (
        <VerseActions
          reference={referenceOf(place.book, place.chapter, picked)}
          text={`${[...picked].sort((a, b) => a - b).map((v) => verses[v - 1] ?? "").join(" ")}\n${referenceOf(place.book, place.chapter, picked)} (${translationName})`}
          allSaved={picked.every((v) => markOf.get(verseKey(place.book, place.chapter, v))?.saved)}
          onMark={mark}
          onStudy={() => void openStudy(Math.min(...picked))}
          onVersions={() => setSitesAt(Math.min(...picked))}
          onDone={(words) => {
            if (words) said.show(words);
            setPicked([]);
          }}
        />
      ) : null}
      {word ? (
        <WordCard
          word={word.word}
          local={local}
          onClose={() => setWord(null)}
          onStudy={() => void openStudy(word.verse, word.word, word.all)}
        />
      ) : null}
      <Said text={said.text} />

      <BooksSheet open={sheet === "books"} place={place} onClose={() => setSheet("")} onGo={(book, chapter) => (setSheet(""), go({ book, chapter }))} />
      <TextSheet open={sheet === "text"} onClose={() => setSheet("")} modules={modules} translation={place.translation} onTranslation={(t) => go({ translation: t, chapter: Math.min(place.chapter, t === "kjv" ? chapterCount("kjv", place.book) : place.chapter), verse: picked[0] ?? 1 }, true)} />
      <SavedSheet open={sheet === "saved"} marks={marks} onClose={() => setSheet("")} onGo={(b, c, v) => (setSheet(""), go({ book: b, chapter: c, verse: v }, true))} />
      <SearchSheet
        open={sheet === "search"}
        onClose={() => setSheet("")}
        place={place}
        moduleFile={moduleFile}
        onGo={(b, c, v) => (setSheet(""), go({ book: b, chapter: c, verse: v }, true))}
        onStudy={(next) => (setStudy(next), setSheet("study"))}
      />
      <DictionarySheet open={sheet === "dictionary"} start={dictWord} onClose={() => setSheet("")} />
      <StudySheet
        open={sheet === "study"}
        study={study}
        me={me.id}
        onClose={() => setSheet("")}
        onStudy={setStudy}
        onGo={(b, c, v) => (setSheet(""), go({ book: b, chapter: c, verse: v }, true))}
        onDictionary={(w) => (setDictWord(w), setSheet("dictionary"))}
        onSaid={said.show}
      />
      <TalkSheet open={sheet === "talk"} me={me.id} chapter={`${bookName(place.book)} ${place.chapter}`} onClose={() => setSheet("")} />
      {sitesAt !== null ? <BibleSites me={me.id} book={{ number: place.book, name: bookName(place.book) }} chapter={place.chapter} verse={sitesAt} onClose={() => setSitesAt(null)} /> : null}
    </div>
  );
}

/** A verse as words you can tap (study words on). */
function Words({ text, marked, onWord }: { text: string; marked: number; onWord: (index: number, word: string) => void }) {
  let at = -1;
  return (
    <span className="rd-vtext">
      {text.split(/(\s+)/).map((part, i) => {
        if (!/[A-Za-z]/.test(part)) return <span key={i}>{part}</span>;
        at += 1;
        const index = at;
        return (
          <button key={i} type="button" className={`rd-word${index === marked ? " is-on" : ""}`} onClick={() => onWord(index, part)}>
            {part}
          </button>
        );
      })}
    </span>
  );
}
