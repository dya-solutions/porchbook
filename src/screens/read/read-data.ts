// R4 (17 Dec 2026, REBUILD-PLAN.md rule 2): everything Read loads, through the shared data layer only.
// Keys start with "read:", so `refreshData("read:")` freshens every Read screen. Today's devotional is
// fetched quietly while Porchbook is open (the shared clock), so it opens at once and with no data.

import { useRef } from "react";
import { useData } from "@/lib/data/use-data";
import { load } from "@/lib/data/store";
import { after, every } from "@/lib/data/live";
import { lasting } from "@/lib/data/phone";
import { reportProblem } from "@/lib/data/problems";
import type { Seed } from "@/frame/frame-data";
import { getBearerToken } from "@/lib/auth/client";
import { loadReadDoc, loadReadShelf, type ReadBook } from "@/lib/porch/read";
import { devotionalToday } from "@/lib/porch/devotionals";
import { getBibleSites, type BibleSite } from "@/lib/porch/bible-sites";
import { englishOf } from "@/lib/porch/devotion-text";
import { keptDoc } from "./kept-books";
import { keptOrOld, readingDay } from "./read-store";

function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

// ---------------- Read's home: the church books and which devotional ----------------

export type Shelf = {
  admin: boolean;
  /** The church's own books, in the order its admins chose. */
  books: ReadBook[];
  devotion: { source: string; title: string };
  /** PDF books with no cover yet: an admin's phone makes them (pdf-cover.ts). */
  needCovers: string[];
};
const STANDING = new Set(["bible", "devotion", "notebook"]);

export const shelfKey = (me: string) => `read:shelf:${me}`;
export function useShelf(me: string, seed: Seed) {
  const latest = useLatest(seed);
  return useData<Shelf>(
    me ? shelfKey(me) : null,
    async () => {
      const result = await loadReadShelf({ data: latest.current });
      return {
        admin: result.isFounder,
        books: result.books.filter((book) => !STANDING.has(book.key) && book.title !== "Notebook"),
        devotion: result.devotion,
        needCovers: result.needCovers ?? [],
      };
    },
    { phone: true, fresh: 60_000, what: "Read" },
  );
}

// ---------------- Today's devotional from a website (Phaneroo's, or the church's link) ----------------

export type DayCopy = { day: string; link: string; html: string; at: number };

/** The last 7 days' devotionals, kept for this person (newest first). */
export function keptDays(): DayCopy[] {
  // Older versions kept them under a shared name (with "savedAt"): moved in once.
  const list = keptOrOld<DayCopy[]>("devotion:days", "porch-devotion-days", (v) =>
    Array.isArray(v) ? v.map((d) => ({ day: d?.day, link: d?.link ?? "", html: d?.html, at: d?.at ?? d?.savedAt ?? 0 })) : undefined,
  );
  return Array.isArray(list) ? list.filter((d) => d && typeof d.html === "string" && d.html && d.day).sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, 7) : [];
}
function keepDay(copy: DayCopy) {
  const list = [copy, ...keptDays().filter((d) => d.day !== copy.day)].sort((a, b) => (a.day < b.day ? 1 : -1));
  // A full phone keeps fewer days rather than none.
  for (let n = Math.min(7, list.length); n > 0; n -= 1) if (lasting.set("devotion:days", list.slice(0, n))) return;
}

/** Ask which page is today's devotional; fetch it (once) and keep it. Null: the church has none from a website. */
async function fetchDevotion(seed: Seed): Promise<DayCopy | null> {
  try {
    return await fetchToday(seed);
  } catch (error) {
    // No data (or the website is down): the newest copy kept on the phone, with the problem noted.
    const kept = keptDays()[0];
    if (kept) {
      if (navigator.onLine !== false) reportProblem("read:devotion", error);
      return kept;
    }
    throw error;
  }
}
async function fetchToday(seed: Seed): Promise<DayCopy | null> {
  const doc = await loadReadDoc({ data: { ...seed, key: "devotion" } });
  if (!doc.ok || !doc.link) return null;
  const same = keptDays().find((d) => d.link === doc.link);
  if (same) return same;
  const token = getBearerToken();
  const response = await fetch(`/api/browse?url=${encodeURIComponent(doc.link)}${token ? `&t=${encodeURIComponent(token)}` : ""}`);
  if (!response.ok) throw new Error(`Couldn't fetch today's devotional (${response.status}).`);
  const html = englishOf(await response.text());
  if (!html) throw new Error("Today's devotional page had no words to show.");
  const copy = { day: readingDay(), link: doc.link, html, at: Date.now() };
  keepDay(copy);
  return copy;
}

