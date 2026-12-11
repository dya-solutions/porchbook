// 12 Dec 2026 (JT): "the bottom menu gets raised while editing". On a phone the menu is part of the
// page, so when the keyboard opens the page shrinks and the menu rides up above the keyboard (and in
// a short page it can cover what you're typing). While someone types on a touch screen, the body gets
// the class "pb-typing", which hides the menu cleanly (pb.css); it comes back when typing stops (the
// field loses focus, or the keyboard is closed while the field still has focus).
const EDITABLE = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]):not([type=range]):not([type=color]), textarea, select, [contenteditable=""], [contenteditable="true"]';

function editable(node: EventTarget | null): boolean {
  return node instanceof HTMLElement && node.matches(EDITABLE) && !(node as HTMLInputElement).readOnly && !(node as HTMLInputElement).disabled;
}

let started = false;

export function watchTyping() {
  if (started || typeof window === "undefined") return;
  started = true;
  const touch = window.matchMedia("(pointer: coarse)");
  const body = document.body;
  let fullHeight = window.visualViewport?.height ?? window.innerHeight;
  let leaveTimer = 0;
  const set = (on: boolean) => body.classList.toggle("pb-typing", on);
  document.addEventListener("focusin", (event) => {
    if (!touch.matches || !editable(event.target)) return;
    window.clearTimeout(leaveTimer);
    set(true);
  });
  document.addEventListener("focusout", () => {
    // Focus moving from one field straight to the next keeps the menu hidden.
    window.clearTimeout(leaveTimer);
    leaveTimer = window.setTimeout(() => set(editable(document.activeElement) && touch.matches), 120);
  });
  const view = window.visualViewport;
  view?.addEventListener("resize", () => {
    const now = view.height;
    if (!body.classList.contains("pb-typing")) {
      fullHeight = Math.max(fullHeight, now);
      return;
    }
    // The keyboard was closed (back button) but the field still has focus: show the menu again.
    if (now >= fullHeight - 80) set(false);
  });
  // Turning the phone changes the full height.
  window.addEventListener("orientationchange", () => {
    window.setTimeout(() => {
      fullHeight = window.visualViewport?.height ?? window.innerHeight;
    }, 400);
  });
}
