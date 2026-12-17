// R5 (18 Dec 2026): Pray, on the shared data layer. One prayer player: Pray plays through the one
// background player (a real <audio>), so it keeps going when the member switches apps or locks the
// phone, and the mini-player bar shows and controls exactly that sound. It plays the church's chosen
// music (an uploaded file, or a link to a sound file); Porchbook's quiet prayer music when the church
// has chosen none, or when the church's music won't play.

import { useEffect } from "react";
import { createElement } from "react";
import { useData } from "@/lib/data/use-data";
import { refreshData } from "@/lib/data/store";
import { getPrayer } from "@/lib/porch/rhema";
import { bgPlayerView, pauseSound, playSound, resumeSound, stopSound, useBgPlayer } from "@/lib/porch/bg-player";
import { useMe } from "@/screens/porch/porch-data";

/** Porchbook's own quiet prayer music (loops without a join). */
export const PRAYER_QUIET = "/prayer-quiet.mp3";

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

const NONE: PrayerInfo = { loaded: false, church: "", audioUrl: null, kind: "", name: "", oldYoutube: false, admin: false };
const PRAYER = "tour:prayer";

/** What the player needs even outside a screen (the mini-player, a second tap). Follows the data layer. */
let current: PrayerInfo = NONE;
let lastTap = 0;

/** The church's prayer music, shared by every screen (admins get "Change prayer music" from it). */
export function usePrayerInfo(): PrayerInfo {
  const me = useMe();
  const state = useData(me.id ? `${PRAYER}:${me.id}` : null, () => getPrayer({ data: me.seed }), { phone: true, fresh: 5 * 60_000, what: "the prayer music" });
  const data = state.data;
  if (!data) return NONE;
  return {
    loaded: true,
    church: data.church ?? "",
    audioUrl: data.audioUrl ?? null,
    kind: data.kind ?? "",
    name: data.name ?? "",
    oldYoutube: Boolean(data.oldYoutube),
    admin: Boolean(data.founder),
  };
}

/** The sound Pray plays: the church's music, falling back to the quiet music if it won't play. */
export function prayerSound(info: PrayerInfo = current) {
  return {
    id: "prayer",
    src: info.audioUrl || PRAYER_QUIET,
    fallback: info.audioUrl ? PRAYER_QUIET : undefined,
    title: info.church ? `Praying · ${info.church}` : "Praying",
    artist: "Porchbook",
    loop: true,
  };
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
    return;
  }
  lastTap = now;
  if (mine && bg.playing) pauseSound();
  else if (mine) resumeSound();
  else void playSound(prayerSound());
}

/** Is Pray playing now? The same truth the mini-player bar shows. */
export function usePrayerOn() {
  const bg = useBgPlayer();
  return bg.id === "prayer" && bg.playing;
}

/** After an admin changes the prayer music. */
export function reloadPrayer() {
  void refreshData(PRAYER);
}

/**
 * Keeps the prayer music known for the whole app (the player needs it outside the Tour). If the music
 * changes while someone is praying, the new music carries on. Shows nothing.
 */
function PrayerKeeper() {
  const info = usePrayerInfo();
  useEffect(() => {
    if (!info.loaded) return;
    const changed = info.audioUrl !== current.audioUrl && current.loaded;
    current = info;
    const bg = bgPlayerView();
    if (changed && bg.id === "prayer") {
      const playing = bg.playing;
      stopSound();
      if (playing) void playSound(prayerSound(info));
    }
  }, [info]);
  return null;
}

export function PrayerBed() {
  const me = useMe();
  return me.id ? createElement(PrayerKeeper) : null;
}
