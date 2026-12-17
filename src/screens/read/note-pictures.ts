// R4 (17 Dec 2026): pictures inside notes, on the phone. Each opens through a short-lived link signed
// for the person (note-picture-links.ts); a copy is kept in that person's own file store on the phone,
// so their notes still show their pictures with no data. Never kept for anyone else.

import { reportProblem } from "@/lib/data/problems";
import { notePictureLinks } from "@/lib/porch/note-picture-links";

const storeName = (me: string) => `porch-notepics-${me}`;
const keyOf = (id: string) => `/kept/note-picture/${id}`;
const canKeep = () => typeof caches !== "undefined";

/** The picture codes in a note's kept text ("{{img:…}}" lines). */
export function pictureIds(body: string): string[] {
  return [...body.matchAll(/\{\{img:([A-Za-z0-9]{8,40})\}\}/g)].map((m) => m[1]);
}

/**
 * Something the page can show for each picture: a copy kept on the phone, else fetched through a signed
 * link (and kept). A picture that can't be shown is left out (the note shows a quiet gap).
 */
export async function pictureSources(me: string, ids: string[]): Promise<Record<string, string>> {
  const shown: Record<string, string> = {};
  if (!me || !ids.length) return shown;
  const store = canKeep() ? await caches.open(storeName(me)) : null;
  const missing: string[] = [];
  for (const id of ids) {
    const hit = await store?.match(keyOf(id));
    if (hit) shown[id] = URL.createObjectURL(await hit.blob());
    else missing.push(id);
  }
  if (!missing.length || (typeof navigator !== "undefined" && navigator.onLine === false)) return shown;
  try {
    const { links } = await notePictureLinks({ data: { ids: missing } });
    for (const [id, link] of Object.entries(links)) {
      const answer = await fetch(link, { credentials: "same-origin" });
      if (!answer.ok) continue;
      const blob = await answer.blob();
      await store?.put(keyOf(id), new Response(blob, { headers: { "content-type": blob.type || "image/jpeg" } }));
      shown[id] = URL.createObjectURL(blob);
    }
  } catch (error) {
    reportProblem("read:note-pictures", error);
  }
  return shown;
}
