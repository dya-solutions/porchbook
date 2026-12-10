// 10 Dec 2026 (UX rebuild of Read): how each person likes to read, kept on this phone.
// Text size and a reading look (Light, Sepia or Dark) shared by the Bible, the devotional and books;
// highlighted and saved verses.
import { useEffect, useState } from "react";

export type ReadingLook = "light" | "sepia" | "dark";
const SIZE_KEY = "pb-read-size";
const LOOK_KEY = "pb-read-look";
const MARKS_KEY = "pb-verse-marks";
export const SIZES = [16, 18, 20, 22, 25, 28];

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: this visit still remembers */
  }
  window.dispatchEvent(new Event(`pb-pref:${key}`));
}
function usePref<T>(key: string, fallback: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(fallback);
  useEffect(() => {
    setValue(read(key, fallback));
    const again = () => setValue(read(key, fallback));
    window.addEventListener(`pb-pref:${key}`, again);
    return () => window.removeEventListener(`pb-pref:${key}`, again);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return [value, (next: T) => write(key, next)];
}

export function useReadingSize() {
  return usePref<number>(SIZE_KEY, 18);
}
/** "" = follow the app's own Light/Dark. */
export function useReadingLook() {
  return usePref<ReadingLook | "">(LOOK_KEY, "");
}

/** A verse someone highlighted or saved: "43:3:16" → colour ("" = saved, no colour). */
export type VerseMark = { key: string; color: string; saved: boolean; text: string; at: string };
export function useVerseMarks() {
  return usePref<VerseMark[]>(MARKS_KEY, []);
}
export const verseKey = (book: number, chapter: number, verse: number) => `${book}:${chapter}:${verse}`;
export const HIGHLIGHTS = [
  { key: "gold", name: "Gold" },
  { key: "olive", name: "Green" },
  { key: "blue", name: "Blue" },
  { key: "rose", name: "Rose" },
];

/** Share words with the phone's own share sheet, or copy them when it has none. */
export async function shareText(text: string, title = "Porchbook"): Promise<"shared" | "copied" | "failed"> {
  try {
    if (navigator.share) {
      await navigator.share({ title, text });
      return "shared";
    }
  } catch (error) {
    if ((error as Error)?.name === "AbortError") return "failed";
  }
  return (await copyText(text)) ? "copied" : "failed";
}
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Full-screen reading: the top bar and the menu bar step aside (tap the page to bring them back). */
export function setFullReading(on: boolean) {
  document.body.classList.toggle("pb-read-full", on);
}
