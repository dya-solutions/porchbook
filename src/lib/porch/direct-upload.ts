// 12 Dec 2026: send a big file straight to storage (see direct-upload.server.ts for the three steps).
// The file itself never goes to Porchbook's own addresses, which Vercel limits to 4.5 MB a request.
import { getBearerToken } from "@/lib/auth/client";

/** tooBig: refused for size (over the file limit, or the church's storage allowance when full is set). */
type Answer = {
  ok?: boolean;
  error?: string;
  tooBig?: boolean;
  full?: boolean;
  pathname?: string;
  mime?: string;
  localApi?: string | null;
  /** 24 Dec 2026: on Cloudflare R2, the signed address for this one file. */
  r2?: { url: string; headers: Record<string, string> };
} & Record<string, unknown>;

/** 24 Dec 2026: send the file to its signed R2 address, with progress. */
function putToR2(target: { url: string; headers: Record<string, string> }, file: File, onProgress?: (percent: number) => void): Promise<number> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", target.url);
    for (const [name, value] of Object.entries(target.headers)) xhr.setRequestHeader(name, value);
    if (onProgress) xhr.upload.onprogress = (event) => event.lengthComputable && onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
    xhr.onload = () => resolve(xhr.status);
    xhr.onerror = () => resolve(0);
    xhr.onabort = () => resolve(0);
    xhr.send(file);
  });
}

async function ask(route: string, body: Record<string, unknown>): Promise<Answer> {
  const token = getBearerToken();
  const response = await fetch(route, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  }).catch(() => null);
  const result = ((await response?.json().catch(() => null)) ?? null) as Answer | null;
  if (!response?.ok || !result?.ok) return { ok: false, error: result?.error ?? "Porchbook isn't answering. Check the connection and try again.", tooBig: result?.tooBig === true, full: result?.full === true };
  return result;
}

/**
 * Upload `file` through `route` (which checks and signs). `extra` goes with each step (e.g. the
 * book's key). Returns the route's final answer ({ok:true, …}) or {ok:false, error}.
 */
export async function uploadDirect(route: string, file: File, extra: Record<string, unknown>, onProgress?: (percent: number) => void): Promise<Answer> {
  const start = await ask(route, { action: "start", name: file.name, size: file.size, ...extra });
  if (!start.ok || !start.pathname || !start.mime) return start;
  if (start.r2) {
    const status = await putToR2(start.r2, file, onProgress);
    if (status === 413) return { ok: false, error: "That file is too large.", tooBig: true };
    if (status < 200 || status >= 300) return { ok: false, error: "The upload stopped. Check the connection and try again." };
    const savedR2 = await ask(route, { action: "saved", pathname: start.pathname, name: file.name, ...extra });
    if (savedR2.ok) onProgress?.(100);
    return savedR2;
  }
  const { uploadPresigned } = await import("@vercel/blob/client");
  // A test computer has no Blob store: the Blob library is pointed at Porchbook's stand-in.
  const g = globalThis as unknown as { process?: { env: Record<string, string> } };
  const hadProcess = "process" in globalThis;
  if (start.localApi) g.process = { env: { ...(g.process?.env ?? {}), VERCEL_BLOB_API_URL: start.localApi } };
  try {
    const token = getBearerToken();
    await uploadPresigned(start.pathname, file, {
      access: "private",
      contentType: start.mime,
      handleUploadUrl: route,
      clientPayload: JSON.stringify(extra),
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      onUploadProgress: onProgress ? (event) => onProgress(Math.min(99, Math.round(event.percentage))) : undefined,
    });
  } catch (error) {
    const text = error instanceof Error ? error.message : "";
    if (/too large|maximum/i.test(text)) return { ok: false, error: "That file is too large.", tooBig: true };
    if (/content type/i.test(text)) return { ok: false, error: "That kind of file can't be uploaded here." };
    return { ok: false, error: "The upload stopped. Check the connection and try again." };
  } finally {
    if (start.localApi) {
      if (hadProcess) delete g.process?.env.VERCEL_BLOB_API_URL;
      else delete g.process;
    }
  }
  const saved = await ask(route, { action: "saved", pathname: start.pathname, name: file.name, ...extra });
  if (saved.ok) onProgress?.(100);
  return saved;
}

/** R6 (18 Dec 2026): an upload's answer with `ok` always set, for `act` (ui/act). */
export function upAnswer(answer: Answer): { ok: boolean; error?: string } {
  return { ok: Boolean(answer.ok), error: typeof answer.error === "string" ? answer.error : undefined };
}
