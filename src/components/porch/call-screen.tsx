// The call screens (8 Dec 2026 redesign, BRAND.md + design-reference/Call.dc.html): calm and familiar,
// like the phone's own calls, in Porchbook's olive with the church accent for main actions.
//   - Calling / Ringing / Incoming / In a call / Video / Call ended / Can't reach / Allow your microphone
//   - an incoming call shows as a banner at the top first while you're busy elsewhere in the app
//   - a shrunk call keeps a slim bar at the top; coming back to Porchbook opens the call again
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "@tanstack/react-router";
import { listPeople } from "@/lib/porch/api";
import {
  acceptCall,
  askLine,
  cameraCall,
  canChooseEarpiece,
  cancelRinging,
  clearEnded,
  declineCall,
  dismissBlocked,
  flipCamera,
  hangUp,
  muteCall,
  speakerCall,
  useLine,
  type LineView,
} from "@/lib/porch/line-call";
import { startTone, stopTone } from "@/components/porch/bits";
import { CallIcon } from "@/components/porch/call-icons";
import { PbAvatar } from "@/components/porch/pb-shell";
import "./call-screen.css";

/* ---------------- Small shared state: shrunk call, banner or full screen ---------------- */

const watchers = new Set<() => void>();
const tell = () => watchers.forEach((fn) => fn());
const subscribe = (fn: () => void) => {
  watchers.add(fn);
  return () => {
    watchers.delete(fn);
  };
};
let minimized = false;
let bannerKey = ""; // the incoming call (by key) that shows as a banner rather than full screen
let answeringFromAlert = false;
let lastCallKey = ""; // the call this screen last set up (banner or full screen)

export function openCallCard() {
  minimized = false;
  bannerKey = "";
  tell();
}
function shrinkCall() {
  minimized = true;
  tell();
}
/** The Calls page was opened from a call alert: show that call full screen straight away. */
export function answeringFromNotification() {
  answeringFromAlert = true;
}
export function useCallMinimized() {
  return useSyncExternalStore(subscribe, () => minimized, () => false);
}
const useBannerKey = () => useSyncExternalStore(subscribe, () => bannerKey, () => "");

if (typeof window !== "undefined") {
  // Back in Porchbook (after locking the phone or switching apps): straight back into the call.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && (minimized || bannerKey)) {
      minimized = false;
      bannerKey = "";
      tell();
    }
  });
}

/* ---------------- Names and photos of the people in my church ---------------- */

const people: Record<string, { name: string; image: string | null }> = {};
let peopleAsked = false;
const peopleWatchers = new Set<() => void>();
function askPeople() {
  if (peopleAsked) return;
  peopleAsked = true;
  listPeople({ data: {} })
    .then((result) => {
      for (const person of result.people) people[person.userId] = { name: person.displayName, image: person.imageUrl ?? null };
      peopleWatchers.forEach((fn) => fn());
    })
    .catch(() => {
      peopleAsked = false;
    });
}
export function usePerson(id: string, fallback: string) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((n) => n + 1);
    peopleWatchers.add(fn);
    if (id) askPeople();
    return () => {
      peopleWatchers.delete(fn);
    };
  }, [id]);
  const found = id ? people[id] : undefined;
  return { name: found?.name || fallback || "Someone", image: found?.image ?? null };
}
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/* ---------------- Time ---------------- */

export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
}
function useClock(since: number) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!since) return;
    const timer = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, [since]);
  return since ? clock((Date.now() - since) / 1000) : "";
}

/* ---------------- Video ---------------- */

function Stream({ stream, muted, className, mirror }: { stream: MediaStream | null; muted?: boolean; className: string; mirror?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.srcObject = stream;
    if (stream) void node.play().catch(() => undefined);
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} className={`${className}${mirror ? " is-mirror" : ""}`} />;
}

