// 23 Dec 2026 (JT): in public comments only YouTube, TikTok, Instagram and Bible sites are clickable;
// every other address shows as plain words. Nothing in a comment is ever shown as a picture.

const CLICKABLE = [
  "youtube.com",
  "youtu.be",
  "tiktok.com",
  "instagram.com",
  // Bible sites
  "biblegateway.com",
  "bible.com",
  "youversion.com",
  "biblehub.com",
  "blueletterbible.org",
  "esv.org",
  "biblestudytools.com",
  "bible.org",
  "netbible.org",
  "stepbible.org",
  "openbible.info",
  "biblia.com",
];

/** The web address a comment's link may open, or "" when it stays plain words. */
export function clickableLink(raw: string): string {
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return "";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "";
  if (url.username || url.password || url.port) return "";
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  return CLICKABLE.some((site) => host === site || host.endsWith(`.${site}`)) ? url.href : "";
}

/** A comment cut into words and links (a link has `href` only when it may be opened). */
export function commentPieces(text: string): { text: string; href?: string }[] {
  const pieces: { text: string; href?: string }[] = [];
  const pattern = /(?:https?:\/\/|www\.)[^\s<>"]+/gi;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    // A full stop or bracket right after a link belongs to the sentence, not the address.
    const found = match[0].replace(/[.,;:!?)\]'"]+$/, "");
    if (start > last) pieces.push({ text: text.slice(last, start) });
    const href = clickableLink(found);
    pieces.push(href ? { text: found, href } : { text: found });
    last = start + found.length;
  }
  if (last < text.length) pieces.push({ text: text.slice(last) });
  return pieces;
}
