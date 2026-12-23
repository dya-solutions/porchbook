// 12 Dec 2026: big uploads go straight from the phone to storage, never through Porchbook's server.
//
// Vercel refuses a request bigger than 4.5 MB, so a prayer song or a book PDF can't be sent to one of
// Porchbook's own addresses. Instead, in three steps:
//   1. "start": the app asks Porchbook (an admin check, and the file's name, type and size checked).
//      Porchbook names a place for the file inside the church's own folder.
//   2. "sign": the Blob library in the browser asks for a signed address for exactly that place.
//      Porchbook checks again (admin, the church's folder, the allowed type) and signs it, limited
//      to that one file, those types, the size limit and 30 minutes. The phone then sends the file
//      straight to Vercel Blob (private store).
//   3. "saved": Porchbook reads the file back from storage (server to storage, no size limit),
//      checks it is really what it claims to be and not too big, and only then uses it. A file that
//      fails is deleted.
//
// 24 Dec 2026: on Cloudflare R2 (PORCH_FILES=r2) step 2 isn't needed: "start" answers with a signed
// R2 address for that one file, with its type and exact size in the signature, for 30 minutes.
//
// Online (Blob connected) the signing is Vercel's own (issueSignedToken + presignUrl). On a test
// computer there is no Blob, so a stand-in at /api/local-blob plays its part: the browser runs the
// very same Blob library code, pointed at the stand-in, with a token Porchbook signs itself.
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { BLOB_PREFIX, readStored, deleteStored, storeFile, storeMode } from "@/lib/porch/stored-file.server";

export type UploadKind = {
  /** The church's folder, e.g. "prayer/p12". */
  folder: string;
  /** Allowed file endings and the type each is stored as. */
  types: Record<string, string>;
  maxBytes: number;
};

const LINK_MINUTES = 30;

/** Where a new upload goes: a fresh name inside the church's folder, keeping the file's ending. */
export function newUploadPath(kind: UploadKind, fileName: string): { pathname: string; mime: string } | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  const mime = kind.types[ext];
  if (!mime) return null;
  return { pathname: `${kind.folder}/${randomUUID()}.${ext}`, mime };
}

/** Is this a place Porchbook itself named for this church and this kind of file? */
export function checkUploadPath(kind: UploadKind, pathname: unknown): { pathname: string; ext: string; mime: string } | null {
  if (typeof pathname !== "string") return null;
  const match = /^([a-z0-9-]+\/p\d+)\/([0-9a-f-]{36})\.([a-z0-9]{1,5})$/.exec(pathname);
  if (!match || match[1] !== kind.folder) return null;
  const mime = kind.types[match[3]];
  return mime ? { pathname, ext: match[3], mime } : null;
}

/** On a test computer: the stand-in's own signing key (new each time the app starts). */
const LOCAL_KEY = randomBytes(32);
const b64url = (value: Buffer | string) => Buffer.from(value).toString("base64url");
const localSign = (text: string) => createHmac("sha256", LOCAL_KEY).update(text).digest("base64url");

/** The address the browser's Blob library should send to, when it isn't Vercel's own (test computer). */
export function localBlobApi(origin: string): string | null {
  if (storeMode() === "blob" || storeMode() === "r2") return null;
  return `${origin}/api/local-blob`;
}

/**
 * The signed details the browser's Blob library needs for one PUT (its "presignedUrlPayload"):
 * scoped to this one file, the allowed types and the size limit, for 30 minutes.
 */
export async function signUpload(kind: UploadKind, pathname: string): Promise<{ delegationToken: string; signature: string; params: Record<string, string> }> {
  const validUntil = Date.now() + LINK_MINUTES * 60 * 1000;
  const allowedContentTypes = [...new Set(Object.values(kind.types))];
  if (storeMode() === "blob") {
    const { issueSignedToken, presignUrl } = await import("@vercel/blob");
    const token = await issueSignedToken({ pathname, operations: ["put"], validUntil, allowedContentTypes, maximumSizeInBytes: kind.maxBytes });
    const { presignedUrl } = await presignUrl(token, { operation: "put", pathname, access: "private", validUntil, allowedContentTypes, maximumSizeInBytes: kind.maxBytes });
    // The library builds that same address itself from these parts.
    const url = new URL(presignedUrl);
    const params: Record<string, string> = {};
    for (const [key, value] of url.searchParams) {
      if (key.startsWith("vercel-blob-") && key !== "vercel-blob-delegation" && key !== "vercel-blob-signature") params[key] = value;
    }
    return { delegationToken: url.searchParams.get("vercel-blob-delegation") ?? "", signature: url.searchParams.get("vercel-blob-signature") ?? "", params };
  }
  const payload = b64url(JSON.stringify({ storeId: "local", pathname, operations: ["put"], validUntil, allowedContentTypes, maximumSizeInBytes: kind.maxBytes }));
  const delegationToken = `${payload}.${localSign(payload)}`;
  return { delegationToken, signature: localSign(`put:${pathname}:${delegationToken}`), params: {} };
}