/** Is a live picture coming in on this stream (their camera is on)? */
function useHasVideo(stream: MediaStream | null) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!stream) return;
    const bump = () => setTick((n) => n + 1);
    const hook = (track: MediaStreamTrack) => {
      track.addEventListener("mute", bump);
      track.addEventListener("unmute", bump);
      track.addEventListener("ended", bump);
    };
    stream.getVideoTracks().forEach(hook);
    const added = (event: MediaStreamTrackEvent) => {
      hook(event.track);
      bump();
    };
    stream.addEventListener("addtrack", added);
    const timer = window.setInterval(bump, 1500);
    return () => {
      stream.removeEventListener("addtrack", added);
      window.clearInterval(timer);
    };
  }, [stream]);
  return Boolean(stream?.getVideoTracks().some((track) => track.readyState === "live" && !track.muted));
}

/* ---------------- Pieces ---------------- */

function Key({ icon, label, onClick, tone = "", pressed }: { icon: string; label: string; onClick: () => void; tone?: "" | "end" | "answer" | "on"; pressed?: boolean }) {
  return (
    <div className="cs-keywrap">
      <button type="button" className={`cs-key${tone ? ` is-${tone}` : ""}`} aria-label={label} aria-pressed={pressed} onClick={onClick}>
        <CallIcon name={icon} size={tone === "end" || tone === "answer" ? 30 : 26} />
      </button>
      <span className="cs-keylabel">{label}</span>
    </div>
  );
}

function Face({ id, name, image, size, rings }: { id: string; name: string; image: string | null; size: number; rings?: boolean }) {
  return (
    <span className={`cs-face${rings ? " is-ringing" : ""}`}>
      <PbAvatar id={id} name={name} imageUrl={image} size={size} />
    </span>
  );
}

const ENDED_LINE: Record<string, (first: string) => string> = {
  declined: (first) => `${first} can't take your call right now.`,
  busy: (first) => `${first} is on another call.`,
  dnd: (first) => `${first} has Do not disturb on.`,
  unavailable: (first) => `${first} isn't available right now.`,
  "connection-failed": (first) => `${first} isn't available right now.`,
  "no-answer": (first) => `${first} didn't answer.`,
  "connection-lost": () => "The call dropped.",
  "signaling-lost": () => "The call dropped.",
  "security-check-failed": () => "The call stopped to keep it safe.",
  error: () => "The call couldn't start.",
  "not-allowed": () => "You can only call people in your own church.",
};
/** Endings that just close after "Call ended" for two seconds. */
const QUIET_END = new Set(["hangup", "remote-hangup", "missed"]);

/* ---------------- The full-screen call ---------------- */

type Ended = NonNullable<LineView["ended"]>;

