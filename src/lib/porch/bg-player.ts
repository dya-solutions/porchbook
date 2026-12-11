import { useSyncExternalStore } from "react";
import { holdRadio, releaseRadio } from "@/lib/porch/fm-player";

/**
 * The one background player (10 Dec 2026). A real <audio> element that lives outside React,
 * so sound keeps going while the member moves between screens, switches apps or locks the
 * phone (Android fully; iPhone as far as Safari allows). It puts the sound on the lock screen
 * and notification (Media Session) with Play/Pause and Stop.
 *
 * Prayer uses it now; the Radio (Stage 9) is meant to use it too: call playSound() with its own
 * id, title and src. Only one sound plays at a time.
 */
export type BgSound = {
  /** Who owns the sound, e.g. "prayer" or "radio". */
  id: string;
  src: string;
  title: string;
  artist: string;
  loop?: boolean;
  /** 11 Dec 2026: played instead if src won't play (e.g. a church's link stopped working). */
  fallback?: string;
  /** Told when src couldn't be played (and the fallback, if any, took over). */
  onError?: () => void;
  /** Called when the sound stops for good (Stop in the app, on the lock screen, or the end). */
  onStop?: () => void;
};

export type BgView = { id: string; title: string; artist: string; playing: boolean };

const NONE: BgView = { id: "", title: "", artist: "", playing: false };
let view: BgView = NONE;
let current: BgSound | null = null;
let audio: HTMLAudioElement | null = null;
const listeners = new Set<() => void>();

function set(next: BgView) {
  view = next;
  listeners.forEach((listener) => listener());
}

function element() {
  if (audio) return audio;
  audio = document.createElement("audio");
  audio.id = "pb-bg-player";
  audio.preload = "auto";
  audio.setAttribute("playsinline", "");
  audio.setAttribute("aria-hidden", "true");
  audio.style.display = "none";
  document.body.appendChild(audio);
  // Keep our picture of it true, whoever paused or played it (headphones out, a call, the lock screen).
  audio.addEventListener("play", () => current && set({ ...view, playing: true }));
  audio.addEventListener("playing", () => current && !view.playing && set({ ...view, playing: true }));
  audio.addEventListener("pause", () => current && set({ ...view, playing: false }));
  // 11 Dec 2026: a sound that can't be played: the fallback takes over, or the bar shows Paused.
  audio.addEventListener("error", () => {
    if (!current || !audio || !audio.getAttribute("src")) return;
    const sound = current;
    sound.onError?.();
    if (sound.fallback && !audio.src.endsWith(sound.fallback)) {
      audio.src = sound.fallback;
      void audio.play().catch(() => set({ ...view, playing: false }));
      return;
    }
    set({ ...view, playing: false });
  });
  audio.addEventListener("ended", () => {
    if (!audio?.loop) stopSound();
  });
  return audio;
}

function session() {
  return typeof navigator !== "undefined" && "mediaSession" in navigator ? navigator.mediaSession : null;
}

function claimLockScreen(sound: BgSound) {
  const media = session();
  if (!media) return;
  try {
    media.metadata = new MediaMetadata({
      title: sound.title,
      artist: sound.artist,
      artwork: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
    });
    media.setActionHandler("play", () => resumeSound());
    media.setActionHandler("pause", () => pauseSound());
    media.setActionHandler("stop", () => stopSound());
    // No skipping in a prayer: hide those buttons where the phone allows.
    for (const action of ["previoustrack", "nexttrack", "seekbackward", "seekforward"] as const) {
      try {
        media.setActionHandler(action, null);
      } catch {
        /* not offered on this phone */
      }
    }
  } catch {
    /* this browser has no lock-screen controls */
  }
}

function releaseLockScreen() {
  const media = session();
  if (!media) return;
  try {
    media.playbackState = "none";
    media.metadata = null;
    for (const action of ["play", "pause", "stop"] as const) media.setActionHandler(action, null);
  } catch {
    /* already released */
  }
}

/** Start a sound (or carry on, if this same sound is already loaded). Must follow a tap the first time. */
export function playSound(sound: BgSound) {
  const node = element();
  if (current && current.id !== sound.id) {
    const before = current;
    current = null;
    before.onStop?.();
  }
  const same = current?.id === sound.id && node.src.endsWith(sound.src);
  current = sound;
  if (!same) {
    node.src = sound.src;
    node.currentTime = 0;
  }
  node.loop = Boolean(sound.loop);
  holdRadio("bg-player");
  claimLockScreen(sound);
  set({ id: sound.id, title: sound.title, artist: sound.artist, playing: true });
  const media = session();
  if (media) media.playbackState = "playing";
  return node.play().catch(() => {
    set({ ...view, playing: false });
    if (media) media.playbackState = "paused";
  });
}

export function pauseSound() {
  if (!current || !audio) return;
  audio.pause();
  set({ ...view, playing: false });
  const media = session();
  if (media) media.playbackState = "paused";
}

export function resumeSound() {
  if (!current || !audio) return;
  set({ ...view, playing: true });
  const media = session();
  if (media) media.playbackState = "playing";
  void audio.play().catch(() => set({ ...view, playing: false }));
}

/** Stop cleanly: silence, rewind, drop the lock-screen controls, tell the owner. */
export function stopSound() {
  const before = current;
  current = null;
  if (audio) {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }
  releaseLockScreen();
  releaseRadio("bg-player");
  set(NONE);
  before?.onStop?.();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** What the background player is doing now (for the mini-player and the owner's own buttons). */
export function useBgPlayer() {
  return useSyncExternalStore(subscribe, () => view, () => NONE);
}

export function bgPlayerView() {
  return view;
}