/** The stand-in checks a PUT it receives (test computer only). Returns the limits, or why not. */
export function checkLocalPut(pathname: string, delegationToken: string, signature: string): { maxBytes: number; types: string[] } | string {
  const [payload, sig] = delegationToken.split(".");
  const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  if (!payload || !sig || !same(sig, localSign(payload)) || !same(signature, localSign(`put:${pathname}:${delegationToken}`))) return "That upload address isn't signed.";
  const scope = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { pathname: string; validUntil: number; allowedContentTypes: string[]; maximumSizeInBytes: number };
  if (scope.pathname !== pathname) return "That upload address is for another file.";
  if (Date.now() > scope.validUntil) return "That upload address has expired.";
  return { maxBytes: scope.maximumSizeInBytes, types: scope.allowedContentTypes };
}

/** Test computer without a test folder: the stand-in keeps uploads here until "saved". */
async function localDir() {
  const { tmpdir } = await import("node:os");
  return `${tmpdir().replace(/\\/g, "/")}/porch-local-uploads`;
}
const localFile = async (pathname: string) => `${await localDir()}/${pathname.replace(/\//g, "_")}`;

/** The stand-in keeps an uploaded file (in the test folder that behaves like Blob, or a temp folder). */
export async function keepLocalPut(pathname: string, bytes: Uint8Array, mime: string): Promise<void> {
  const { mkdir, writeFile } = await import("node:fs/promises");
  if (storeMode() === "fake") {
    const safe = pathname.replace(/[^A-Za-z0-9._/-]/g, "_");
    const file = `${process.env.PORCH_FAKE_BLOB_DIR}/${safe}`;
    await mkdir(file.slice(0, file.lastIndexOf("/")), { recursive: true });
    await writeFile(file, bytes);
    await writeFile(`${file}.type`, mime);
    return;
  }
  await mkdir(await localDir(), { recursive: true });
  await writeFile(await localFile(pathname), bytes);
}

/** Step 3: read the uploaded file back (server to storage). Null when nothing arrived. */
export async function readUpload(pathname: string): Promise<Uint8Array | null> {
  if (storeMode() !== "db") return (await readStored(`${BLOB_PREFIX}${pathname}`).catch(() => null))?.bytes ?? null;
  const { readFile } = await import("node:fs/promises");
  return readFile(await localFile(pathname)).then((b) => new Uint8Array(b)).catch(() => null);
}

/** Step 3, after the checks: what the database should hold for the file. */
export async function keepUpload(pathname: string, folder: string, bytes: Uint8Array, mime: string): Promise<string> {
  if (storeMode() !== "db") return `${BLOB_PREFIX}${pathname}`;
  await dropUpload(pathname);
  return storeFile(folder, bytes, mime);
}

/** A file that failed the checks (or was only needed to read its text) is removed. */
export async function dropUpload(pathname: string): Promise<void> {
  if (storeMode() !== "db") return deleteStored(`${BLOB_PREFIX}${pathname}`);
  const { unlink } = await import("node:fs/promises");
  await unlink(await localFile(pathname)).catch(() => undefined);
}

/** True when the request is the browser Blob library asking for a signed address. */
export function isSignRequest(body: Record<string, unknown> | null): body is { type: string; payload: { pathname: string; clientPayload: string | null } } {
  return body?.type === "blob.generate-presigned-url" && typeof (body.payload as { pathname?: unknown } | undefined)?.pathname === "string";
}

type Saved = { pathname: string; ext: string; mime: string; bytes: Uint8Array; name: string; body: Record<string, unknown>; kind: UploadKind };

/**
 * One POST handler for all three steps. `who` returns the signed-in person's id or a Response
 * (not signed in / not an admin); `kind` says where this church's files go; `start` may refuse
 * early (e.g. the book isn't there); `saved` gets the file read back from storage, after the size
 * check, and must check what's inside (it is deleted if `saved` doesn't answer ok).
 */