export function CallScreen() {
  const line = useLine();
  const small = useCallMinimized();
  const banner = useBannerKey();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const call = line.call;
  const dialing = line.dialing;
  const ended = line.ended;
  const key = call ? `${call.peerId}:${call.startedAt}` : "";

  // A new incoming call: full screen on the Calls page, when opened from a call alert or when
  // Porchbook wasn't on screen; otherwise a banner at the top first.
  // (Remembered app-wide: each page has its own frame, so this screen is rebuilt when you move on.)
  useEffect(() => {
    if (!key || key === lastCallKey) return;
    lastCallKey = key;
    minimized = false;
    const onCallsPage = typeof location !== "undefined" && location.pathname.startsWith("/calls");
    bannerKey = call?.incoming && !onCallsPage && !answeringFromAlert && document.visibilityState === "visible" ? key : "";
    answeringFromAlert = false;
    tell();
  }, [key]);

  // "Call ended · 4:32" and "Missed call" close by themselves after two seconds.
  useEffect(() => {
    if (!ended || !QUIET_END.has(ended.reason)) return;
    const timer = window.setTimeout(clearEnded, 2000);
    return () => window.clearTimeout(timer);
  }, [ended]);

  // Ring sounds: a gentle ring while someone calls you, and a ringback while their phone rings.
  const incoming = Boolean(call?.incoming);
  const ringback = Boolean(call && !call.incoming && !call.connectedAt && call.ringing);
  useEffect(() => {
    if (incoming) {
      startTone("in");
      navigator.vibrate?.([400, 300, 400, 300, 400]);
    } else if (ringback) startTone("out");
    else return;
    return () => {
      stopTone();
      navigator.vibrate?.(0);
    };
  }, [incoming, ringback]);

  // While a call goes on: the phone's own controls (lock screen, notification) show it, and a video
  // call keeps the screen awake.
  const connected = Boolean(call?.connectedAt);
  const who = usePerson(call?.peerId ?? dialing?.peerId ?? ended?.peerId ?? "", call?.name ?? dialing?.name ?? ended?.name ?? "");
  useEffect(() => {
    if (!connected || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: who.name, artist: "Porchbook call", artwork: [{ src: "/icon-512.png?v=6", sizes: "512x512", type: "image/png" }] });
      navigator.mediaSession.playbackState = "playing";
      for (const [action, run] of [
        ["hangup", hangUp],
        ["togglemicrophone", () => line.call && muteCall(!line.call.muted)],
      ] as const) {
        try {
          navigator.mediaSession.setActionHandler(action as MediaSessionAction, run);
        } catch {
          /* this phone doesn't offer that button */
        }
      }
    } catch {
      /* not offered here */
    }
    return () => {
      try {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = "none";
      } catch {
        /* fine */
      }
    };
  }, [connected, who.name]);
  const videoOn = Boolean(call?.video && connected);
  useEffect(() => {
    if (!videoOn || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const take = () => {
      if (document.visibilityState !== "visible") return;
      void navigator.wakeLock
        .request("screen")
        .then((got) => {
          lock = got;
        })
        .catch(() => undefined);
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      document.removeEventListener("visibilitychange", take);
      void lock?.release().catch(() => undefined);
    };
  }, [videoOn]);

  if (!mounted) return null;
  let screen = null;
  if (line.blocked && call) screen = <Allow kind={line.blocked} onClose={dismissBlocked} onRetry={() => (dismissBlocked(), cameraCall(false))} />;
  else if (call && !small && !(call.incoming && banner === key)) screen = call.connectedAt && call.video ? <VideoCall call={call} who={who} /> : <VoiceCall call={call} who={who} />;
  else if (!call && dialing) screen = <Dialing dialing={dialing} who={who} />;
  else if (!call && ended) screen = ended.reason === "no-permission" ? <Allow kind={ended.video ? "camera" : "mic"} onClose={clearEnded} onRetry={ended.outgoing ? () => retry(ended) : undefined} /> : <EndedScreen ended={ended} who={who} />;
  const bar = call && (small || (call.incoming && banner === key)) ? <TopBanner call={call} who={who} /> : null;
  if (!screen && !bar) return null;
  return createPortal(
    <>
      {screen}
      {bar}
    </>,
    document.body,
  );
}

function retry(ended: Ended) {
  clearEnded();
  askLine(ended.peerId, ended.video, ended.name);
}

function Shell({ state, children, video }: { state: string; children: React.ReactNode; video?: boolean }) {
  return (
    <div className={`cs-screen${video ? " is-video" : ""}`} role="dialog" aria-modal="true" aria-label="Porchbook call" data-call-state={state}>
      {children}
    </div>
  );
}

function Kind({ video }: { video: boolean }) {
  return (
    <p className="cs-kind">
      <CallIcon name="lock" size={14} />
      Porchbook {video ? "video" : "voice"} call
    </p>
  );
}

/** Calling someone, before the line has opened. */
function Dialing({ dialing, who }: { dialing: NonNullable<LineView["dialing"]>; who: { name: string; image: string | null } }) {
  return (
    <Shell state="calling">
      <div className="cs-top" />
      <Kind video={dialing.video} />
      <div className="cs-middle">
        <Face id={dialing.peerId} name={who.name} image={who.image} size={136} rings />
        <h1 className="cs-name">{who.name}</h1>
        <p className="cs-status">Calling…</p>
      </div>
      <div className="cs-keys is-one">
        <Key icon="hangup" label="End call" tone="end" onClick={cancelRinging} />
      </div>
    </Shell>
  );
}

type Call = NonNullable<LineView["call"]>;

