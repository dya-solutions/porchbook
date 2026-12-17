// 13 Dec 2026 (JT: "families share phones, so this must be completely safe"): one person's things never
// show for another person on the same phone.
//
// The phone remembers whose things it holds ("porch-phone-owner"). Signing out wipes them. Signing in as
// someone else wipes anything left over and starts the app afresh (a full reload, so nothing kept in the
// app's memory carries over either). What stays: the phone's own settings (light or dark, text sizes,
// brightness) and the notebook, which is filed under each account and only ever read for that account.

const OWNER = "porch-phone-owner";

/** Phone settings, not personal: these stay when the person changes. */
const KEEP_EXACT = new Set([
  "porch-mode-v1",
  "porch-colours-v2",
  "porch-bright",
  "porch-feel",
  "porch-note-font",
  "porch-note-size",
  "porch-read-mode",
  "porch-bible-night",
  "porch-bibles-look",
  "porch-word-study",
  "pb-read-size",
  "pb-read-look",
  "pb-read-study",
  "porch-hear-lang",
  "porch-build-seen",
]);
/** Kept by prefix: text sizes per screen, and the notebook (one store per account, keyed by its id). */
const KEEP_START = ["porch-sizes:", "pb-notebook-v2:", "porch-keep:"];

const kept = (key: string) => KEEP_EXACT.has(key) || KEEP_START.some((start) => key.startsWith(start));

/** Remove everything personal from this phone (all but the phone settings and per-account notebooks). */
export async function wipePersonal() {
  try {
    for (const key of Object.keys(localStorage)) if (!kept(key)) localStorage.removeItem(key);
  } catch {
    /* storage refused */
  }
  try {
    sessionStorage.clear();
  } catch {
    /* fine */
  }
  // Saved pages and downloaded church books (the app's files and the public Bible stay).
  try {
    if ("caches" in window) {
      for (const name of await caches.keys()) {
        if (!name.startsWith("porch-shell-")) {
          await caches.delete(name);
          continue;
        }
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          const path = new URL(request.url).pathname;
          if (!path.startsWith("/assets/") && !path.startsWith("/bible/") && !/\.(?:png|svg|ico|webp|jpg|woff2?)$/i.test(path)) await cache.delete(request);
        }
      }
    }
  } catch {
    /* fine */
  }
  // Alerts on this phone belonged to that person: stop them (the next person turns their own on).
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    await subscription?.unsubscribe();
  } catch {
    /* fine */
  }
}

/** The account whose things this phone holds ("" = nobody's). */
export function phoneOwner() {
  try {
    return localStorage.getItem(OWNER) ?? "";
  } catch {
    return "";
  }
}

/**
 * Called whenever a signed-in person is known, before anything of theirs is saved. `lastSeen` is the
 * person this phone last showed (phones from before this guard have no owner yet). Returns true when the
 * phone held someone else's things: they're wiped, and the app must start afresh.
 */
export async function claimPhone(userId: string, lastSeen = ""): Promise<boolean> {
  const owner = phoneOwner();
  if (owner === userId) return false;
  const previous = owner || lastSeen;
  const someoneElse = Boolean(previous) && previous !== userId;
  if (someoneElse) await wipePersonal();
  try {
    localStorage.setItem(OWNER, userId);
  } catch {
    /* fine */
  }
  return someoneElse;
}

/** Signing out: wipe this person's things and forget the owner. */
export async function releasePhone() {
  await wipePersonal();
  try {
    localStorage.removeItem(OWNER);
  } catch {
    /* fine */
  }
}
