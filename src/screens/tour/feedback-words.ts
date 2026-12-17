// R5 (18 Dec 2026): the words behind Feedback (moved here from the old feedback bar, unchanged in what
// they do): which page you're on, Porchbook's own tips for common problems (written into the app,
// nothing sent anywhere), and whether a report looks mistyped enough to ask "Did you type that right?".

import { reportProblem } from "@/lib/data/problems";

export function pageName(path: string) {
  if (path === "/") return "Home";
  if (path.startsWith("/next")) return "Tour";
  if (path.startsWith("/messages")) return "Messages";
  if (path.startsWith("/groups")) return "Groups";
  if (path.startsWith("/offices")) return "Offices";
  if (path.startsWith("/people")) return "People";
  if (path.startsWith("/read")) return "Read";
  if (path.startsWith("/roll")) return "The roll";
  if (path.startsWith("/call")) return "Call";
  return path;
}

/** Private pages: no picture of the page unless the member ticks it. */
export function privatePage(path: string) {
  return path.startsWith("/messages") || path.startsWith("/groups");
}

/** Porchbook's own tip for what went wrong, or "" when there isn't one. */
export function tipFor(shown: string): string {
  const text = shown.toLowerCase();
  if (!text) return "";
  if (text.includes("nine") || text.includes("red number") || text.includes("not finished")) return "A red number needs 9 digits. Finish it, then send again.";
  if (text.includes("one name and number")) return "Put one name and one number on each line, then tap Fill.";
  if (text.includes("name or a number")) return "Type at least one name, or one number, before you save.";
  if (text.includes("microphone") || text.includes("permission denied") || text.includes("not allowed")) {
    return "Open the phone settings, allow the microphone for Porchbook, and try the call again.";
  }
  if (text.includes("notification") || text.includes("alerts")) return "Allow notifications for Porchbook, then turn alerts on again.";
  if (text.includes("make the list") || text.includes("everyone's list")) {
    return "Tap Everyone's lists again. If the phone asks where to keep the file, choose a place. If nothing opens, install the latest Porchbook from Tour.";
  }
  if (text.includes("48 mb") || text.includes("too large") || text.includes("didn't upload")) return "Use a shorter video, or paste a link instead.";
  if (text.includes("mp4")) return "Use an mp4, mov, or webm video.";
  if (text.includes("real email")) return "Type the full email address, including the @.";
  if (text.includes("8 character")) return "Use a password of at least 8 characters.";
  if (text.includes("why not yet")) return "Write the reason, then tap Not yet again.";
  return "";
}

const ENGLISH =
  /\b(the|this|that|i|it|my|is|was|on|to|for|and|but|please|button|page|number|list|video|call|app|not|did|can|open|save|when|with|from|have|has|post|mine|pray|serve|transport|location|microphone|alert|pdf|office|chat|message|home|tour)\b/i;

/** Written in English (the team reads it), or in a local language (passed on as it is). */
export function inEnglish(words: string): boolean {
  return ENGLISH.test(words);
}

const KNOWN = new Set(
  "the this that you your me my we our it is was are were be been am on to for and but please button page number list video call app not did can open save when with from have has post mine pray serve transport location microphone alert pdf office chat message home tour didnt doesnt dont cant couldnt wont nothing never fail failed error stuck blank missing broken wrong glitch bug issue problem crash crashed slow empty blocked denied red what how why where who which about after again also back before could first get go had just know like make more now one other out over said see she some than then there these time two use very want way well will would work working try again phone name centre center people file upload link sound office holder".split(
    /\s+/,
  ),
);

function oneAway(word: string, known: string): boolean {
  if (Math.abs(word.length - known.length) > 1) return false;
  let skips = 0;
  let i = 0;
  let j = 0;
  while (i < word.length && j < known.length) {
    if (word[i] === known[j]) {
      i += 1;
      j += 1;
      continue;
    }
    skips += 1;
    if (skips > 1) return false;
    if (word.length === known.length) {
      i += 1;
      j += 1;
    } else if (word.length > known.length) i += 1;
    else j += 1;
  }
  return skips + (word.length - i) + (known.length - j) === 1;
}

/** Looks mistyped: ask "Did you type that right?" before sending. */
export function looksMistyped(text: string): boolean {
  const tokens = text.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  if (tokens.length === 0) return true;
  const unknown = tokens.filter((token) => !KNOWN.has(token));
  if (unknown.length === 0) return false;
  if (unknown.some((token) => [...KNOWN].some((known) => oneAway(token, known)))) return true;
  return tokens.length - unknown.length === 0;
}

// The picture library reads only plain colours (rgb), but the browser reports mixed colours as
// "color(srgb …)" or "oklch(…)". In the copy it pictures, each such colour is turned into plain rgb.
const COLOUR_PARTS = ["color", "backgroundColor", "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor", "outlineColor", "textDecorationColor", "fill", "stroke"] as const;
let painter: CanvasRenderingContext2D | null = null;
function plainColour(value: string): string {
  if (!/color\(|oklch|oklab|lab\(|lch\(/.test(value)) return value;
  painter ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!painter) return "transparent";
  painter.clearRect(0, 0, 1, 1);
  painter.fillStyle = "#000";
  painter.fillStyle = value;
  painter.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = painter.getImageData(0, 0, 1, 1).data;
  return `rgba(${r}, ${g}, ${b}, ${Math.round((a / 255) * 100) / 100})`;
}
function plainColours(copy: Document) {
  const view = copy.defaultView;
  if (!view) return;
  for (const el of Array.from(copy.querySelectorAll<HTMLElement>("body *"))) {
    const style = view.getComputedStyle(el);
    for (const part of COLOUR_PARTS) {
      const value = style[part];
      if (value && /color\(|oklch|oklab|lab\(|lch\(/.test(value)) el.style[part] = plainColour(value);
    }
    if (/color\(|oklch|oklab|lab\(|lch\(/.test(style.boxShadow)) el.style.boxShadow = "none";
    if (/color\(|oklch|oklab|lab\(|lch\(/.test(style.backgroundImage)) el.style.backgroundImage = "none";
  }
}

/** A small picture of the page, for the team (never of a private chat unless the member ticks it). */
export async function pictureOfPage(): Promise<string> {
  const node = document.querySelector("main") ?? document.querySelector(".fr-body");
  if (!(node instanceof HTMLElement)) return "";
  try {
    const { default: html2canvas } = await import("html2canvas");
    const canvas = await html2canvas(node, {
      scale: 0.45,
      useCORS: true,
      logging: false,
      backgroundColor: plainColour(getComputedStyle(document.body).backgroundColor) || "#ffffff",
      onclone: (copy) => plainColours(copy),
    });
    for (const quality of [0.62, 0.35]) {
      const picture = canvas.toDataURL("image/jpeg", quality);
      if (picture.length <= 500_000) return picture;
    }
    return "";
  } catch (error) {
    // The words still go without a picture; the failure is reported.
    reportProblem("feedback:picture", error);
    return "";
  }
}
