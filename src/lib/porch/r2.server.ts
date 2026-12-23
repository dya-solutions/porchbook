// 24 Dec 2026 (JT): Cloudflare R2, the file store that replaces Vercel Blob (MOVE-TO-RAILWAY.md 5a).
//
// R2 speaks the standard S3 language. Every request is signed with the R2 access key (aws4fetch);
// the bucket stays PRIVATE: nobody opens a file straight from R2. Porchbook serves each file through
// its own address after checking who may see it, or hands out a short-lived signed link (big music
// files, and the phone's direct uploads) only after the same checks.
//
// Settings (Vercel, never in GitHub, never shown on screen): R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
// R2_SECRET_ACCESS_KEY, R2_BUCKET. R2_ENDPOINT is only for the local R2 check (scripts/r2-check.mjs).
// Using R2 is switched on by PORCH_FILES=r2 (stored-file.server.ts); without it Blob stays in use.
import { AwsClient, AwsV4Signer } from "aws4fetch";

const env = (name: string) => (process.env[name] ?? "").trim();

/** All four R2 settings are there. */
export function r2Ready(): boolean {
  return Boolean(env("R2_ACCOUNT_ID") && env("R2_ACCESS_KEY_ID") && env("R2_SECRET_ACCESS_KEY") && env("R2_BUCKET"));
}

function endpoint() {
  return env("R2_ENDPOINT").replace(/\/+$/, "") || `https://${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`;
}

let client: AwsClient | null = null;
function r2() {
  client ??= new AwsClient({ accessKeyId: env("R2_ACCESS_KEY_ID"), secretAccessKey: env("R2_SECRET_ACCESS_KEY"), service: "s3", region: "auto" });
  return client;
}

/** A file's address in the bucket (each part of the path encoded, the slashes kept). */
function objectUrl(pathname: string) {
  const safe = pathname
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  return `${endpoint()}/${encodeURIComponent(env("R2_BUCKET"))}/${safe}`;
}

/** R2 said no: the status and the first words of its answer (never the keys). */
async function failure(what: string, response: Response): Promise<Error> {
  const text = (await response.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
  return new Error(`R2 ${what} failed: ${response.status} ${text}`);
}

export async function r2Put(pathname: string, bytes: Uint8Array, mime: string): Promise<void> {
  const response = await r2().fetch(objectUrl(pathname), { method: "PUT", body: new Uint8Array(bytes), headers: { "content-type": mime || "application/octet-stream" } });
  if (!response.ok) throw await failure("upload", response);
}

/** The file (or a piece of it: `range` "bytes=a-b"). Null when it isn't there. */
export async function r2Get(pathname: string, range?: string): Promise<Response | null> {
  const response = await r2().fetch(objectUrl(pathname), { method: "GET", headers: range ? { range } : {} });
  if (response.status === 404) {
    await response.body?.cancel();
    return null;
  }
  if (!response.ok) throw await failure("read", response);
  return response;
}

export async function r2Head(pathname: string): Promise<{ size: number; mime: string } | null> {
  const response = await r2().fetch(objectUrl(pathname), { method: "HEAD" });
  if (response.status === 404) return null;
  if (!response.ok) throw await failure("check", response);
  return { size: Number(response.headers.get("content-length") ?? 0), mime: response.headers.get("content-type") ?? "" };
}

export async function r2Delete(pathname: string): Promise<void> {
  const response = await r2().fetch(objectUrl(pathname), { method: "DELETE" });
  // Already gone is fine.
  if (!response.ok && response.status !== 404) throw await failure("delete", response);
}

/** Every file in the bucket (path and size), 1,000 a page, at most `maxPages` pages. */
export async function r2List(maxPages = 100): Promise<{ pathname: string; size: number }[]> {
  const out: { pathname: string; size: number }[] = [];
  let token = "";
  for (let page = 0; page < maxPages; page += 1) {
    const url = new URL(`${endpoint()}/${encodeURIComponent(env("R2_BUCKET"))}`);
    url.searchParams.set("list-type", "2");
    url.searchParams.set("max-keys", "1000");
    if (token) url.searchParams.set("continuation-token", token);
    const response = await r2().fetch(url.toString(), { method: "GET" });
    if (!response.ok) throw await failure("list", response);
    const xml = await response.text();
    for (const item of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const key = /<Key>([\s\S]*?)<\/Key>/.exec(item[1])?.[1] ?? "";
      const size = Number(/<Size>(\d+)<\/Size>/.exec(item[1])?.[1] ?? 0);
      if (key) out.push({ pathname: unxml(key), size });
    }
    const more = /<IsTruncated>true<\/IsTruncated>/.test(xml);
    token = unxml(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1] ?? "");
    if (!more || !token) break;
  }
  return out;
}
const unxml = (text: string) =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

/** A signed address to read one file for `seconds` (given only after the caller checked who may see it). */
export async function r2SignedGet(pathname: string, seconds: number): Promise<string> {
  const signer = new AwsV4Signer({
    url: `${objectUrl(pathname)}?X-Amz-Expires=${Math.max(60, Math.min(seconds, 7 * 24 * 3600))}`,
    method: "GET",
    accessKeyId: env("R2_ACCESS_KEY_ID"),
    secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
    service: "s3",
    region: "auto",
    signQuery: true,
  });
  return (await signer.sign()).url.toString();
}

/**
 * A signed address for the phone to send ONE file straight to R2, for `seconds`. The type and the
 * exact size are part of the signature, so R2 refuses anything else at that address.
 */
export async function r2SignedPut(pathname: string, mime: string, size: number, seconds: number): Promise<{ url: string; headers: Record<string, string> }> {
  const headers = { "content-type": mime, "content-length": String(size) };
  const signer = new AwsV4Signer({
    url: `${objectUrl(pathname)}?X-Amz-Expires=${Math.max(60, Math.min(seconds, 3600))}`,
    method: "PUT",
    headers,
    accessKeyId: env("R2_ACCESS_KEY_ID"),
    secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
    service: "s3",
    region: "auto",
    signQuery: true,
    allHeaders: true,
  });
  const signed = await signer.sign();
  // The browser sets content-length itself (from the file); it only needs to send the type.
  return { url: signed.url.toString(), headers: { "content-type": mime } };
}