export async function directUploadPost(
  request: Request,
  opts: {
    who: (request: Request) => Promise<string | Response>;
    kind: (userId: string) => Promise<UploadKind | null>;
    wrongType: string;
    tooBig: string;
    start?: (userId: string, body: Record<string, unknown>) => Promise<string | null>;
    /** The file this upload takes the place of (it stops counting towards the church's allowance). */
    replacing?: (userId: string, body: Record<string, unknown>) => Promise<string | null>;
    /** Whether a file of this ending is kept (and so counts towards the allowance). Default: yes. */
    keeps?: (ext: string) => boolean;
    saved: (userId: string, file: Saved) => Promise<{ ok: true; [key: string]: unknown } | { ok: false; error: string; status?: number }>;
  },
): Promise<Response> {
  /** 12 Dec 2026: the church's storage allowance (church-storage.server.ts). Null when it fits. */
  const overAllowance = async (kind: UploadKind, pathname: string, size: number, userId: string, body: Record<string, unknown>) => {
    const porch = Number(/\/p(\d+)$/.exec(kind.folder)?.[1] ?? 0);
    const ext = pathname.split(".").pop() ?? "";
    if (!porch || (opts.keeps && !opts.keeps(ext))) return null;
    const { getSql } = await import("@/lib/db");
    const { roomFor } = await import("@/lib/porch/church-storage.server");
    const replacing = opts.replacing ? await opts.replacing(userId, body).catch(() => null) : null;
    return roomFor(await getSql(), porch, size, replacing);
  };
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "cache-control": "no-store" } });
  const body = ((await request.json().catch(() => null)) ?? null) as Record<string, unknown> | null;
  const who = await opts.who(request);
  if (who instanceof Response) return who;
  const kind = await opts.kind(who);
  if (!kind) return json({ ok: false, error: "Join a porch first." }, 403);

  // Step 2: the browser's Blob library asks for the signed address.
  if (isSignRequest(body)) {
    const place = checkUploadPath(kind, body.payload.pathname);
    if (!place) return json({ ok: false, error: "That upload isn't this church's." }, 400);
    try {
      return json({ type: body.type, presignedUrlPayload: await signUpload(kind, place.pathname) });
    } catch {
      return json({ ok: false, error: "Storage isn't answering. Try again soon." }, 503);
    }
  }
  if (!body) return json({ ok: false, error: "That upload got mixed up. Try again." }, 400);

  // Step 1: the file's name, type and size, before anything is sent.
  if (body.action === "start") {
    const name = String(body.name ?? "");
    const size = Number(body.size);
    const place = newUploadPath(kind, name);
    if (!place) return json({ ok: false, error: opts.wrongType }, 400);
    if (!Number.isFinite(size) || size <= 0) return json({ ok: false, error: "That file is empty." }, 400);
    if (size > kind.maxBytes) return json({ ok: false, error: opts.tooBig, tooBig: true }, 413);
    const refused = opts.start ? await opts.start(who, body) : null;
    if (refused) return json({ ok: false, error: refused }, 400);
    const full = await overAllowance(kind, place.pathname, size, who, body);
    if (full) return json({ ok: false, error: full, tooBig: true, full: true }, 413);
    if (storeMode() === "r2") {
      const { r2SignedPut } = await import("@/lib/porch/r2.server");
      try {
        const r2 = await r2SignedPut(place.pathname, place.mime, size, LINK_MINUTES * 60);
        return json({ ok: true, pathname: place.pathname, mime: place.mime, localApi: null, r2 });
      } catch (error) {
        console.error("[files] an R2 upload address wasn't signed:", error instanceof Error ? error.message : String(error));
        return json({ ok: false, error: "Storage isn't answering. Try again soon." }, 503);
      }
    }
    return json({ ok: true, pathname: place.pathname, mime: place.mime, localApi: localBlobApi(new URL(request.url).origin) });
  }

  // Step 3: read it back from storage, check it, use it (or delete it).
  if (body.action === "saved") {
    const place = checkUploadPath(kind, body.pathname);
    if (!place) return json({ ok: false, error: "That upload isn't this church's." }, 400);
    const bytes = await readUpload(place.pathname);
    if (!bytes?.length) return json({ ok: false, error: "The file didn't arrive. Try again." }, 400);
    if (bytes.length > kind.maxBytes) {
      await dropUpload(place.pathname);
      return json({ ok: false, error: opts.tooBig, tooBig: true }, 413);
    }
    // Checked again with the real size (the start only had the browser's word for it).
    const full = await overAllowance(kind, place.pathname, bytes.length, who, body);
    if (full) {
      await dropUpload(place.pathname);
      return json({ ok: false, error: full, tooBig: true, full: true }, 413);
    }
    const name = String(body.name ?? "").replace(/[\r\n]/g, "").slice(0, 80);
    let result: Awaited<ReturnType<typeof opts.saved>>;
    try {
      result = await opts.saved(who, { ...place, bytes, name, body, kind });
    } catch {
      result = { ok: false, error: "Couldn't use that file. Try again." };
    }
    if (!result.ok) {
      await dropUpload(place.pathname);
      return json(result, result.status ?? 400);
    }
    return json(result);
  }
  return json({ ok: false, error: "Unknown step." }, 400);
}
