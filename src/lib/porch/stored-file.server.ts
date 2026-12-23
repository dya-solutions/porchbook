// "Ready for real members" (item 2): photos and uploads live in file storage, not in the database.
//
// The database keeps only a short reference, "blob:<path>", where it used to keep the whole file
// (base64). The same reference works for both stores, so no database row changes when files move:
//   - Vercel Blob: the PRIVATE store "porchbook-files" (Frankfurt), reached with BLOB_STORE_ID and
//     Vercel's own sign-in token (OIDC).
//   - 24 Dec 2026: Cloudflare R2 (r2.server.ts), a private bucket with no transfer limit. It's used
//     when PORCH_FILES=r2 and the four R2 settings are there. That one setting is the switch: remove
//     it (or set PORCH_FILES=blob) and Porchbook is back on Blob at the next update.
// While both stores are connected, a file missing from the one in use is read from the other, so
// switching either way never loses a file uploaded in between. Nothing is ever deleted from Blob
// while R2 is in use (JT, 24 Dec 2026: Blob stays as the way back until R2 has worked for a week).
// Nobody can open a file straight from either store: every file is served through Porchbook's own
// address, which first checks (database lock included) that the person may see it.
//
// On JT's computer there is no store, so files stay in the database as before ("db"), and the
// two-church test uses a folder that behaves like Blob ("fake": PORCH_FAKE_BLOB_DIR).
import { randomUUID } from "node:crypto";
import { r2Delete, r2Get, r2Head, r2List, r2Put, r2Ready, r2SignedGet } from "@/lib/porch/r2.server";

export const BLOB_PREFIX = "blob:";
type Mode = "r2" | "blob" | "fake" | "db";

const blobConnected = () => Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);
const wantsR2 = () => (process.env.PORCH_FILES ?? "").trim().toLowerCase() === "r2";

let warned = false;
export function storeMode(): Mode {
  if (wantsR2()) {
    if (r2Ready()) return "r2";
    if (!warned) {
      warned = true;
      console.error("[files] PORCH_FILES=r2 but an R2 setting is missing (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET): staying on Blob.");
    }
  }
  if (blobConnected()) return "blob";
  if (process.env.PORCH_FAKE_BLOB_DIR) return "fake";
  return "db";
}

/** The store to try when a file isn't in the one in use (the other one, when it's connected). */
function otherStore(mode: Mode): "r2" | "blob" | null {
  if (mode === "r2") return blobConnected() ? "blob" : null;
  if (mode === "blob") return r2Ready() ? "r2" : null;
  return null;
}

/** For Platform: which stores are connected, and which one is in use. */
export function storeInfo() {
  return { mode: storeMode(), blob: blobConnected(), r2: r2Ready(), wantsR2: wantsR2() };
}

export const isStoredInBlob = (value: string | null | undefined) => typeof value === "string" && value.startsWith(BLOB_PREFIX);

function fakePath(pathname: string) {
  const safe = pathname.replace(/[^A-Za-z0-9._/-]/g, "_").replace(/\.\.+/g, "_");
  return `${process.env.PORCH_FAKE_BLOB_DIR}/${safe}`;
}

// ---- Blob, one file at a time (also used by the copy to R2, file-move.ts) ----

export async function blobRead(pathname: string, range?: string): Promise<{ bytes: Uint8Array; mime: string; total: number | null } | null> {
  const { get } = await import("@vercel/blob");
  const found = await get(pathname, { access: "private", ...(range ? { headers: { range } } : {}) }).catch(() => null);
  if (!found || found.statusCode !== 200 || !found.stream) return null;
  const bytes = new Uint8Array(await new Response(found.stream).arrayBuffer());
  const match = /\/(\d+)\s*$/.exec(found.headers?.get("content-range") ?? "");
  return { bytes, mime: found.blob.contentType || "", total: match ? Number(match[1]) : null };
}

/** Every file in Blob (path and size). */
export async function blobList(): Promise<{ pathname: string; size: number }[]> {
  const { list } = await import("@vercel/blob");
  const out: { pathname: string; size: number }[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 100; page += 1) {
    const found = await list({ cursor, limit: 1000 });
    for (const blob of found.blobs) out.push({ pathname: blob.pathname, size: blob.size });
    if (!found.hasMore || !found.cursor) break;
    cursor = found.cursor;
  }
  return out;
}

