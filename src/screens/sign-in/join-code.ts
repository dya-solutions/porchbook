// R8 (22 Dec 2026): the invite code waiting on this phone (from a typed code or an invite link) until the
// account exists. Moved unchanged from the old welcome screen.
//
// 13 Dec 2026 (JT): a saved invite is kept with the time it was saved and forgotten after 7 days.
// One saved the old way (just the code, with no time) is forgotten straight away: that's how invites
// got stuck, for example after scanning a church's QR code while already a member.

import { setting } from "@/lib/data/phone";

export const JOIN_CODE_KEY = "porch-join-code";
const KEEP_DAYS = 7;

export function keptJoinCode() {
  const raw = setting.get(JOIN_CODE_KEY) ?? "";
  if (!raw) return "";
  let saved: { code?: string; at?: number } | null = null;
  try {
    saved = raw.startsWith("{") ? (JSON.parse(raw) as { code?: string; at?: number }) : null;
  } catch {
    saved = null; // unreadable: forgotten below
  }
  if (!saved?.code || !saved.at || Date.now() - saved.at > KEEP_DAYS * 86400000) {
    setting.forget(JOIN_CODE_KEY);
    return "";
  }
  return saved.code;
}

export function keepJoinCode(code: string) {
  if (code) setting.set(JOIN_CODE_KEY, JSON.stringify({ code, at: Date.now() }));
  else setting.forget(JOIN_CODE_KEY);
}
