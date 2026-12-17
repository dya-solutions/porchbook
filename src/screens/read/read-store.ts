// R4 (17 Dec 2026, REBUILD-PLAN.md rule 2): what Read keeps on this phone.
// - Personal things that must outlive updates (where you stopped in the Bible, highlighted and saved
//   verses, recent searches, chapters read today, where you stopped in each church book) are kept with
//   `lasting`: filed under the person signed in, never read for anyone else (lib/data/phone.ts).
// - How you like to read (text size, Light / Sepia / Dark, tapping words to study them) are phone
//   settings, the same for everyone on this phone.
// Older versions kept some of these under shared names: they're brought in once, then removed.

import { useEffect, useState } from "react";
import { lasting, setting } from "@/lib/data/phone";
import type { BiblePlace } from "@/lib/porch/bible-engine";

const CHANGED = "porch-read-kept";
const told = () => window.dispatchEvent(new Event(CHANGED));

/** Read something kept for this person; an older version's copy is moved in the first time. */
export function keptOrOld<T>(name: string, oldKey: string, check: (value: unknown) => T | undefined): T | undefined {
  const now = lasting.get<T>(name);
  if (now !== undefined) return now;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(oldKey);
  } catch {
    return undefined; // storage refused (private mode): nothing kept
  }
  if (raw === null) return undefined;
  let value: T | undefined;
  try {
    value = check(JSON.parse(raw));
  } catch {
    value = undefined; // an unreadable old copy is simply dropped
  }
  // The old copy goes only once it's safely filed for this person.
  if (value === undefined || lasting.set(name, value)) localStorage.removeItem(oldKey);
  return value;
}

/** A kept value as React state: read after the page has drawn (no mismatch), and kept in step. */
function useKept<T>(read: () => T, fallback: T): T {
  const [value, setValue] = useState<T>(fallback);
  useEffect(() => {
    const again = () => setValue(read());
    again();
    window.addEventListener(CHANGED, again);
    return () => window.removeEventListener(CHANGED, again);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return value;
}

// ---------------- The Bible ----------------

const START_PLACE: BiblePlace = { translation: "kjv", book: 43, chapter: 3, verse: 16 };

function asPlace(value: unknown): BiblePlace | undefined {
  const v = value as Partial<BiblePlace> | null;
  if (!v || typeof v.book !== "number" || v.book < 1 || v.book > 66 || typeof v.chapter !== "number" || v.chapter < 1) return undefined;
  const translation = typeof v.translation === "string" && (v.translation === "kjv" || v.translation.startsWith("module:")) ? v.translation : "kjv";
  return { translation, book: v.book, chapter: v.chapter, verse: typeof v.verse === "number" && v.verse > 0 ? v.verse : 1 };
}

/** Where this person stopped in the Bible. */
export function biblePlace(): BiblePlace {
  return keptOrOld("bible:place", "porch-bible-place", asPlace) ?? START_PLACE;
}
export function keepBiblePlace(place: BiblePlace) {
  lasting.set("bible:place", place);
}
export function useBiblePlace(): BiblePlace | null {
  return useKept<BiblePlace | null>(biblePlace, null);
}

/** A verse someone highlighted or saved: "43:3:16". */
export type VerseMark = { key: string; color: string; saved: boolean; text: string; at: string };
export const verseKey = (book: number, chapter: number, verse: number) => `${book}:${chapter}:${verse}`;
export const HIGHLIGHTS = [
  { key: "gold", name: "Gold" },
  { key: "olive", name: "Green" },
  { key: "blue", name: "Blue" },
  { key: "rose", name: "Rose" },
] as const;

function asMarks(value: unknown): VerseMark[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((m): m is VerseMark => Boolean(m) && typeof (m as VerseMark).key === "string");
}
const marks = () => keptOrOld("bible:marks", "pb-verse-marks", asMarks) ?? [];
export function useVerseMarks(): [VerseMark[], (next: VerseMark[]) => boolean] {
  const value = useKept(marks, [] as VerseMark[]);
  return [
    value,
    (next) => {
      const ok = lasting.set("bible:marks", next);
      told();
      return ok;
    },
  ];
}

function asWords(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string").slice(0, 6) : undefined;
}
/** The last six things searched for in the Bible. */
export function recentSearches(): string[] {
  return keptOrOld("bible:recent", "porch-bible-recent", asWords) ?? [];
}
export function keepSearch(query: string): string[] {
  const q = query.trim();
  if (q.length < 2) return recentSearches();
  const list = [q, ...recentSearches().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 6);
  lasting.set("bible:recent", list);
  return list;
}

/** The reading day (Kampala's date, turning over at midnight there, as the devotionals do). */
export const readingDay = (now = Date.now()) => new Date(now + 3 * 3600_000).toISOString().slice(0, 10);

/** Chapters read today: a chapter counts once you've stayed on it for 30 seconds. */
export function chaptersToday(): number {
  const today = lasting.get<{ day: string; read: string[] }>("bible:today");
  return today?.day === readingDay() ? today.read.length : 0;
}
export function countChapter(book: number, chapter: number): number {
  const day = readingDay();
  const now = lasting.get<{ day: string; read: string[] }>("bible:today");
  const read = now?.day === day ? now.read : [];
  const id = `${book}:${chapter}`;
  if (!read.includes(id)) lasting.set("bible:today", { day, read: [...read, id] });
  return read.includes(id) ? read.length : read.length + 1;
}

// ---------------- Church books ----------------

/** Where this person stopped in a book (a PDF's page and how far down it, or a text book's part). */
export function bookPlace(key: string): number {
  const value = keptOrOld<number>(`book:${key}`, `porch-pdf-place:${key}`, (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined));
  return value ?? 0;
}
export function keepBookPlace(key: string, place: number) {
  lasting.set(`book:${key}`, Math.round(place * 1000) / 1000);
}

// ---------------- How you like to read (phone settings) ----------------

export const SIZES = [16, 18, 20, 22, 25, 28];
export type ReadingLook = "" | "light" | "sepia" | "dark";

function useSetting<T>(name: string, parse: (raw: string | null) => T, show: (value: T) => string): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => parse(null));
  useEffect(() => {
    const again = () => setValue(parse(setting.get(name)));
    again();
    window.addEventListener(CHANGED, again);
    return () => window.removeEventListener(CHANGED, again);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  return [
    value,
    (next) => {
      setting.set(name, show(next));
      told();
    },
  ];
}

/** Text size for the Bible, the devotional and books. */
export function useReadingSize() {
  return useSetting<number>(
    "pb-read-size",
    (raw) => {
      const n = Number(raw);
      return SIZES.includes(n) ? n : 18;
    },
    String,
  );
}
/** "" = like the app (Light or Dark); or a reading look of its own. */
export function useReadingLook() {
  return useSetting<ReadingLook>(
    "pb-read-look",
    (raw) => {
      const v = (raw ?? "").replace(/"/g, "");
      return v === "light" || v === "sepia" || v === "dark" ? v : "";
    },
    (v) => v,
  );
}
/** Tap a word in the Bible to see its Hebrew or Greek (on), or tap verses to pick them (off). */
export function useStudyWords() {
  return useSetting<boolean>("pb-read-study", (raw) => raw === "1" || raw === "true", (v) => (v ? "1" : "0"));
}
