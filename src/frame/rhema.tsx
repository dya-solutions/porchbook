// R9 (22 Dec 2026): the Rhemaclip, rebuilt. The church's short clip (Manage → Settings → Rhemaclip)
// plays in a small round window over the porch when someone taps Rhemaclip in the post box. It loops
// between the clip's start and end with sound, shows a little clock over it, and the power button
// turns it off.
//
// - The clip comes from the shared data layer (`useRhema`, the same answer the post box uses).
// - Every timer is the shared clock (`every` / `after`), so nothing runs after it closes.
// - The player loads only when the clip is opened, and is let go a minute after it closes (at once in
//   Porchbook Lite), so it isn't using data all day.
// - On a phone it sits above the menu bar, never over it; on a computer, beside the page.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { after, every } from "@/lib/data/live";
import { carrySound } from "@/lib/porch/carry-sound";
import { isLite } from "@/lib/porch/lite";
import { useRhema } from "@/screens/porch/porch-data";

// ---- Opening the clip (the post box's Rhemaclip button calls playRhema) ----
let opened = { open: false, run: 0 };
const watchers = new Set<() => void>();
function tell(next: typeof opened) {
  opened = next;
  for (const watcher of watchers) watcher();
}
export function playRhema() {
  tell({ open: true, run: opened.run + 1 });
}
function closeRhema() {
  tell({ ...opened, open: false });
}
function useOpened() {
  return useSyncExternalStore(
    (watcher) => {
      watchers.add(watcher);
      return () => watchers.delete(watcher);
    },
    () => opened,
    () => opened,
  );
}

function useWide() {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia("(min-width: 1024px)");
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => false,
  );
}

function tellYoutube(frame: HTMLIFrameElement | null, func: string, args: unknown[] = []) {
  frame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
}

function playerState(info: unknown): number {
  if (typeof info === "number") return info;
  if (info && typeof info === "object" && "playerState" in info) {
    const value = (info as { playerState?: unknown }).playerState;
    if (typeof value === "number") return value;
  }
  return -1;
}

/** The clip's own messages from YouTube (it talks in JSON strings or objects). */
function readMessage(raw: unknown): { event?: string; info?: unknown } | null {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as { event?: string; info?: unknown };
    } catch {
      return null; // not YouTube's message
    }
  }
  return raw && typeof raw === "object" ? (raw as { event?: string; info?: unknown }) : null;
}

function useClock(on: boolean) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!on) return;
    setNow(new Date());
    return every("rhema:clock", 1000, () => setNow(new Date()), { hidden: 0 });
  }, [on]);
  return now;
}

function ClockFace({ now }: { now: Date }) {
  const seconds = now.getSeconds();
  const minutes = now.getMinutes();
  const hours = now.getHours() % 12;
  const dots = [1, 2, 4, 5, 7, 8, 10, 11].map((hour) => {
    const turn = (hour * Math.PI) / 6;
    return { hour, x: 50 + Math.sin(turn) * 40, y: 50 - Math.cos(turn) * 40 };
  });
  const hand = (length: number, deg: number, colour: string, width: number, from = 50) => (
    <line x1="50" y1={from} x2="50" y2={50 - length} stroke={colour} strokeWidth={width} strokeLinecap="round" transform={`rotate(${deg} 50 50)`} />
  );
  return (
    <svg viewBox="0 0 100 100" className="rh-clock" aria-hidden="true">
      {dots.map((dot) => (
        <circle key={dot.hour} cx={dot.x} cy={dot.y} r="1.5" fill="#fff" />
      ))}
      {[
        ["12", 50, 16],
        ["3", 86, 53],
        ["6", 50, 90],
        ["9", 14, 53],
      ].map(([label, x, y]) => (
        <text key={label} x={x} y={y} textAnchor="middle" fill="#fff" fontSize="8" fontWeight="700">
          {label}
        </text>
      ))}
      {hand(20, hours * 30 + minutes * 0.5, "var(--pb-accent)", 2.4)}
      {hand(32, minutes * 6 + seconds * 0.1, "var(--pb-main)", 1.6)}
      {hand(36, seconds * 6, "#fff", 0.9, 56)}
      <circle cx="50" cy="50" r="1.8" fill="#111" />
    </svg>
  );
}