async function readFrom(store: "r2" | "blob", pathname: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  if (store === "r2") {
    const response = await r2Get(pathname);
    if (!response) return null;
    return { bytes: new Uint8Array(await response.arrayBuffer()), mime: response.headers.get("content-type") ?? "" };
  }
  const found = await blobRead(pathname);
  return found ? { bytes: found.bytes, mime: found.mime } : null;
}

/**
 * Keep a file. Returns what to save in the database: "blob:<path>" (Blob or R2), or the base64
 * itself when there is no store (JT's computer).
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
  if (mode === "r2") {
    await r2Put(pathname, bytes, mime);
    return `${BLOB_PREFIX}${pathname}`;
  }
  const { put } = await import("@vercel/blob");
  const saved = await put(pathname, Buffer.from(bytes), { access: "private", contentType: mime, addRandomSuffix: false });
  return `${BLOB_PREFIX}${saved.pathname}`;
}

/** Read a kept file back (from R2 or Blob, the test folder, or the database's base64). */
export async function readStored(value: string | null | undefined, fallbackMime = "application/octet-stream"): Promise<{ bytes: Uint8Array; mime: string } | null> {
  if (!value) return null;
  if (!isStoredInBlob(value)) {
    const match = /^data:([^;,]+);base64,(.*)$/s.exec(value);
    if (match) return { bytes: new Uint8Array(Buffer.from(match[2], "base64")), mime: match[1] };
    return { bytes: new Uint8Array(Buffer.from(value, "base64")), mime: fallbackMime };
  }
  const pathname = value.slice(BLOB_PREFIX.length);
  const mode = storeMode();
  if (mode === "fake") {
    const { readFile } = await import("node:fs/promises");
    try {
      const bytes = await readFile(fakePath(pathname));
      const mime = await readFile(`${fakePath(pathname)}.type`, "utf8").catch(() => fallbackMime);
      return { bytes: new Uint8Array(bytes), mime };
    } catch {
      return null;
    }
  }
  if (mode !== "r2" && mode !== "blob") return null;
  const found = await readFrom(mode, pathname);
  const other = found ? null : otherStore(mode);
  const file = found ?? (other ? await readFrom(other, pathname) : null);
  return file ? { bytes: file.bytes, mime: file.mime || fallbackMime } : null;
}

/** Remove a kept file (nothing to do for a file still in the database). Blob keeps its copy while R2 is in use. */
export async function deleteStored(value: string | null | undefined): Promise<void> {
  if (!isStoredInBlob(value)) return;
  const pathname = (value as string).slice(BLOB_PREFIX.length);
  const mode = storeMode();
  if (mode === "fake") {
    const { unlink } = await import("node:fs/promises");
    await unlink(fakePath(pathname)).catch(() => undefined);
    await unlink(`${fakePath(pathname)}.type`).catch(() => undefined);
    return;
  }
  if (mode === "r2") {
    await r2Delete(pathname);
    return;
  }
  if (mode !== "blob") return;
  const { del } = await import("@vercel/blob");
  await del(pathname).catch(() => undefined);
  // Back on Blob after trying R2: a copy kept in R2 goes too.
  if (r2Ready()) await r2Delete(pathname).catch((error) => console.error("[files] the R2 copy wasn't removed:", error instanceof Error ? error.message : String(error)));
}

/** A response for a kept file, served only after the caller has checked who may see it. */
export async function storedResponse(value: string | null | undefined, fallbackMime: string, cache = "private, max-age=31536000, immutable"): Promise<Response> {
  const file = await readStored(value, fallbackMime).catch((error) => {
    console.error("[files] a file couldn't be read:", error instanceof Error ? error.message : String(error));
    return null;
  });
  if (!file) return new Response("Missing.", { status: 404 });
  return new Response(new Uint8Array(file.bytes), { headers: { "content-type": file.mime || fallbackMime, "cache-control": cache } });
}

