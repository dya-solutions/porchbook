// R8 (22 Dec 2026): the invite code waiting on this phone (from a typed code or an invite link) until the
// account exists. Moved unchanged from the old welcome screen.
//
// 13 Dec 2026 (JT): a saved invite is kept with the time it was saved and forgotten after 7 days.
// One saved the old way (just the code, with no time) is forgotten straight away: that's how invites
// got stuck, for example after scanning a church's QR code while already a member.

export const JOIN_CODE_KEY = "porch-join-code";
const KEEP_DAYS = 7;

export function keptJoinCode() {
  try {
    const raw = localStorage.getItem(JOIN_CODE_KEY) ?? "";
    if (!raw) return "";
    const saved = raw.startsWith("{") ? (JSON.parse(raw) as { code?: string; at?: number }) : null;
    if (!saved?.code || !saved.at || Date.now() - saved.at > KEEP_DAYS * 86400000) {
      localStorage.removeItem(JOIN_CODE_KEY);
      return "";
    }
    return saved.code;
  } catch {
    return "";
  }
}

export function keepJoinCode(code: string) {
  try {
    if (code) localStorage.setItem(JOIN_CODE_KEY, JSON.stringify({ code, at: Date.now() }));
    else localStorage.removeItem(JOIN_CODE_KEY);
  } catch {
    /* fine */
  }
}
