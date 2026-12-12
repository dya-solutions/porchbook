// 13 Dec 2026 (JT: "the app feels slow"): the app's frame (menu, counters, notices) is drawn again on
// every tab, and it asked the server the same dozen questions each time, some two or three times at
// once. These questions are now asked once and the answer is shared for a short while.

const kept = new Map<string, { at: number; answer: Promise<unknown> }>();

/** The same question within `ttl` ms gets the same answer (and a question already on its way is shared). */
export function shared<T>(key: string, ask: () => Promise<T>, ttl = 15_000): Promise<T> {
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.answer as Promise<T>;
  const answer = ask();
  kept.set(key, { at: Date.now(), answer });
  answer.catch(() => kept.delete(key));
  return answer;
}

/** Throw away kept answers (all of them, or those whose key starts with `start`) after a change. */
export function forgetShared(start = "") {
  for (const key of [...kept.keys()]) if (key.startsWith(start)) kept.delete(key);
}
