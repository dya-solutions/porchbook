import { useEffect, useState } from "react";




function todayKey() {
  const d = new Date(Date.now() + 3 * 3600 * 1000); // Kampala day
  return `porch-chapters-${d.toISOString().slice(0, 10)}`;
}

/** Chapters read today (a chapter counts after you've stayed on it 30 seconds). */
export function useChaptersToday(book: number, chapter: number) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const read = () => {
      try {
        const list = JSON.parse(localStorage.getItem(todayKey()) || "[]") as string[];
        setCount(list.length);
        return list;
      } catch {
        return [];
      }
    };
    read();
    const timer = window.setTimeout(() => {
      const list = read();
      const id = `${book}:${chapter}`;
      if (list.includes(id)) return;
      try {
        localStorage.setItem(todayKey(), JSON.stringify([...list, id]));
      } catch {
        /* still counts on screen */
      }
      setCount(list.length + 1);
    }, 30000);
    return () => window.clearTimeout(timer);
  }, [book, chapter]);
  return count;
}

