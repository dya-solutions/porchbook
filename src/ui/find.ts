// R6 (18 Dec 2026): search as you type, through the shared data layer. The words settle for a quarter
// of a second after the last letter, then one shared question is asked (and kept, so typing the same
// words again answers at once). Fewer than two letters asks nothing.

import { useEffect, useState } from "react";
import { useData } from "@/lib/data/use-data";

export function useFind<T>(name: string, words: string, find: (query: string) => Promise<T>, what = "the search") {
  const [settled, setSettled] = useState(words.trim());
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(words.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [words]);
  const query = settled.length >= 2 ? settled : "";
  return { query, ...useData(query ? `find:${name}:${query.toLowerCase()}` : null, () => find(query), { fresh: 60_000, what }) };
}
