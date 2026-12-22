// 12 Dec 2026 (JT): automatic covers. After a PDF book is uploaded, the phone draws the PDF's first
// page as a small JPEG and saves it as the book's cover (setReadCover with auto: true). An admin's
// own cover is never replaced; they can still change the automatic one in Manage books.
import { setReadCover } from "@/lib/porch/read";
import { reportProblem } from "@/lib/data/problems";

/** The first page of a PDF as a JPEG "data:" address, about 480 pixels wide (null if it can't be drawn). */
export async function coverFromPdf(file: Blob): Promise<string | null> {
  try {
    const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
    const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    GlobalWorkerOptions.workerSrc = worker;
    const doc = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    try {
      return await drawFirstPage(doc);
    } finally {
      void doc.destroy();
    }
  } catch {
    return null;
  }
}

type Doc = Awaited<ReturnType<typeof import("pdfjs-dist").getDocument>["promise"]>;
async function drawFirstPage(doc: Doc): Promise<string | null> {
  {
    {
      const page = await doc.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, 480 / base.width) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: context, viewport, canvas } as never).promise;
      for (const quality of [0.82, 0.65, 0.5]) {
        const picture = canvas.toDataURL("image/jpeg", quality);
        if (picture.length < 650_000) return picture;
      }
      return null;
    }
  }
}

/**
 * 13 Dec 2026: the first page of a book already uploaded, fetching only the parts of the PDF that page
 * needs (in small pieces), not the whole book: kind to a phone's data.
 */
async function coverFromStoredBook(key: string): Promise<string | null> {
  const { getBearerToken } = await import("@/lib/auth/client");
  const token = getBearerToken();
  const ask = (start: number, end: number) =>
    fetch(`/api/read-pdf?key=${encodeURIComponent(key)}`, {
      credentials: "include",
      headers: {
        Range: `bytes=${start}-${end - 1}`,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  const first = await ask(0, 256 * 1024);
  if (!first.ok) return null;
  const firstBytes = new Uint8Array(await first.arrayBuffer());
  // A server that sends the whole file at once: draw from that.
  if (first.status !== 206) return coverFromPdf(new Blob([firstBytes]));
  const total = Number(/\/(\d+)$/.exec(first.headers.get("content-range") ?? "")?.[1] ?? 0);
  if (!total) return null;
  if (firstBytes.length >= total) return coverFromPdf(new Blob([firstBytes]));
  try {
    const { getDocument, GlobalWorkerOptions, PDFDataRangeTransport } = await import("pdfjs-dist");
    const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    GlobalWorkerOptions.workerSrc = worker;
    const range = new PDFDataRangeTransport(total, firstBytes);
    range.requestDataRange = (begin: number, end: number) => {
      void ask(begin, end)
        .then((r) => r.arrayBuffer())
        .then((bytes) => range.onDataRange(begin, new Uint8Array(bytes)))
        .catch(() => range.abort());
    };
    const doc = await getDocument({
      range,
      rangeChunkSize: 256 * 1024,
      disableAutoFetch: true,
      disableStream: true,
    }).promise;
    try {
      return await drawFirstPage(doc);
    } finally {
      void doc.destroy();
    }
  } catch {
    return null;
  }
}

/** For an admin: make covers for the books the server says have none yet (one at a time, quietly). */
export async function fillMissingCovers(keys: string[]): Promise<number> {
  let made = 0;
  for (const key of keys) {
    const picture = await coverFromStoredBook(key).catch((failure) => (reportProblem("read:cover", failure), null));
    if (!picture) continue;
    const result = await setReadCover({ data: { key, picture, auto: true } }).catch((failure) => (reportProblem("read:cover", failure), null));
    if (result?.ok && !("kept" in result && result.kept)) made += 1;
  }
  return made;
}

/** Make and save the automatic cover for a book (quietly: a book without one keeps its plain cover). */
export async function autoCover(key: string, file: Blob): Promise<boolean> {
  const picture = await coverFromPdf(file);
  if (!picture) return false;
  const result = await setReadCover({ data: { key, picture, auto: true } }).catch((failure) => (reportProblem("read:cover", failure), null));
  return Boolean(result?.ok && !("kept" in result && result.kept));
}