const devotionKey = (me: string) => `read:devotion:${me}`;
const DEVOTION_FRESH = 4.5 * 60_000;
export function useDevotion(me: string, seed: Seed, wanted: boolean) {
  const latest = useLatest(seed);
  return useData<DayCopy | null>(wanted && me ? devotionKey(me) : null, () => fetchDevotion(latest.current), {
    phone: true,
    fresh: DEVOTION_FRESH,
    live: 5 * 60_000,
    liveHidden: 0,
    what: "today's devotional",
  });
}

/**
 * Once per person, while Porchbook is open: a few seconds after it opens, and every 5 minutes while it's
 * on screen, ask whether a new devotional has been posted, and keep it on the phone if so.
 */
export function warmReading(me: string, seed: Seed): () => void {
  const look = () => void load(devotionKey(me), () => fetchDevotion(seed), { phone: true, fresh: DEVOTION_FRESH, what: "today's devotional" });
  const stopFirst = after("read:devotion-first", 4000, look);
  const stopEvery = every("read:devotion", 5 * 60_000, look, { hidden: 0 });
  return () => {
    stopFirst();
    stopEvery();
  };
}

// ---------------- The church's own devotionals (one a day) ----------------

/** The phone's date, "2026-12-17". */
export function localDay(offset = 0) {
  const d = new Date(Date.now() + offset * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export type OwnToday = Extract<Awaited<ReturnType<typeof devotionalToday>>, { ok: true }>;
export const ownDevotionKey = (me: string) => `read:own-devotion:${me}`;
export function useOwnDevotional(me: string, wanted: boolean) {
  return useData<OwnToday>(
    wanted && me ? ownDevotionKey(me) : null,
    async () => {
      const result = await devotionalToday({ data: { today: localDay() } });
      if (!result.ok) throw new Error(result.error);
      return result;
    },
    { phone: true, fresh: 60_000, what: "the devotional" },
  );
}

// ---------------- A church book ----------------

export type OpenBook = Awaited<ReturnType<typeof loadReadDoc>>;
export const bookKey = (me: string, key: string) => `read:book:${me}:${key}`;
/** A book's words (or its PDF's details). With no data, the copy downloaded to this phone. */
export function useBook(me: string, seed: Seed, key: string) {
  const latest = useLatest(seed);
  return useData<OpenBook>(
    me && key ? bookKey(me, key) : null,
    async () => {
      try {
        return await loadReadDoc({ data: { ...latest.current, key } });
      } catch (error) {
        const copy = await keptDoc(me, key);
        if (copy) return copy;
        throw navigator.onLine === false ? new Error("No data, and this book isn't downloaded to this phone.") : error;
      }
    },
    { fresh: 60_000, what: "this book" },
  );
}

// ---------------- Other Bible versions (websites the church chose) ----------------

export type Sites = { sites: BibleSite[]; canEdit: boolean };
export const sitesKey = (me: string) => `read:sites:${me}`;
export function useBibleSites(me: string, wanted: boolean) {
  return useData<Sites>(
    wanted && me ? sitesKey(me) : null,
    async () => {
      const result = await getBibleSites();
      if (!result.ok) throw new Error("Couldn't open the other versions.");
      return { sites: result.sites, canEdit: result.canEdit };
    },
    { phone: true, fresh: 5 * 60_000, what: "the other versions" },
  );
}
