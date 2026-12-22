// R1 (16 Dec 2026, REBUILD-PLAN.md rule 2): the one shared data layer. Every screen loads its data
// through here (use-data.ts is the React side), so:
// - the same question is asked once, and every screen showing it shares the answer;
// - an answer shows at once from memory (or from the phone, filed under the person signed in) and is
//   freshened behind it;
// - a failure is retried by itself (2 s, 5 s, 15 s, 30 s, then every minute while on screen), shown
//   kindly, and reported;
// - after a change, `refreshData(prefix)` freshens every screen showing that data.

import { after } from "./live.ts";
import { phoneGet, phoneSet } from "./phone.ts";
import { reportProblem, kindWords } from "./problems.ts";
import { askingServer, PATIENCE, serverAnswered, stillPatient, stopWaiting, wakingSlowly } from "./waking.ts";

export type Status = "loading" | "ready" | "problem";

export type Snapshot<T> = {
  data: T | undefined;
  status: Status;
  /** Kind words for a failure (shown with Try again), or null. */
  problem: string | null;
  /** Freshening behind data already shown. */
  refreshing: boolean;
  /** When the data was last loaded (0 = never). */
  at: number;
};

export type LoadOptions = {
  /** How long an answer counts as fresh (ms). Default 15 s. */
  fresh?: number;
  /** Ask again even if the answer is fresh. */
  force?: boolean;
  /** Keep the answer on the phone (filed under the person signed in), so it shows at once next time. */
  phone?: boolean;
  /** What it is, for the kind words ("your messages"). */
  what?: string;
  /** Give up on one try after this long (ms), so a request that hangs is retried like a failure. Default 20 s. */
  limit?: number;
};

type Entry = {
  snap: Snapshot<unknown>;
  loader?: () => Promise<unknown>;
  options: LoadOptions;
  flight?: Promise<unknown>;
  tries: number;
  listeners: Set<() => void>;
  /** Bumped by resetData, so an answer from before a reset is thrown away. */
  era: number;
};

let RETRY_DELAYS = [2_000, 5_000, 15_000, 30_000, 60_000];
let LIMIT = 20_000;

/** 18 Dec 2026: a request that never answers (a stuck fetch, phone storage that doesn't open) counts as a
 * failure after `ms`, so the screen says so with Try again and retries, instead of waiting forever. */
function inTime<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out: this is taking longer than usual.")), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
const entries = new Map<string, Entry>();
let era = 0;

const EMPTY: Snapshot<unknown> = { data: undefined, status: "loading", problem: null, refreshing: false, at: 0 };

function entryFor(key: string): Entry {
  let entry = entries.get(key);
  if (!entry) {
    entry = { snap: EMPTY, options: {}, tries: 0, listeners: new Set(), era };
    entries.set(key, entry);
  }
  return entry;
}

function put(key: string, entry: Entry, change: Partial<Snapshot<unknown>>) {
  entry.snap = { ...entry.snap, ...change };
  for (const listener of [...entry.listeners]) listener();
}

/** The answer for `key` as it is now (never asks the server). */
export function peek<T>(key: string): Snapshot<T> {
  return (entries.get(key)?.snap ?? EMPTY) as Snapshot<T>;
}

/** Be told whenever `key` changes. Returns an unsubscribe function. */
export function subscribe(key: string, listener: () => void): () => void {
  const entry = entryFor(key);
  entry.listeners.add(listener);
  return () => entry.listeners.delete(listener);
}

/**
 * Load `key` with `loader` (or give the fresh answer already held). Never throws: failures become a
 * "problem" snapshot, are reported, and are retried by themselves.
 */
export function load<T>(key: string, loader: () => Promise<T>, options: LoadOptions = {}): Promise<T | undefined> {
  const entry = entryFor(key);
  entry.loader = loader as () => Promise<unknown>;
  entry.options = { ...entry.options, ...options };
  const fresh = options.fresh ?? 15_000;

  // First time this visit: show what the phone kept for this person straight away.
  if (entry.snap.at === 0 && entry.snap.data === undefined && options.phone) {
    const kept = phoneGet<{ at: number; data: T }>(`data/${key}`);
    if (kept) entry.snap = { ...entry.snap, data: kept.data, status: "ready", at: 0 };
  }

  if (entry.flight) return entry.flight as Promise<T | undefined>;
  if (!options.force && entry.snap.at > 0 && Date.now() - entry.snap.at < fresh && entry.snap.status === "ready") {
    return Promise.resolve(entry.snap.data as T);
  }
  return start(key, entry) as Promise<T | undefined>;
}

