import { useEffect, useSyncExternalStore } from "react";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { getPrayer } from "@/lib/porch/rhema";
import { playSound, pauseSound, resumeSound, stopSound, bgPlayerView, useBgPlayer } from "@/lib/porch/bg-player";

/** Porchbook's own quiet prayer music (made for Porchbook, loops without a join). Used when the church hasn't set any. */
export const PRAYER_QUIET = "/prayer-quiet.mp3";

// 11 Dec 2026: ONE prayer player. Pray plays through the one background player (a real <audio>), so
// it keeps going when the member switches apps or locks the phone, and the mini-player bar shows and
// controls exactly that sound. It plays the church's chosen music (an uploaded file, or a link to a
// sound file); Porchbook's quiet prayer music only when the church has chosen none. The old hidden
// YouTube player is gone: YouTube can't play in the background.
export type PrayerInfo = {
  loaded: boolean;
  church: string;
  /** The church's music, or null for Porchbook's quiet prayer music. */
  audioUrl: string | null;
  kind: "upload" | "link" | "";
  name: string;
  /** The church once chose a YouTube video (before 11 Dec 2026); the built-in music plays instead. */
  oldYoutube: boolean;
  admin: boolean;
};

let info: PrayerInfo = { loaded: false, church: "", audioUrl: null, kind: "", name: "", oldYoutube: false, admin: false };
let lastTap = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const snapshot = () => info;

/** The church's prayer music details (admins see a "Change prayer music" button from this). */
export function usePrayerInfo() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** The sound Pray plays: the church's music, falling back to the quiet music if it won't play. */
export function prayerSound() {
  return {
    id: "prayer",
    src: info.audioUrl || PRAYER_QUIET,
    fallback: info.audioUrl ? PRAYER_QUIET : undefined,
    title: info.church ? `Praying · ${info.church}` : "Praying",
    artist: "Porchbook",
    loop: true,
  };
}

function setInfo(next: PrayerInfo) {
  const changed = next.audioUrl !== info.audioUrl;
  info = next;
  emit();
  // The music was changed while someone is praying: carry on with the new music.
  const bg = bgPlayerView();
  if (changed && bg.id === "prayer") {
    const playing = bg.playing;
    stopSound();
    if (playing) void playSound(prayerSound());
  }
}

/** The Pray door: play, pause, or (a quick second tap) start again from the beginning. */
export function pressPray() {
  const now = Date.now();
  const bg = bgPlayerView();
  const mine = bg.id === "prayer";
  if (now - lastTap < 320 && mine) {
    lastTap = 0;
    stopSound();
    void playSound(prayerSound());
    return true;
  }
  lastTap = now;
  if (mine && bg.playing) pauseSound();
  else if (mine) resumeSound();
  else void playSound(prayerSound());
  return true;
}

/** Is Pray playing now? The same truth the mini-player bar shows. */
export function usePrayerOn() {
  const bg = useBgPlayer();
  return bg.id === "prayer" && bg.playing;
}

/** Stop prayer altogether. */
export function stopPrayer() {
  if (bgPlayerView().id === "prayer") stopSound();
}

/** Ask for the church's prayer music again (after an admin changes it). */
export function reloadPrayer() {
  window.dispatchEvent(new Event("porch-prayer"));
}

/** Loads the church's prayer music once for the whole app (and again when an admin changes it). Shows nothing. */
export function PrayerBed() {
  const user = useCurrentUser();
  const id = user?.id ?? "";
  const displayName = user?.displayName ?? "";
  const email = user?.primaryEmail ?? null;
  const imageUrl = user?.profileImageUrl ?? null;
  useEffect(() => {
    if (!id) return;
    let cancel = false;
    const load = () => {
      getPrayer({ data: { displayName, email, imageUrl } })
        .then((result) => {
          if (cancel) return;
          setInfo({
            loaded: true,
            church: result.church ?? "",
            audioUrl: result.audioUrl ?? null,
            kind: result.kind ?? "",
            name: result.name ?? "",
            oldYoutube: Boolean(result.oldYoutube),
            admin: Boolean(result.founder),
          });
        })
        .catch(() => undefined);
    };
    load();
    window.addEventListener("porch-prayer", load);
    return () => {
      cancel = true;
      window.removeEventListener("porch-prayer", load);
    };
  }, [id, displayName, email, imageUrl]);
  return null;
}
