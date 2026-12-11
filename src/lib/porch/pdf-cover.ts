// 12 Dec 2026 (JT): automatic covers. After a PDF book is uploaded, the phone draws the PDF's first
// page as a small JPEG and saves it as the book's cover (setReadCover with auto: true). An admin's
// own cover is never replaced; they can still change the automatic one in Manage books.
import { setReadCover } from "@/lib/porch/read";

/** The first page of a PDF as a JPEG "data:" address, about 480 pixels wide (null if it can't be drawn). */
export async function coverFromPdf(file: Blob): Promise<string | null> {
  try {
    const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
    const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    GlobalWorkerOptions.workerSrc = worker;
    const doc = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    try {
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
    } finally {
      void doc.destroy();
    }
  } catch {
    return null;
  }
}

/** Make and save the automatic cover for a book (quietly: a book without one keeps its plain cover). */
export async function autoCover(key: string, file: Blob): Promise<boolean> {
  const picture = await coverFromPdf(file);
  if (!picture) return false;
  const result = await setReadCover({ data: { key, picture, auto: true } }).catch(() => null);
  return Boolean(result?.ok && !("kept" in result && result.kept));
}
