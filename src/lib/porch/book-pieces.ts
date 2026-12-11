// 12 Dec 2026: fetch a church book's PDF in 3 MB pieces. Vercel won't send back more than 4.5 MB in
// one answer, and books can now be up to 25 MB. A server that ignores the pieces sends it whole.
import { getBearerToken } from "@/lib/auth/client";

const PIECE = 3 * 1024 * 1024;

export async function fetchBookPdf(key: string): Promise<ArrayBuffer> {
  const token = getBearerToken();
  const ask = (start: number) =>
    fetch(`/api/read-pdf?key=${encodeURIComponent(key)}`, {
      credentials: "include",
      headers: { Range: `bytes=${start}-${start + PIECE - 1}`, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  const first = await ask(0);
  if (!first.ok) throw new Error(await first.text().catch(() => "This PDF could not be opened."));
  if (first.status !== 206) return first.arrayBuffer();
  const total = Number(/\/(\d+)$/.exec(first.headers.get("content-range") ?? "")?.[1] ?? 0);
  const whole = new Uint8Array(total);
  let at = 0;
  let response: Response = first;
  for (;;) {
    const piece = new Uint8Array(await response.arrayBuffer());
    if (!piece.length) break;
    whole.set(piece.subarray(0, Math.max(0, total - at)), at);
    at += piece.length;
    if (at >= total) break;
    response = await ask(at);
    if (response.status !== 206) throw new Error("This PDF could not be opened. Try again.");
  }
  if (at < total) throw new Error("This PDF could not be opened. Try again.");
  return whole.buffer;
}