function PowerMark() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path d="M12 3.2v6.2" fill="none" stroke="#39ff14" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M7.1 6.6a7 7 0 1 0 9.8 0" fill="none" stroke="#39ff14" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function RhemaStage() {
  const user = useCurrentUser();
  const clip = useRhema(user?.id ?? "", { displayName: user?.displayName ?? "", email: user?.primaryEmail ?? null, imageUrl: user?.profileImageUrl ?? null }).data;
  const videoId = clip?.videoId ?? null;
  const kind = clip?.kind ?? "youtube";
  const start = clip?.start ?? 0;
  const end = clip?.end ?? null;
  const { open: asked, run } = useOpened();
  const open = asked && Boolean(videoId);
  const youtube = kind === "youtube" || kind === "short";
  const wide = useWide();
  const frame = useRef<HTMLIFrameElement>(null);
  const now = useClock(open);

  // Keep the player a minute after closing (at once in Lite), then let it go.
  const [keep, setKeep] = useState(open);
  useEffect(() => {
    if (open) {
      setKeep(true);
      return;
    }
    return after("rhema:let-go", isLite() ? 0 : 60_000, () => setKeep(false));
  }, [open]);

  // The Porchbook app is told, so it can keep the sound going when minimised.
  useEffect(() => {
    const host = window as Window & { PorchApp?: { rhema?: (on: boolean) => void } };
    host.PorchApp?.rhema?.(open);
  }, [open]);

  // YouTube: loop between start and end on the video's own position; a real ending starts it over.
  useEffect(() => {
    if (!youtube || !open) return;
    let lastReport = 0; // when YouTube last said where it is
    const began = Date.now();
    let restarting = false;
    const stops: (() => void)[] = [];
    const play = () => {
      tellYoutube(frame.current, "playVideo");
      tellYoutube(frame.current, "unMute");
    };
    const restart = () => {
      if (restarting) return;
      restarting = true;
      stops.push(after("rhema:restarted", 600, () => (restarting = false)));
      tellYoutube(frame.current, "seekTo", [start, true]);
      play();
      stops.push(after("rhema:play-again", 280, play));
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const data = readMessage(event.data);
      if (!data?.event) return;
      if (data.event === "onReady") {
        tellYoutube(frame.current, "seekTo", [start, true]);
        play();
      }
      if (data.event === "onReady" || data.event === "initialDelivery") tellYoutube(frame.current, "addEventListener", ["onStateChange"]);
      if (data.event === "infoDelivery" && data.info && typeof data.info === "object" && "currentTime" in data.info) {
        const current = (data.info as { currentTime?: unknown }).currentTime;
        if (typeof current === "number") {
          lastReport = Date.now();
          if (end && end > start && current >= end - 0.25) restart();
        }
      }
      if (data.event === "onStateChange" && playerState(data.info) === 0) restart();
    };
    const listen = () => {
      frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: "rhema-player" }), "*");
      tellYoutube(frame.current, "getCurrentTime");
      // Backup only: if YouTube stops saying where it is for a while past the clip's end, start over.
      const quiet = Date.now() - (lastReport || began);
      if (end && end > start && quiet > (lastReport ? 4000 : (end - start + 3) * 1000)) {
        lastReport = Date.now();
        restart();
      }
    };
    window.addEventListener("message", onMessage);
    listen();
    stops.push(every("rhema:listen", 500, listen, { hidden: 2000 }));
    return () => {
      window.removeEventListener("message", onMessage);
      for (const stop of stops) stop();
    };
  }, [open, youtube, start, end, run]);

  // Start (or stop) the sound when it opens or closes, and share the speaker with Prayer music.
  useEffect(() => {
    if (!videoId || !youtube) return;
    const go = () => {
      if (open) {
        tellYoutube(frame.current, "seekTo", [start, true]);
        tellYoutube(frame.current, "playVideo");
        tellYoutube(frame.current, "unMute");
      } else {
        tellYoutube(frame.current, "mute");
        tellYoutube(frame.current, "pauseVideo");
      }
    };
    go();
    const again = after("rhema:settle", 350, go);
    if (!open) return again;
    let yielded = false;
    const release = carrySound({
      title: "RhemaClip",
      play: () => {
        yielded = false;
        tellYoutube(frame.current, "playVideo");
        tellYoutube(frame.current, "unMute");
      },
      pause: () => {
        yielded = true;
        tellYoutube(frame.current, "pauseVideo");
      },
    });
    const onHide = () => {
      if (yielded) return;
      tellYoutube(frame.current, "playVideo");
      tellYoutube(frame.current, "unMute");
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      again();
      document.removeEventListener("visibilitychange", onHide);
      release();
    };
  }, [open, videoId, start, run, youtube]);

  if (!videoId || !keep) return null;

  const query = new URLSearchParams({ enablejsapi: "1", autoplay: "1", mute: "1", playsinline: "1", rel: "0", loop: "1", controls: "0", playlist: videoId });
  if (start > 0) query.set("start", String(start));
  const src =
    kind === "tiktok"
      ? `https://www.tiktok.com/player/v1/${videoId}?autoplay=1&loop=1&controls=0&progress_bar=0&play_button=0&volume_control=0&fullscreen_button=0&description=0&music_info=0&rel=0`
      : kind === "instagram"
        ? `https://www.instagram.com/${videoId}/embed`
        : `https://www.youtube-nocookie.com/embed/${videoId}?${query.toString()}`;

  return (
    <div className={`rh-stage${open ? (wide ? " is-open is-wide" : " is-open") : " is-parked"}`} aria-hidden={open ? undefined : true}>
      {open ? (
        <button type="button" className="rh-off" aria-label="Turn off the Rhemaclip" onClick={closeRhema}>
          <PowerMark />
        </button>
      ) : null}
      <div className="rh-round">
        <iframe key={src} ref={frame} id="rhema-player" title="Rhemaclip" src={src} className={`rh-video is-${kind}`} allow="autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" />
        {open ? <ClockFace now={now} /> : null}
      </div>
    </div>
  );
}