function VoiceCall({ call, who }: { call: Call; who: { name: string; image: string | null } }) {
  const time = useClock(call.connectedAt);
  const earpiece = canChooseEarpiece();
  const state = call.incoming ? "incoming" : call.connectedAt ? "connected" : call.ringing ? "ringing" : "calling";
  const status = call.incoming ? "" : call.connectedAt ? time : call.status === "Connecting…" || call.status === "Reconnecting…" ? call.status : call.ringing ? "Ringing…" : "Calling…";
  return (
    <Shell state={state}>
      <div className="cs-top">
        {!call.incoming ? (
          <button type="button" className="cs-round" aria-label="Shrink the call and keep using Porchbook" onClick={shrinkCall}>
            <CallIcon name="down" size={22} />
          </button>
        ) : null}
      </div>
      <Kind video={call.video} />
      <div className="cs-middle">
        <Face id={call.peerId} name={who.name} image={who.image} size={136} rings={call.incoming || !call.connectedAt} />
        <h1 className="cs-name">{who.name}</h1>
        {status ? <p className={`cs-status${call.connectedAt ? " is-time" : ""}`}>{status}</p> : null}
        {call.weak ? <Weak /> : null}
      </div>
      {call.incoming ? (
        <div className="cs-keys is-two">
          <Key icon="hangup" label="Decline" tone="end" onClick={declineCall} />
          <Key icon={call.video ? "video" : "phone"} label="Answer" tone="answer" onClick={acceptCall} />
        </div>
      ) : call.connectedAt ? (
        <div className="cs-keys">
          <Key icon={call.muted ? "micOff" : "mic"} label={call.muted ? "Unmute" : "Mute"} tone={call.muted ? "on" : ""} pressed={call.muted} onClick={() => muteCall(!call.muted)} />
          {earpiece ? <Key icon="speaker" label="Speaker" tone={call.speaker ? "on" : ""} pressed={call.speaker} onClick={() => speakerCall(!call.speaker)} /> : null}
          <Key icon="video" label="Video on" onClick={() => cameraCall(false)} />
          <Key icon="hangup" label="End call" tone="end" onClick={hangUp} />
        </div>
      ) : (
        <div className="cs-keys is-one">
          <Key icon="hangup" label="End call" tone="end" onClick={hangUp} />
        </div>
      )}
    </Shell>
  );
}

function Weak() {
  return (
    <p className="cs-weak" role="status">
      <CallIcon name="signal" size={14} />
      Connection is weak
    </p>
  );
}

/** A video call: them full screen, me in a small box you can move to any corner. */
function VideoCall({ call, who }: { call: Call; who: { name: string; image: string | null } }) {
  const time = useClock(call.connectedAt);
  const theirs = useHasVideo(call.remote);
  const [shown, setShown] = useState(true);
  const fade = useRef(0);
  const wake = () => {
    setShown(true);
    window.clearTimeout(fade.current);
    fade.current = window.setTimeout(() => setShown(false), 4000);
  };
  useEffect(() => {
    wake();
    return () => window.clearTimeout(fade.current);
  }, []);
  const [corner, setCorner] = useState<"tr" | "tl" | "br" | "bl">("tr");
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const down = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const box = event.currentTarget.getBoundingClientRect();
    start.current = { px: event.clientX, py: event.clientY, x: box.left, y: box.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    const from = start.current;
    if (!from) return;
    setDrag({ x: from.x + event.clientX - from.px, y: from.y + event.clientY - from.py });
  };
  const up = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    start.current = null;
    if (!drag) return;
    const box = event.currentTarget.getBoundingClientRect();
    const right = box.left + box.width / 2 > window.innerWidth / 2;
    const bottom = box.top + box.height / 2 > window.innerHeight / 2;
    setCorner(`${bottom ? "b" : "t"}${right ? "r" : "l"}` as typeof corner);
    setDrag(null);
  };
  const mine = call.local && !call.cameraOff;
  return (
    <Shell state="connected" video>
      <div className="cs-stage" onClick={() => (shown ? setShown(false) : wake())}>
        {theirs ? (
          <Stream stream={call.remote} muted className="cs-remote" />
        ) : (
          <div className="cs-nocam">
            <Face id={call.peerId} name={who.name} image={who.image} size={120} />
            <p>{firstName(who.name)}&apos;s camera is off</p>
          </div>
        )}
        {mine ? (
          <div
            className={`cs-mine at-${corner}${shown ? " is-raised" : ""}`}
            style={drag ? { left: drag.x, top: drag.y, right: "auto", bottom: "auto", transition: "none" } : undefined}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onClick={(event) => event.stopPropagation()}
          >
            <Stream stream={call.local} muted className="cs-mine-video" mirror={call.facing === "user"} />
          </div>
        ) : null}
        <div className={`cs-vtop${shown ? "" : " is-hidden"}`}>
          <button
            type="button"
            className="cs-round"
            aria-label="Shrink the call and keep using Porchbook"
            onClick={(event) => {
              event.stopPropagation();
              shrinkCall();
            }}
          >
            <CallIcon name="down" size={22} />
          </button>
          <div className="cs-vwho">
            <p className="cs-vname">{who.name}</p>
            <p className="cs-vtime">{time}</p>
          </div>
        </div>
        {call.weak ? (
          <div className="cs-vweak">
            <Weak />
          </div>
        ) : null}
        <div className={`cs-vkeys${shown ? "" : " is-hidden"}`} onClick={(event) => event.stopPropagation()}>
          <Key icon={call.muted ? "micOff" : "mic"} label={call.muted ? "Unmute" : "Mute"} tone={call.muted ? "on" : ""} pressed={call.muted} onClick={() => (muteCall(!call.muted), wake())} />
          {call.canFlip ? <Key icon="flip" label="Flip" onClick={() => (void flipCamera(), wake())} /> : null}
          <Key icon={call.cameraOff ? "video" : "videoOff"} label={call.cameraOff ? "Video on" : "Video off"} tone={call.cameraOff ? "on" : ""} pressed={call.cameraOff} onClick={() => (cameraCall(!call.cameraOff), wake())} />
          <Key icon="hangup" label="End call" tone="end" onClick={hangUp} />
        </div>
      </div>
    </Shell>
  );
}

