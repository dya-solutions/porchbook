// R1 (16 Dec 2026): the React side of the shared data layer (store.ts). A screen says what it needs:
//
//   const inbox = useData(`inbox:${me}`, () => inboxUnread({ data: seed }), { live: 10_000, what: "your messages" });
//   inbox.data / inbox.status ("loading" | "ready" | "problem") / inbox.problem / inbox.retry()
//
// and gets the shared answer, kept fresh by the shared clock (live.ts), with retries and kind words.

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { every } from "./live.ts";
import { load, peek, retry, subscribe, type LoadOptions, type Snapshot } from "./store.ts";

export type DataOptions = LoadOptions & {
  /** Keep it live: ask again this often (ms) while it's on screen. */
  live?: number;
  /** How often in the background (ms); 0 = paused in the background. Default: six times slower. */
  liveHidden?: number;
};

export type DataState<T> = Snapshot<T> & { retry: () => void };

const NOTHING = () => () => undefined;
const EMPTY_SNAP = peek<never>("");

/** `key` null = nothing to load yet (for example, nobody signed in). */
export function useData<T>(key: string | null, loader: () => Promise<T>, options: DataOptions = {}): DataState<T> {
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const snap = useSyncExternalStore(
    key ? (listener) => subscribe(key, listener) : NOTHING,
    () => (key ? peek<T>(key) : (EMPTY_SNAP as Snapshot<T>)),
    () => (key ? peek<T>(key) : (EMPTY_SNAP as Snapshot<T>)),
  );

  useEffect(() => {
    if (!key) return;
    const ask = (force = false) => void load(key, () => loaderRef.current(), { ...optionsRef.current, force });
    ask();
    const { live, liveHidden } = optionsRef.current;
    if (!live) return;
    return every(`data:${key}`, live, () => ask(true), { hidden: liveHidden });
  }, [key]);

  const again = useCallback(() => {
    if (key) void retry(key);
  }, [key]);

  return { ...snap, retry: again };
}
