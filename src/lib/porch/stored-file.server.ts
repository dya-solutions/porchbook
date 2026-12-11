// "Ready for real members" (item 2): photos and uploads live in Vercel Blob, not in the database.
//
// The database keeps only a short reference, "blob:<path>", where it used to keep the whole file
// (base64). Files go to the PRIVATE Blob store ("porchbook-files", Frankfurt), connected the newer
// way: BLOB_STORE_ID plus Vercel's own sign-in token (OIDC) on the server, no secret key to keep.
// Nobody can open a file straight from Blob: every file is served through Porchbook's own address,
// which first checks (database lock included) that the person may see it.
//
// On JT's computer there is no Blob store, so files stay in the database as before ("db"), and the
// two-church test uses a folder that behaves like Blob ("fake": PORCH_FAKE_BLOB_DIR).
import { randomUUID } from "node:crypto";

export const BLOB_PREFIX = "blob:";
type Mode = "blob" | "fake" | "db";

export function storeMode(): Mode {
  if (process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  if (process.env.PORCH_FAKE_BLOB_DIR) return "fake";
  return "db";
}
export const isStoredInBlob = (value: string | null | undefined) => typeof value === "string" && value.startsWith(BLOB_PREFIX);

function fakePath(pathname: string) {
  const safe = pathname.replace(/[^A-Za-z0-9._/-]/g, "_").replace(/\.\.+/g, "_");
  return `${process.env.PORCH_FAKE_BLOB_DIR}/${safe}`;
}

/**
 * Keep a file. Returns what to save in the database: "blob:<path>" (Blob), or the base64 itself
 * when there is no Blob store (JT's computer).
 */
export async function storeFile(folder: string, bytes: Uint8Array, mime: string): Promise<string> {
  const mode = storeMode();
  if (mode === "db") return Buffer.from(bytes).toString("base64");
  const ext = mime.split("/")[1]?.replace(/[^a-z0-9]/gi, "").slice(0, 8) || "bin";
  const pathname = `${folder.replace(/[^a-z0-9-/]/gi, "")}/${randomUUID()}.${ext}`;
  if (mode === "fake") {
    const { mkdir, writeFile } = await import("node:fs/promises");
    const file = fakePath(pathname);
    await mkdir(file.slice(0, file.lastIndexOf("/")), { recursive: true });
    await writeFile(file, bytes);
    await writeFile(`${file}.type`, mime);
    return `${BLOB_PREFIX}${pathname}`;
  }
  const { put } = await import("@vercel/blob");
  const saved = await put(pathname, Buffer.from(bytes), { access: "private", contentType: mime, addRandomSuffix: false });
  return `${BLOB_PREFIX}${saved.pathname}`;
}

/** Read a kept file back (from Blob, the test folder, or the database's base64). */
export async function readStored(value: string | null | undefined, fallbackMime = "application/octet-stream"): Promise<{ bytes: Uint8Array; mime: string } | null> {
  if (!value) return null;
  if (!isStoredInBlob(value)) {
    const match = /^data:([^;,]+);base64,(.*)$/s.exec(value);
    if (match) return { bytes: new Uint8Array(Buffer.from(match[2], "base64")), mime: match[1] };
    return { bytes: new Uint8Array(Buffer.from(value, "base64")), mime: fallbackMime };
  }
  const pathname = value.slice(BLOB_PREFIX.length);
  if (storeMode() === "fake") {
    const { readFile } = await import("node:fs/promises");
    try {
      const bytes = await readFile(fakePath(pathname));
      const mime = await readFile(`${fakePath(pathname)}.type`, "utf8").catch(() => fallbackMime);
      return { bytes: new Uint8Array(bytes), mime };
    } catch {
      return null;
    }
  }
  const { get } = await import("@vercel/blob");
  const found = await get(pathname, { access: "private" }).catch(() => null);
  if (!found || found.statusCode !== 200) return null;
  const bytes = new Uint8Array(await new Response(found.stream).arrayBuffer());
  return { bytes, mime: found.blob.contentType || fallbackMime };
}

/** Remove a kept file from Blob (nothing to do for a file still in the database). */
export async function deleteStored(value: string | null | undefined): Promise<void> {
  if (!isStoredInBlob(value)) return;
  const pathname = (value as string).slice(BLOB_PREFIX.length);
  if (storeMode() === "fake") {
    const { unlink } = await import("node:fs/promises");
    await unlink(fakePath(pathname)).catch(() => undefined);
    await unlink(`${fakePath(pathname)}.type`).catch(() => undefined);
    return;
  }
  if (storeMode() !== "blob") return;
  const { del } = await import("@vercel/blob");
  await del(pathname).catch(() => undefined);
}

/** A response for a kept file, served only after the caller has checked who may see it. */
export async function storedResponse(value: string | null | undefined, fallbackMime: string, cache = "private, max-age=31536000, immutable"): Promise<Response> {
  const file = await readStored(value, fallbackMime).catch(() => null);
  if (!file) return new Response("Missing.", { status: 404 });
  return new Response(new Uint8Array(file.bytes), { headers: { "content-type": file.mime || fallbackMime, "cache-control": cache } });
}

/**
 * For big files (the "previously" video): a short-lived signed address the phone uploads to
 * straight, so the video never has to pass through Porchbook's server (Vercel limits a request
 * to 4.5 MB). Blob only.
 */
export async function signedUpload(folder: string, mime: string, maxBytes: number): Promise<{ url: string; stored: string } | null> {
  if (storeMode() !== "blob") return null;
  const { issueSignedToken, presignUrl } = await import("@vercel/blob");
  const ext = mime.split("/")[1]?.replace(/[^a-z0-9]/gi, "").slice(0, 8) || "bin";
  const pathname = `${folder}/${randomUUID()}.${ext}`;
  const validUntil = Date.now() + 30 * 60 * 1000;
  const token = await issueSignedToken({ pathname, operations: ["put"], validUntil, allowedContentTypes: [mime], maximumSizeInBytes: maxBytes });
  const { presignedUrl } = await presignUrl(token, { operation: "put", pathname, access: "private", validUntil, allowedContentTypes: [mime], maximumSizeInBytes: maxBytes });
  return { url: presignedUrl, stored: `${BLOB_PREFIX}${pathname}` };
}

/** A short-lived signed address to play a big kept file (video), after the caller has checked who may see it. */
export async function signedDownload(value: string): Promise<string | null> {
  if (!isStoredInBlob(value) || storeMode() !== "blob") return null;
  const { issueSignedToken, presignUrl } = await import("@vercel/blob");
  const pathname = value.slice(BLOB_PREFIX.length);
  const validUntil = Date.now() + 2 * 60 * 60 * 1000;
  const token = await issueSignedToken({ pathname, operations: ["get"], validUntil });
  const { presignedUrl } = await presignUrl(token, { operation: "get", pathname, access: "private", validUntil });
  return presignedUrl;
}

/** A picture that arrives as "data:image/…;base64,…": keep it, and return what the database should hold. */
export async function storeDataUrl(folder: string, dataUrl: string): Promise<string> {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl);
  if (!match || storeMode() === "db") return dataUrl;
  return storeFile(folder, new Uint8Array(Buffer.from(match[2], "base64")), match[1]);
}