/** "Call ended · 4:32" for two seconds, or a gentle line when the call didn't go through. */
function EndedScreen({ ended, who }: { ended: Ended; who: { name: string; image: string | null } }) {
  const navigate = useNavigate();
  const quiet = QUIET_END.has(ended.reason);
  const first = firstName(who.name);
  const text = quiet ? (ended.seconds > 0 ? `Call ended · ${clock(ended.seconds)}` : ended.outgoing ? "Call ended" : "Missed call") : (ENDED_LINE[ended.reason] ?? ENDED_LINE.unavailable)(first);
  const canRetry = !quiet && ended.reason !== "not-allowed";
  return (
    <Shell state={quiet ? "ended" : "unreachable"}>
      <div className="cs-top">
        {!quiet ? (
          <button type="button" className="cs-round" aria-label="Close" onClick={clearEnded}>
            <CallIcon name="close" size={20} />
          </button>
        ) : null}
      </div>
      <Kind video={ended.video} />
      <div className="cs-middle">
        <Face id={ended.peerId} name={who.name} image={who.image} size={136} />
        <h1 className="cs-name">{who.name}</h1>
        <p className="cs-status is-gentle" role="status">
          {text}
        </p>
      </div>
      {canRetry ? (
        <div className="cs-after">
          <button type="button" className="cs-btn is-main" onClick={() => retry(ended)}>
            <CallIcon name={ended.video ? "video" : "phone"} size={20} />
            Try again
          </button>
          <button
            type="button"
            className="cs-btn"
            onClick={() => {
              clearEnded();
              void navigate({ to: "/messages/$userId", params: { userId: ended.peerId } });
            }}
          >
            <CallIcon name="message" size={20} />
            Send a message
          </button>
        </div>
      ) : !quiet ? (
        <div className="cs-after">
          <button type="button" className="cs-btn" onClick={clearEnded}>
            Close
          </button>
        </div>
      ) : (
        <div className="cs-after" />
      )}
    </Shell>
  );
}