/** A short-lived signed address to play a big kept file (music), after the caller has checked who may see it. */
export async function signedDownload(value: string): Promise<string | null> {
  const mode = storeMode();
  if (!isStoredInBlob(value) || (mode !== "blob" && mode !== "r2")) return null;
  const pathname = value.slice(BLOB_PREFIX.length);
  const hours2 = 2 * 60 * 60;
  if (mode === "r2") {
    if (await r2Head(pathname)) return r2SignedGet(pathname, hours2);
    if (!blobConnected()) return null;
  } else if (r2Ready() && !(await blobSize(pathname))) {
    return (await r2Head(pathname)) ? r2SignedGet(pathname, hours2) : null;
  }
  const { issueSignedToken, presignUrl } = await import("@vercel/blob");
  const validUntil = Date.now() + hours2 * 1000;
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

async function blobSize(pathname: string): Promise<number | null> {
  const { head } = await import("@vercel/blob");
  return head(pathname).then((found) => found.size).catch(() => null);
}

/**
 * 12 Dec 2026: how big a kept file is, in bytes (null when it can't be found). A stored file is
 * asked about once (one "head" call); callers keep the answer so the free plan's calls aren't spent.
 */
export async function storedSize(value: string | null | undefined): Promise<number | null> {
  if (!value) return null;
  if (!isStoredInBlob(value)) {
    const match = /^data:[^;,]+;base64,(.*)$/s.exec(value);
    return Math.floor(((match ? match[1] : value).length * 3) / 4);
  }
  const pathname = value.slice(BLOB_PREFIX.length);
  const mode = storeMode();
  if (mode === "fake") {
    const { stat } = await import("node:fs/promises");
    return stat(fakePath(pathname)).then((s) => s.size).catch(() => null);
  }
  const sizeIn = (store: "r2" | "blob") => (store === "r2" ? r2Head(pathname).then((found) => found?.size ?? null) : blobSize(pathname));
  if (mode !== "r2" && mode !== "blob") return null;
  const size = await sizeIn(mode).catch(() => null);
  const other = size == null ? otherStore(mode) : null;
  return other ? sizeIn(other).catch(() => null) : size;
}

/**
 * 12 Dec 2026: one piece of a kept file (Vercel limits what Porchbook can send back to 4.5 MB, so
 * a big book is fetched in pieces). Returns the piece, the whole file's size and its type.
 */
export async function readStoredPiece(value: string | null | undefined, start: number, end: number, fallbackMime = "application/octet-stream"): Promise<{ bytes: Uint8Array; total: number; mime: string } | null> {
  if (!value) return null;
  const mode = storeMode();
  if (isStoredInBlob(value) && (mode === "blob" || mode === "r2")) {
    const pathname = value.slice(BLOB_PREFIX.length);
    const range = `bytes=${start}-${end}`;
    const pieceFrom = async (store: "r2" | "blob") => {
      if (store === "r2") {
        const response = await r2Get(pathname, range);
        if (!response) return null;
        const match = /\/(\d+)\s*$/.exec(response.headers.get("content-range") ?? "");
        return { bytes: new Uint8Array(await response.arrayBuffer()), mime: response.headers.get("content-type") ?? "", total: match ? Number(match[1]) : null };
      }
      return blobRead(pathname, range);
    };
    const found = (await pieceFrom(mode)) ?? (otherStore(mode) ? await pieceFrom(otherStore(mode) as "r2" | "blob") : null);
    if (!found) return null;
    const total = found.total ?? found.bytes.length;
    // A store that ignored the range sent the whole file: cut the piece out here.
    const piece = found.total == null && found.bytes.length > end - start + 1 ? found.bytes.slice(start, end + 1) : found.bytes;
    return { bytes: piece, total, mime: found.mime || fallbackMime };
  }
  const file = await readStored(value, fallbackMime);
  if (!file) return null;
  return { bytes: file.bytes.slice(start, end + 1), total: file.bytes.length, mime: file.mime };
}

/**
 * 12 Dec 2026 (Platform): everything kept in storage, in bytes, across all churches: the list of the
 * store in use (R2 or Blob), the test folder's files, or null with no store.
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
  if (mode !== "blob" && mode !== "r2") return null;
  const all = mode === "r2" ? await r2List() : await blobList();
  return { bytes: all.reduce((sum, item) => sum + item.size, 0), files: all.length };
}