/**
 * 12 Dec 2026: how big a kept file is, in bytes (null when it can't be found). A file in Blob is
 * asked about once (one "head" call); callers keep the answer so the free plan's calls aren't spent.
 */
export async function storedSize(value: string | null | undefined): Promise<number | null> {
  if (!value) return null;
  if (!isStoredInBlob(value)) {
    const match = /^data:[^;,]+;base64,(.*)$/s.exec(value);
    return Math.floor(((match ? match[1] : value).length * 3) / 4);
  }
  const pathname = value.slice(BLOB_PREFIX.length);
  if (storeMode() === "fake") {
    const { stat } = await import("node:fs/promises");
    return stat(fakePath(pathname)).then((s) => s.size).catch(() => null);
  }
  if (storeMode() !== "blob") return null;
  const { head } = await import("@vercel/blob");
  return head(pathname).then((found) => found.size).catch(() => null);
}

/**
 * 12 Dec 2026: one piece of a kept file (Vercel limits what Porchbook can send back to 4.5 MB, so
 * a big book is fetched in pieces). Returns the piece, the whole file's size and its type.
 */
export async function readStoredPiece(value: string | null | undefined, start: number, end: number, fallbackMime = "application/octet-stream"): Promise<{ bytes: Uint8Array; total: number; mime: string } | null> {
  if (!value) return null;
  if (isStoredInBlob(value) && storeMode() === "blob") {
    const { get } = await import("@vercel/blob");
    const found = await get(value.slice(BLOB_PREFIX.length), { access: "private", headers: { range: `bytes=${start}-${end}` } }).catch(() => null);
    if (!found || found.statusCode !== 200 || !found.stream) return null;
    const bytes = new Uint8Array(await new Response(found.stream).arrayBuffer());
    const range = /\/(\d+)\s*$/.exec(found.headers.get("content-range") ?? "");
    const total = range ? Number(range[1]) : bytes.length;
    // A store that ignored the range sent the whole file: cut the piece out here.
    const piece = !range && bytes.length > end - start + 1 ? bytes.slice(start, end + 1) : bytes;
    return { bytes: piece, total, mime: found.blob.contentType || fallbackMime };
  }
  const file = await readStored(value, fallbackMime);
  if (!file) return null;
  return { bytes: file.bytes.slice(start, end + 1), total: file.bytes.length, mime: file.mime };
}

/**
 * 12 Dec 2026 (Platform): everything kept in storage, in bytes, across all churches. Blob: its own
 * list (a few calls, 1,000 files each); the test folder: its files; no Blob: null.
 */
export async function storeTotal(): Promise<{ bytes: number; files: number } | null> {
  const mode = storeMode();
  if (mode === "fake") {
    const { readdir, stat } = await import("node:fs/promises");
    let bytes = 0;
    let files = 0;
    const walk = async (dir: string): Promise<void> => {
      for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
        const full = `${dir}/${entry.name}`;
        if (entry.isDirectory()) await walk(full);
        else if (!entry.name.endsWith(".type")) {
          bytes += (await stat(full).catch(() => null))?.size ?? 0;
          files += 1;
        }
      }
    };
    await walk(process.env.PORCH_FAKE_BLOB_DIR as string);
    return { bytes, files };
  }
  if (mode !== "blob") return null;
  const { list } = await import("@vercel/blob");
  let bytes = 0;
  let files = 0;
  let cursor: string | undefined;
  for (let page = 0; page < 50; page += 1) {
    const found = await list({ cursor, limit: 1000 });
    for (const blob of found.blobs) {
      bytes += blob.size;
      files += 1;
    }
    if (!found.hasMore || !found.cursor) break;
    cursor = found.cursor;
  }
  return { bytes, files };
}