/** The microphone or camera was blocked: how to allow it, on Android and on iPhone. */
function Allow({ kind, onClose, onRetry }: { kind: "mic" | "camera"; onClose: () => void; onRetry?: () => void }) {
  const what = kind === "camera" ? "camera" : "microphone";
  const Both = kind === "camera" ? "Camera" : "Microphone";
  return (
    <div className="cs-screen is-allow" role="dialog" aria-modal="true" aria-label={`Allow your ${what}`} data-call-state="blocked">
      <div className="cs-allow pb">
        <span className="cs-allow-icon">
          <CallIcon name={kind === "camera" ? "video" : "mic"} size={28} />
        </span>
        <h2 className="pb-ttl cs-allow-title">Allow your {what}</h2>
        <p className="cs-allow-text">
          Porchbook needs your {what} for {kind === "camera" ? "video calls" : "calls"}. Your phone was told not to allow it, so it won&apos;t ask again until you change that.
        </p>
        <div className="cs-allow-how">
          <p className="cs-allow-phone">On Android</p>
          <ol>
            <li>Tap the small icon to the left of the web address (or ⋮, then the ⓘ).</li>
            <li>Tap Permissions, then {Both}.</li>
            <li>Choose Allow, then come back here.</li>
          </ol>
          <p className="cs-allow-phone">On iPhone</p>
          <ol>
            <li>Tap aA at the left of the web address.</li>
            <li>Tap Website Settings, then {Both}.</li>
            <li>Choose Allow, then come back here.</li>
          </ol>
          <p className="cs-allow-note">In the Porchbook app on Android: Settings, Apps, Porchbook, Permissions, {Both}, Allow.</p>
        </div>
        <div className="cs-allow-keys">
          {onRetry ? (
            <button type="button" className="cs-btn is-main" onClick={onRetry}>
              Try again
            </button>
          ) : null}
          <button type="button" className="cs-btn is-plain" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/** At the top of the screen: an incoming call while you're busy, or a call you shrunk. */
function TopBanner({ call, who }: { call: Call; who: { name: string; image: string | null } }) {
  const time = useClock(call.connectedAt);
  // The shrunk call's bar sits at the very top: move the app down so it covers nothing (the same
  // room the radio strip uses; the radio is on hold).
  const strip = !call.incoming;
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!strip) return;
    const root = document.documentElement;
    const fit = () => root.style.setProperty("--radio-strip", `${barRef.current?.offsetHeight ?? 50}px`);
    root.classList.add("radio-on");
    fit();
    window.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("resize", fit);
      root.classList.remove("radio-on");
      root.style.removeProperty("--radio-strip");
    };
  }, [strip]);
  if (call.incoming) {
    return (
      <div className="cs-banner pb" role="alertdialog" aria-label={`${who.name} is calling`} data-call-state="incoming-banner">
        <button type="button" className="cs-banner-open" onClick={openCallCard} aria-label="Open the call">
          <PbAvatar id={call.peerId} name={who.name} imageUrl={who.image} size={44} />
          <span className="cs-banner-text">
            <b>{who.name}</b>
            <span>Porchbook {call.video ? "video" : "voice"} call</span>
          </span>
        </button>
        <button type="button" className="cs-mini is-end" aria-label="Decline" onClick={declineCall}>
          <CallIcon name="hangup" size={22} />
        </button>
        <button type="button" className="cs-mini is-answer" aria-label="Answer" onClick={() => (openCallCard(), acceptCall())}>
          <CallIcon name={call.video ? "video" : "phone"} size={20} />
        </button>
      </div>
    );
  }
  return (
    <div ref={barRef} className="cs-strip" role="region" aria-label="Call in progress" data-call-state="shrunk">
      <button type="button" className="cs-strip-open" onClick={openCallCard} aria-label="Back to the call">
        <span className="cs-strip-dot" />
        <b>{who.name}</b>
        <span>{call.connectedAt ? time : call.ringing ? "Ringing…" : "Calling…"} · Tap to return</span>
      </button>
      <button type="button" className="cs-strip-key" aria-label={call.muted ? "Unmute" : "Mute"} aria-pressed={call.muted} onClick={() => muteCall(!call.muted)}>
        <CallIcon name={call.muted ? "micOff" : "mic"} size={18} />
      </button>
      <button type="button" className="cs-strip-key is-end" aria-label="End call" onClick={hangUp}>
        <CallIcon name="hangup" size={18} />
      </button>
    </div>
  );
}
