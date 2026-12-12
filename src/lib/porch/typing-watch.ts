// 12 Dec 2026 (JT): "the bottom menu gets raised while editing". On a phone the menu is fixed to the
// bottom of the page, so when the keyboard opens and the page shrinks, the menu rides up above the
// keyboard (and in a short page it covers what you're typing). While someone types on a touch screen,
// the body gets the class "pb-typing", which hides the menu cleanly (pb.css).
//
// 13 Dec 2026 (JT: "it still sometimes gets raised"): rebuilt around one question, asked again after
// every change that can move the keyboard: "is a typing place focused, and is the keyboard not
// clearly closed?". The cases the first version missed:
//   - the keyboard is closed with the phone's Back button (the field keeps focus), then the field is
//     tapped again: the keyboard reopens with no new focus event;
//   - turning the phone while typing (the old "full height" was measured with the keyboard open);
//   - switching to another app and back (Android closes the keyboard; focus may stay);
//   - a field inside a pop-up that opens with the keyboard already up.
// The keyboard counts as clearly closed only when the visible height is back near the tallest height
// seen in this orientation while nobody was typing. If that height isn't known yet, the menu stays
// hidden while a field has focus (hiding is never harmful; riding up is).
// 13 Dec 2026 (JT): pasting into a typing place brings plain, clean text (paragraphs kept).
const EDITABLE =
  'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]):not([type=range]):not([type=color]):not([type=reset]):not([type=image]), textarea, select, [contenteditable]:not([contenteditable="false"])';

function editable(node: Element | null): boolean {
  if (!(node instanceof HTMLElement)) return false;
  if ((node as HTMLInputElement).readOnly || (node as HTMLInputElement).disabled) return false;
  return node.matches(EDITABLE) || node.isContentEditable;
}

let started = false;

/** The tallest visible height seen in each orientation while nobody was typing (keyboard surely closed). */
const tallest: Record<string, number> = {};
const orientation = () => {
  const type = typeof screen !== "undefined" ? screen.orientation?.type : "";
  if (type) return type.startsWith("landscape") ? "landscape" : "portrait";
  return screen.width > screen.height ? "landscape" : "portrait";
};
const visibleHeight = () => window.visualViewport?.height ?? window.innerHeight;

/** Exported for the test page: is the menu meant to be hidden right now? */
export function typingNow() {
  return document.body.classList.contains("pb-typing");
}

export function watchTyping() {
  if (started || typeof window === "undefined") return;
  started = true;
  const touch = window.matchMedia("(pointer: coarse)");
  const body = document.body;

  const check = () => {
    const turn = orientation();
    const height = visibleHeight();
    const focused = touch.matches && editable(document.activeElement);
    if (!focused) {
      // Nobody is typing: this height is a fair "keyboard closed" height for this orientation.
      tallest[turn] = Math.max(tallest[turn] ?? 0, height);
      body.classList.remove("pb-typing");
      return;
    }
    const known = tallest[turn];
    // 13 Dec 2026: turned sideways while typing, there's no "keyboard closed" height for this way round
    // yet. Then judge by the screen itself: a keyboard takes well over a quarter of it.
    const screenTall = turn === "landscape" ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
    const closed = known !== undefined ? height >= known - 100 : height >= screenTall * 0.75;
    body.classList.toggle("pb-typing", !closed);
  };
  // A few looks after each change: phones report the keyboard's size in steps.
  let timers: number[] = [];
  const soon = () => {
    check();
    timers.forEach((t) => window.clearTimeout(t));
    timers = [60, 250, 700].map((ms) => window.setTimeout(check, ms));
  };

  document.addEventListener("focusin", (event) => {
    if (touch.matches && editable(event.target as Element)) body.classList.add("pb-typing");
    soon();
  });
  document.addEventListener("focusout", () => {
    // Focus moving straight to the next field keeps the menu hidden: decide a moment later.
    timers.forEach((t) => window.clearTimeout(t));
    timers = [120, 450].map((ms) => window.setTimeout(check, ms));
  });
  // Tapping a field that already has focus reopens the keyboard without a focus event.
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (touch.matches && editable(event.target as Element)) {
        body.classList.add("pb-typing");
        soon();
      }
    },
    { passive: true, capture: true },
  );
  window.visualViewport?.addEventListener("resize", soon);
  window.addEventListener("resize", soon);
  screen.orientation?.addEventListener?.("change", soon);
  window.addEventListener("orientationchange", soon);
  // Back from another app (Android closes the keyboard; the field may keep focus).
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") soon();
  });
  window.addEventListener("pageshow", soon);
  window.addEventListener("focus", soon);
  check();
  watchPaste();
}

/** Paste brings plain, tidy text into every typing place: paragraphs kept, odd formatting dropped. */
export function cleanPasted(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00a0\u2007\u202f]/g, " ")
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, "")
    .replace(/[\u2028\u2029]/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+|\s+$/g, "");
}

function watchPaste() {
  // Runs after the app's own paste handlers (they sit on the page's root); one that already
  // handled the paste (preventDefault) is left alone.
  document.addEventListener("paste", (event) => {
    if (event.defaultPrevented) return;
    const target = event.target instanceof Element ? event.target : null;
    const place = target?.closest('textarea, input, [contenteditable]:not([contenteditable="false"])') as HTMLElement | null;
    if (!place || !editable(place)) return;
    const data = event.clipboardData;
    if (!data) return;
    const raw = data.getData("text/plain");
    if (!raw) return;
    const isBox = place instanceof HTMLTextAreaElement || place instanceof HTMLInputElement;
    const clean = place instanceof HTMLInputElement ? cleanPasted(raw).replace(/\s*\n\s*/g, " ") : cleanPasted(raw);
    // A text box already takes plain text: only step in when there's something to tidy.
    if (isBox && clean === raw) return;
    event.preventDefault();
    // insertText keeps the phone's Undo and tells the app the words changed.
    if (!document.execCommand("insertText", false, clean) && isBox) {
      const box = place as HTMLTextAreaElement;
      const start = box.selectionStart ?? box.value.length;
      const end = box.selectionEnd ?? start;
      box.setRangeText(clean, start, end, "end");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
}
