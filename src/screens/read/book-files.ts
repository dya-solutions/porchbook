// R4 (17 Dec 2026): putting files into church books (Manage books, and Replace file on a book).

import { reportProblem } from "@/lib/data/problems";
import { uploadDirect } from "@/lib/porch/direct-upload";

/** A cover photo made small on the phone (at most 480 × 640, JPEG), so it uploads quickly. */
export async function coverPicture(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Use a photo (JPEG or PNG).");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 480 / img.naturalWidth, 640 / img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const BOOK_FILES = ".pdf,.txt,.docx,.epub,application/pdf,text/plain";
const BOOK_MAX = 25 * 1024 * 1024;

/** Null when it worked; else what to say, and whether a PDF was refused for its size (then the compress button shows). */
export async function uploadBookFile(key: string, file: File): Promise<{ error: string; tooBig: boolean } | null> {
  const kind = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!["pdf", "txt", "text", "docx", "epub"].includes(kind)) return { error: "Use a PDF, Word, EPUB, or text file.", tooBig: false };
  if (file.size > BOOK_MAX) return { error: "That file is too large: 25 MB at most.", tooBig: kind === "pdf" };
  // Straight to storage, so big files work too.
  const result = await uploadDirect("/api/read-pdf", file, { key });
  if (!result.ok) return { error: result.error ?? "Couldn't put that file in the book.", tooBig: kind === "pdf" && result.tooBig === true };
  // The PDF's first page becomes the cover (unless an admin chose their own).
  if (kind === "pdf") {
    try {
      const { autoCover } = await import("@/lib/porch/pdf-cover");
      await autoCover(key, file);
    } catch (error) {
      // The book is in; its cover is made later by an admin's phone (Read fills in missing covers).
      reportProblem("read:auto-cover", error);
    }
  }
  return null;
}

/** A PDF replaced: readers open the new one (its bytes are kept by version while Porchbook is open). */
const versions = new Map<string, number>();
export const pdfVersion = (key: string) => versions.get(key) ?? 0;
export const bumpPdf = (key: string) => versions.set(key, pdfVersion(key) + 1);
