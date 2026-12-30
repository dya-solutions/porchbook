// R3 (17 Dec 2026, REBUILD-PLAN.md "R3 also: private files"): private files open only for the people
// allowed to see them. The server hands out each private file's link already signed for ONE signed-in
// person and for a short time; opening it checks the signature, the time, that the person asking is that
// same signed-in person, and (in each route) that they may still see the file (in that conversation,
// in that church, on that office's team). A long random address on its own is no longer enough.
//
// Links stay the same for a 30-minute stretch (so a chat refreshing every few seconds doesn't reload its
// pictures), and work for 30 to 60 minutes. A screen that's been open longer simply gets fresh links the
// next time its data refreshes.

import { createHmac, timingSafeEqual } from "node:crypto";
import { signingSecret } from "@/lib/auth/server";

export type FileKind = "chat" | "post" | "office-doc" | "note" | "market";

const STRETCH = 30 * 60 * 1000;

function mac(kind: FileKind, ref: string, userId: string, until: number) {
  return createHmac("sha256", `porch-file-links:${signingSecret()}`).update(`${kind}\n${ref}\n${userId}\n${until}`).digest("base64url").slice(0, 32);
}

/** The `t` code for one file, for one person. */
export function fileToken(kind: FileKind, ref: string, userId: string, now = Date.now()): string {
  const until = (Math.floor(now / STRETCH) + 2) * STRETCH;
  return `${until.toString(36)}.${mac(kind, ref, userId, until)}`;
}

/** A link for one file, for one person: `path?ref…&t=…` (extra params, such as the file's fingerprint `v`, ride along unsigned). */
export function fileLink(path: string, params: Record<string, string | number>, kind: FileKind, ref: string, userId: string): string {
  const query = new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)]));
  query.set("t", fileToken(kind, ref, userId));
  return `${path}?${query.toString()}`;
}

export type LinkCheck = { ok: true; userId: string; secondsLeft: number } | { ok: false; status: 401 | 403; why: string };

/**
 * Opening a private file: who is signed in (from the sign-in itself), and is the link theirs and still
 * good? The route then checks they may see the file.
 */
export async function checkFileLink(request: Request, kind: FileKind, ref: string): Promise<LinkCheck> {
  const { auth } = await import("@/lib/auth/server");
  const session = await auth.api.getSession({ headers: request.headers });
  const userId = session?.user?.id ?? "";
  if (!userId) return { ok: false, status: 401, why: "Sign in to see this." };
  const token = new URL(request.url).searchParams.get("t") ?? "";
  const [untilText, given] = token.split(".");
  const until = parseInt(untilText ?? "", 36);
  if (!given || !Number.isFinite(until)) return { ok: false, status: 403, why: "This link isn't for you." };
  const want = Buffer.from(mac(kind, ref, userId, until));
  const got = Buffer.from(given);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, status: 403, why: "This link isn't for you." };
  const left = until - Date.now();
  if (left <= 0) return { ok: false, status: 403, why: "This link has run out. Open it again from Porchbook." };
  return { ok: true, userId, secondsLeft: Math.floor(left / 1000) };
}

/** The refusal, plainly, and never kept by the phone or anything in between. */
export function refuse(check: Extract<LinkCheck, { ok: false }> | { status: 403 | 404; why: string }) {
  return new Response(check.why, { status: check.status, headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" } });
}

/** Kept only by this person's own browser, and only while the link is good. */
export function privateCache(secondsLeft: number) {
  return `private, max-age=${Math.max(0, Math.min(secondsLeft, 3600))}`;
}