function start(key: string, entry: Entry): Promise<unknown> {
  const loader = entry.loader;
  if (!loader) return Promise.resolve(entry.snap.data);
  const startedIn = entry.era;
  const hasData = entry.snap.data !== undefined;
  put(key, entry, hasData ? { refreshing: true } : { status: entry.snap.status === "problem" ? "problem" : "loading", refreshing: true });
  // 22 Dec 2026: after a quiet spell the server may be waking up; the first answer gets up to 25 s.
  askingServer();
  const limit = entry.options.limit ?? LIMIT;
  const flight = inTime(Promise.resolve().then(loader), stillPatient() ? Math.max(limit, PATIENCE) : limit)
    .then(
      (data) => {
        if (entry.era !== startedIn) return undefined;
        entry.flight = undefined;
        entry.tries = 0;
        serverAnswered();
        put(key, entry, { data, status: "ready", problem: null, refreshing: false, at: Date.now() });
        if (entry.options.phone) phoneSet(`data/${key}`, { at: Date.now(), data });
        return data;
      },
      (error: unknown) => {
        if (entry.era !== startedIn) return undefined;
        entry.flight = undefined;
        const signedOut = /Unauthorized/i.test(String((error as Error)?.message ?? error));
        // 22 Dec 2026: the server is still waking up. Not a problem yet: say "Waking up…" and try again
        // quietly in 2 s. If it still fails once the 25 s are up, it is reported and shown as usual.
        if (!signedOut && stillPatient()) {
          wakingSlowly();
          put(key, entry, { refreshing: false });
          after(`retry:${key}`, 2_000, () => {
            if (entry.listeners.size > 0 && !entry.flight) void start(key, entry);
          });
          return entry.snap.data;
        }
        stopWaiting();
        entry.tries += 1;
        reportProblem(`data:${key}`, error);
        const words = kindWords(error, entry.options.what ?? "this");
        // Data already on screen stays on screen; it's freshened again later.
        put(key, entry, hasData ? { refreshing: false, problem: words } : { status: "problem", problem: words, refreshing: false });
        if (!/Unauthorized/i.test(String((error as Error)?.message ?? error))) {
          const wait = RETRY_DELAYS[Math.min(entry.tries - 1, RETRY_DELAYS.length - 1)];
          after(`retry:${key}`, wait, () => {
            // Only while someone is still looking at it.
            if (entry.listeners.size > 0 && !entry.flight) void start(key, entry);
          });
        }
        return entry.snap.data;
      },
    );
  entry.flight = flight;
  return flight;
}

/**
 * For code not rebuilt yet (it expects a failure to throw): the shared answer, or a thrown error with
 * kind words. Rebuilt screens use useData instead. Removed in R9.
 */
export async function ask<T>(key: string, loader: () => Promise<T>, fresh = 15_000): Promise<T> {
  const value = await load(key, loader, { fresh });
  const snap = peek<T>(key);
  if (snap.status === "problem" || (value === undefined && snap.problem)) throw new Error(snap.problem ?? "Couldn't load this just now.");
  return value as T;
}

/** Try again now (the Try again button). */
export function retry(key: string): Promise<unknown> {
  const entry = entries.get(key);
  if (!entry || entry.flight) return entry?.flight ?? Promise.resolve(undefined);
  return start(key, entry);
}

/**
 * After a change: every answer whose key starts with `prefix` is stale. Those on screen are asked
 * again now; the others the next time they're shown.
 */
export function refreshData(prefix = ""): Promise<unknown> {
  const work: Promise<unknown>[] = [];
  for (const [key, entry] of entries) {
    if (!key.startsWith(prefix)) continue;
    entry.snap = { ...entry.snap, at: 0 };
    if (entry.listeners.size > 0 && entry.loader && !entry.flight) work.push(start(key, entry));
  }
  return Promise.all(work);
}

/** Change an answer here and now (for example, straight after the person sends something). */
export function setData<T>(key: string, change: (old: T | undefined) => T) {
  const entry = entryFor(key);
  put(key, entry, { data: change(entry.snap.data as T | undefined), status: "ready", problem: null });
}

/** Forget every answer (signing out, or a different person signing in). */
export function resetData() {
  era += 1;
  for (const entry of entries.values()) {
    entry.era = era;
    entry.flight = undefined;
    entry.tries = 0;
    entry.snap = EMPTY;
    for (const listener of [...entry.listeners]) listener();
  }
  for (const [key, entry] of entries) if (entry.listeners.size === 0) entries.delete(key);
}

/** Tests only: shorter retry waits. */
export function setRetryDelaysForTests(delays: number[], limit = LIMIT) {
  RETRY_DELAYS = delays;
  LIMIT = limit;
}
