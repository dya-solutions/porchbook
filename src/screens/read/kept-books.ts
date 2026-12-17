// R4 (17 Dec 2026): church books downloaded to read with no data (⬇ on a book).
// Each person's downloads are kept in the phone's file store under their own name, so they're never
// opened for anyone else; the account guard clears them when someone else signs in on the phone.
// Whether a book is on the phone is read from the store itself, so the two can never disagree.

import { useEffect, useState } from "react";
import { reportProblem } from "@/lib/data/problems";
import type { Seed } from "@/frame/frame-data";
import { loadReadDoc } from "@/lib/porch/read";
import { fetchBookPdf } from "@/lib/porch/book-pieces";

const CHANGED = "porch-books-kept";
const storeName = (me: string) => `porch-books-${me}`;
const docUrl = (key: string) => `/kept/book/${encodeURIComponent(key)}`;
const pdfUrl = (key: string) => `/kept/book-pdf/${encodeURIComponent(key)}`;
const canKeep = () => typeof caches !== "undefined";

/** Older versions kept downloads in one shared store: bring this person's into their own, once. */
async function bringOld(me: string) {
  if (!canKeep() || !(await caches.has("porch-books-v1"))) return;
  const old = await caches.open("porch-books-v1");
  const mine = await caches.open(storeName(me));
  for (const request of await old.keys()) {
    const path = new URL(request.url).pathname;
    const answer = await old.match(request);
    if (!answer) continue;
    const bytes = (await answer.clone().arrayBuffer()).byteLength;
    const to = path.replace(/^\/offline\/doc\//, "/kept/book/").replace(/^\/offline\/pdf\//, "/kept/book-pdf/");
    await mine.put(to, new Response(await answer.blob(), { headers: { "content-type": answer.headers.get("content-type") ?? "", "x-bytes": String(bytes) } }));
  }
  await caches.delete("porch-books-v1");
  try {
    localStorage.removeItem("porch-books-offline");
  } catch {
    /* the old list is harmless */
  }
}

/** ⬇ Download: the book's words (and its PDF, if it has one). Returns how many bytes it takes. */
export async function downloadBook(me: string, seed: Seed, key: string, hasPdf: boolean): Promise<number> {
  if (!canKeep()) throw new Error("This browser can't keep books for reading with no data.");
  const store = await caches.open(storeName(me));
  const doc = await loadReadDoc({ data: { ...seed, key } });
  if (!doc.ok) throw new Error(doc.error);
  const text = JSON.stringify(doc);
  let bytes = text.length;
  let pdf: ArrayBuffer | null = null;
  if (hasPdf) {
    pdf = await fetchBookPdf(key);
    bytes += pdf.byteLength;
  }
  await store.put(docUrl(key), new Response(text, { headers: { "content-type": "application/json", "x-bytes": String(bytes) } }));
  if (pdf) await store.put(pdfUrl(key), new Response(pdf, { headers: { "content-type": "application/pdf" } }));
  window.dispatchEvent(new Event(CHANGED));
  return bytes;
}

export async function removeBook(me: string, key: string) {
  if (!canKeep()) return;
  const store = await caches.open(storeName(me));
  await store.delete(docUrl(key));
  await store.delete(pdfUrl(key));
  window.dispatchEvent(new Event(CHANGED));
}

/** The downloaded copy of a book's words, for opening with no data. */
export async function keptDoc(me: string, key: string): Promise<Awaited<ReturnType<typeof loadReadDoc>> | null> {
  if (!canKeep()) return null;
  await bringOld(me);
  const hit = await (await caches.open(storeName(me))).match(docUrl(key));
  return hit ? ((await hit.json()) as Awaited<ReturnType<typeof loadReadDoc>>) : null;
}
export async function keptPdf(me: string, key: string): Promise<ArrayBuffer | null> {
  if (!canKeep()) return null;
  await bringOld(me);
  const hit = await (await caches.open(storeName(me))).match(pdfUrl(key));
  return hit ? hit.arrayBuffer() : null;
}

export function sizeLabel(bytes: number) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Whether this book is on the phone, and its size (undefined while checking). */
export function useKeptBook(me: string, key: string): { bytes: number } | null | undefined {
  const [kept, setKept] = useState<{ bytes: number } | null | undefined>(undefined);
  useEffect(() => {
    if (!me || !key || !canKeep()) {
      setKept(null);
      return;
    }
    let live = true;
    const check = () =>
      void bringOld(me)
        .then(async () => (await caches.open(storeName(me))).match(docUrl(key)))
        .then((hit) => {
          if (live) setKept(hit ? { bytes: Number(hit.headers.get("x-bytes")) || 0 } : null);
        })
        .catch((error) => {
          reportProblem("read:kept-book", error);
          if (live) setKept(null);
        });
    check();
    window.addEventListener(CHANGED, check);
    return () => {
      live = false;
      window.removeEventListener(CHANGED, check);
    };
  }, [me, key]);
  return kept;
}
