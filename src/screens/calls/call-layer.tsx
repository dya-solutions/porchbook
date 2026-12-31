// R7 (18 Dec 2026): the call screens for the new calls, written fresh from the calls redesign
// (BRAND.md, design-reference/Call.dc.html): calm and familiar, like the phone's own calls, in
// Porchbook's olive; Answer is green and End/Decline red everywhere.
//   - Calling / Ringing / Incoming / In a call / Video / Call ended / Can't reach / Allow your microphone
//   - an incoming call shows as a banner at the top while you're busy elsewhere in Porchbook
//   - a shrunk call keeps a slim olive bar at the top; coming back to Porchbook opens the call again
// It sits above every page (the frame shows it) and only reads the new calls (lib/calls/engine.ts).
import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDown, Lock, MessageCircle, Mic, MicOff, Phone, SignalLow, SwitchCamera, Video, VideoOff, Volume2, X } from "lucide-react";
import { after, every } from "@/lib/data/live";
import { reportProblem } from "@/lib/data/problems";
import {
  answer,
  camera,
  canChooseEarpiece,
  clearEnded,
  decline,
  dismissBlocked,
  flip,
  hangUp,
  mute,
  showFull,
  shrink,
  speaker,
  startCall,
  useCalls,
  type Call,
  type Ended,
} from "@/lib/calls/engine";
import { startTone, stopTone } from "@/lib/calls/tones";
import { Face } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { usePeople } from "@/screens/people/people-data";

type Who = { name: string; image: string | null };

/** "4:32", or "1:02:09" for a long call. */
export function callClock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
}

/** The call timer, ticking on the shared clock while it shows. */
function useCallClock(since: number) {
  const id = useId();
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!since) return;
    return every(`calls:clock:${id}`, 1000, () => setTick((n) => n + 1), { hidden: 0 });
  }, [since, id]);
  return since ? callClock((Date.now() - since) / 1000) : "";
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** Their name and photo from People (the call itself only carries the name). */
function useWho(peerId: string, fallback: string): Who {
  const me = useMe();
  // Only asked during a call (this layer sits on every page).
  const people = usePeople(peerId ? me.id : "", me.seed);
  const found = people.data?.find((p) => p.userId === peerId);
  return { name: found?.displayName || fallback || "Someone", image: found?.imageUrl ?? null };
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
  "not-allowed": () => "You can call people in your own church, and connections once you've both sent a message (video only if both allow it).",
};
/** Endings that just close by themselves after two seconds. */
const QUIET_END = new Set(["hangup", "remote-hangup", "missed"]);

// ---------------- The layer ----------------

export function CallLayer() {
  const view = useCalls();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const call = view.call;
  const ended = view.ended;
  const who = useWho(call?.peerId ?? ended?.peerId ?? "", call?.name ?? ended?.name ?? "");

  // "Call ended · 4:32" and "Missed call" close by themselves after two seconds.
  useEffect(() => {
    if (!ended || !QUIET_END.has(ended.reason)) return;
    return after("calls:ended-close", 2000, clearEnded);
  }, [ended]);

  // A gentle ring while someone calls you; a ringback while their phone rings.
  const ringIn = Boolean(call?.incoming);
  const ringOut = Boolean(call && !call.incoming && call.status === "ringing");
  useEffect(() => {
    if (ringIn) startTone("in");
    else if (ringOut) startTone("out");
    else return;
    return stopTone;
  }, [ringIn, ringOut]);

  // While a call goes on, the phone's own controls (lock screen, notification) show it.
  const connected = Boolean(call?.connectedAt);
  const muted = useRef(false);
  muted.current = Boolean(call?.muted);
  useEffect(() => {
    if (!connected || !("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    try {
      session.metadata = new MediaMetadata({ title: who.name, artist: "Porchbook call", artwork: [{ src: "/icon-512.png?v=6", sizes: "512x512", type: "image/png" }] });
      session.playbackState = "playing";
    } catch (error) {
      reportProblem("calls:media-session", error);
    }
    for (const [action, run] of [
      ["hangup", hangUp],
      ["togglemicrophone", () => mute(!muted.current)],
    ] as const) {
      try {
        session.setActionHandler(action as MediaSessionAction, run);
      } catch {
        // this phone doesn't offer that button
      }
    }
    return () => {
      session.metadata = null;
      session.playbackState = "none";
    };
  }, [connected, who.name]);

  // A video call keeps the screen awake.
  const videoOn = Boolean(call?.video && connected);
  useEffect(() => {
    if (!videoOn || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const take = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock
        .request("screen")
        .then((got) => {
          lock = got;
        })
        .catch((error) => reportProblem("calls:wake-lock", error));
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      document.removeEventListener("visibilitychange", take);
      void lock?.release();
    };
  }, [videoOn]);

  if (!mounted) return null;
  let screen: ReactNode = null;
  if (view.blocked && call) screen = <Allow kind={view.blocked} onClose={dismissBlocked} onRetry={() => (dismissBlocked(), camera(false))} />;
  else if (call && view.look === "full") screen = call.connectedAt && call.video ? <VideoCall call={call} who={who} /> : <VoiceCall call={call} who={who} />;
  else if (!call && ended) screen = ended.reason === "no-permission" ? <Allow kind={ended.video ? "camera" : "mic"} onClose={clearEnded} onRetry={ended.outgoing ? () => tryAgain(ended) : undefined} /> : <EndedScreen ended={ended} who={who} />;
  const bar = call && view.look === "banner" ? <Banner call={call} who={who} /> : call && view.look === "shrunk" ? <ShrunkBar call={call} who={who} /> : null;
  if (!screen && !bar) return null;
  return createPortal(
    <>
      {screen}
      {bar}
    </>,
    document.body,
  );
}

function tryAgain(ended: Ended) {
  clearEnded();
  void startCall(ended.peerId, ended.name, ended.video);
}

// ---------------- Pieces ----------------

function HangIcon({ size }: { size: number }) {
  return <Phone size={size} className="cl-hang" aria-hidden="true" />;
}

function Key({ icon, label, onClick, tone = "", pressed }: { icon: ReactNode; label: string; onClick: () => void; tone?: "" | "end" | "answer" | "on"; pressed?: boolean }) {
  return (
    <div className="cl-keywrap">
      <button type="button" className={`cl-key${tone ? ` is-${tone}` : ""}`} aria-label={label} aria-pressed={pressed} onClick={onClick}>
        {icon}
      </button>
      <span className="cl-keylabel" aria-hidden="true">
        {label}
      </span>
    </div>
  );
}

function Shell({ state, children, video }: { state: string; children: ReactNode; video?: boolean }) {
  return (
    <div className={`cl-screen${video ? " is-video" : ""}`} role="dialog" aria-modal="true" aria-label="Porchbook call" data-call-state={state}>
      {children}
    </div>
  );
}

function Kind({ video }: { video: boolean }) {
  return (
    <p className="cl-kind">
      <Lock size={14} aria-hidden="true" />
      Porchbook {video ? "video" : "voice"} call
    </p>
  );
}

function Weak() {
  return (
    <p className="cl-weak" role="status">
      <SignalLow size={14} aria-hidden="true" />
      Connection is weak
    </p>
  );
}

function BigFace({ id, who, rings }: { id: string; who: Who; rings?: boolean }) {
  return (
    <span className={`cl-face${rings ? " is-ringing" : ""}`}>
      <Face id={id} name={who.name} imageUrl={who.image} size={136} />
    </span>
  );
}

// ---------------- Voice (and every call before it connects) ----------------

function VoiceCall({ call, who }: { call: Call; who: Who }) {
  const time = useCallClock(call.connectedAt);
  const earpiece = canChooseEarpiece();
  const state = call.incoming ? "incoming" : call.connectedAt ? "connected" : call.status === "ringing" ? "ringing" : "calling";
  const status = call.incoming
    ? ""
    : call.connectedAt
      ? call.status === "reconnecting"
        ? "Reconnecting…"
        : time
      : call.status === "connecting"
        ? "Connecting…"
        : call.status === "ringing"
          ? "Ringing…"
          : "Calling…";
  return (
    <Shell state={state}>
      <div className="cl-top">
        {!call.incoming ? (
          <button type="button" className="cl-round" aria-label="Shrink the call and keep using Porchbook" onClick={shrink}>
            <ChevronDown size={22} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <Kind video={call.video} />
      <div className="cl-middle">
        <BigFace id={call.peerId} who={who} rings={call.incoming || !call.connectedAt} />
        <h1 className="cl-name">{who.name}</h1>
        {status ? <p className={`cl-status${call.connectedAt && call.status !== "reconnecting" ? " is-time" : ""}`}>{status}</p> : null}
        {call.weak ? <Weak /> : null}
      </div>
      {call.incoming ? (
        <div className="cl-keys is-two">
          <Key icon={<HangIcon size={30} />} label="Decline" tone="end" onClick={decline} />
          <Key icon={call.video ? <Video size={30} aria-hidden="true" /> : <Phone size={30} aria-hidden="true" />} label="Answer" tone="answer" onClick={() => void answer()} />
        </div>
      ) : call.connectedAt ? (
        <div className="cl-keys">
          <Key icon={call.muted ? <MicOff size={26} aria-hidden="true" /> : <Mic size={26} aria-hidden="true" />} label={call.muted ? "Unmute" : "Mute"} tone={call.muted ? "on" : ""} pressed={call.muted} onClick={() => mute(!call.muted)} />
          {earpiece ? <Key icon={<Volume2 size={26} aria-hidden="true" />} label="Speaker" tone={call.speaker ? "on" : ""} pressed={call.speaker} onClick={() => speaker(!call.speaker)} /> : null}
          <Key icon={<Video size={26} aria-hidden="true" />} label="Video on" onClick={() => camera(false)} />
          <Key icon={<HangIcon size={26} />} label="End call" tone="end" onClick={hangUp} />
        </div>
      ) : (
        <div className="cl-keys is-one">
          <Key icon={<HangIcon size={30} />} label="End call" tone="end" onClick={hangUp} />
        </div>
      )}
    </Shell>
  );
}

// ---------------- Video ----------------

function Stream({ stream, className, mirror }: { stream: MediaStream | null; className: string; mirror?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.srcObject = stream;
    if (stream) node.play().catch((error) => reportProblem("calls:video-play", error));
  }, [stream]);
  // Muted: the call's sound plays from its own element (engine.ts), so it goes on when the screen shrinks.
  return <video ref={ref} autoPlay playsInline muted className={`${className}${mirror ? " is-mirror" : ""}`} />;
}

/** Is a live picture coming in on this stream (their camera is on)? */
function useHasVideo(stream: MediaStream | null) {
  const id = useId();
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
    const stop = every(`calls:has-video:${id}`, 1500, bump, { hidden: 0 });
    return () => {
      stream.removeEventListener("addtrack", added);
      stop();
    };
  }, [stream, id]);
  return Boolean(stream?.getVideoTracks().some((track) => track.readyState === "live" && !track.muted));
}

type Corner = "tr" | "tl" | "br" | "bl";

/** Them full screen, me in a small box you can move to any corner. The keys fade after 4 seconds. */
function VideoCall({ call, who }: { call: Call; who: Who }) {
  const time = useCallClock(call.connectedAt);
  const theirs = useHasVideo(call.remote);
  const [keysShown, setKeysShown] = useState(true);
  const fade = useRef<() => void>(() => undefined);
  const wake = () => {
    setKeysShown(true);
    fade.current();
    fade.current = after("calls:keys-fade", 4000, () => setKeysShown(false));
  };
  useEffect(() => {
    wake();
    return () => fade.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [corner, setCorner] = useState<Corner>("tr");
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
    if (from) setDrag({ x: from.x + event.clientX - from.px, y: from.y + event.clientY - from.py });
  };
  const up = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    start.current = null;
    if (!drag) return;
    const box = event.currentTarget.getBoundingClientRect();
    const right = box.left + box.width / 2 > window.innerWidth / 2;
    const bottom = box.top + box.height / 2 > window.innerHeight / 2;
    setCorner(`${bottom ? "b" : "t"}${right ? "r" : "l"}` as Corner);
    setDrag(null);
  };
  const mine = call.local && !call.cameraOff;
  return (
    <Shell state="connected" video>
      <div className="cl-stage" onClick={() => (keysShown ? setKeysShown(false) : wake())}>
        {theirs ? (
          <Stream stream={call.remote} className="cl-remote" />
        ) : (
          <div className="cl-nocam">
            <Face id={call.peerId} name={who.name} imageUrl={who.image} size={120} />
            <p>{firstName(who.name)}&apos;s camera is off</p>
          </div>
        )}
        {mine ? (
          <div
            className={`cl-mine at-${corner}${keysShown ? " is-raised" : ""}`}
            style={drag ? { left: drag.x, top: drag.y, right: "auto", bottom: "auto", transition: "none" } : undefined}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onClick={(event) => event.stopPropagation()}
          >
            <Stream stream={call.local} className="cl-mine-video" mirror={call.facing === "user"} />
          </div>
        ) : null}
        <div className={`cl-vtop${keysShown ? "" : " is-faded"}`}>
          <button
            type="button"
            className="cl-round"
            aria-label="Shrink the call and keep using Porchbook"
            onClick={(event) => {
              event.stopPropagation();
              shrink();
            }}
          >
            <ChevronDown size={22} aria-hidden="true" />
          </button>
          <div className="cl-vwho">
            <p className="cl-vname">{who.name}</p>
            <p className="cl-vtime">{call.status === "reconnecting" ? "Reconnecting…" : time}</p>
          </div>
        </div>
        {call.weak ? (
          <div className="cl-vweak">
            <Weak />
          </div>
        ) : null}
        <div className={`cl-vkeys${keysShown ? "" : " is-faded"}`} onClick={(event) => event.stopPropagation()}>
          <Key icon={call.muted ? <MicOff size={26} aria-hidden="true" /> : <Mic size={26} aria-hidden="true" />} label={call.muted ? "Unmute" : "Mute"} tone={call.muted ? "on" : ""} pressed={call.muted} onClick={() => (mute(!call.muted), wake())} />
          {call.canFlip ? <Key icon={<SwitchCamera size={26} aria-hidden="true" />} label="Flip" onClick={() => (void flip(), wake())} /> : null}
          <Key
            icon={call.cameraOff ? <Video size={26} aria-hidden="true" /> : <VideoOff size={26} aria-hidden="true" />}
            label={call.cameraOff ? "Video on" : "Video off"}
            tone={call.cameraOff ? "on" : ""}
            pressed={call.cameraOff}
            onClick={() => (camera(!call.cameraOff), wake())}
          />
          <Key icon={<HangIcon size={26} />} label="End call" tone="end" onClick={hangUp} />
        </div>
      </div>
    </Shell>
  );
}

// ---------------- After a call ----------------

/** "Call ended · 4:32" for two seconds, or a gentle line when the call didn't go through. */
function EndedScreen({ ended, who }: { ended: Ended; who: Who }) {
  const navigate = useNavigate();
  const quiet = QUIET_END.has(ended.reason);
  const first = firstName(who.name);
  const text = quiet
    ? ended.seconds > 0
      ? `Call ended · ${callClock(ended.seconds)}`
      : ended.outgoing
        ? "Call ended"
        : "Missed call"
    : (ENDED_LINE[ended.reason] ?? ENDED_LINE.unavailable)(first);
  const canRetry = !quiet && ended.reason !== "not-allowed";
  return (
    <Shell state={quiet ? "ended" : "unreachable"}>
      <div className="cl-top">
        {!quiet ? (
          <button type="button" className="cl-round" aria-label="Close" onClick={clearEnded}>
            <X size={20} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <Kind video={ended.video} />
      <div className="cl-middle">
        <BigFace id={ended.peerId} who={who} />
        <h1 className="cl-name">{who.name}</h1>
        <p className="cl-status is-gentle" role="status">
          {text}
        </p>
      </div>
      {canRetry ? (
        <div className="cl-after">
          <button type="button" className="cl-btn is-main" onClick={() => tryAgain(ended)}>
            {ended.video ? <Video size={20} aria-hidden="true" /> : <Phone size={20} aria-hidden="true" />}
            Try again
          </button>
          <button
            type="button"
            className="cl-btn"
            onClick={() => {
              clearEnded();
              void navigate({ to: "/messages/$userId", params: { userId: ended.peerId } });
            }}
          >
            <MessageCircle size={20} aria-hidden="true" />
            Send a message
          </button>
        </div>
      ) : !quiet ? (
        <div className="cl-after">
          <button type="button" className="cl-btn" onClick={clearEnded}>
            Close
          </button>
        </div>
      ) : (
        <div className="cl-after" />
      )}
    </Shell>
  );
}

/** The microphone or camera was refused: how to allow it, on Android and on iPhone. */
function Allow({ kind, onClose, onRetry }: { kind: "mic" | "camera"; onClose: () => void; onRetry?: () => void }) {
  const what = kind === "camera" ? "camera" : "microphone";
  const Both = kind === "camera" ? "Camera" : "Microphone";
  return (
    <div className="cl-screen is-allow" role="dialog" aria-modal="true" aria-label={`Allow your ${what}`} data-call-state="blocked">
      <div className="cl-allow">
        <span className="cl-allow-icon" aria-hidden="true">
          {kind === "camera" ? <Video size={28} /> : <Mic size={28} />}
        </span>
        <h2 className="cl-allow-title">Allow your {what}</h2>
        <p className="cl-allow-text">
          Porchbook needs your {what} for {kind === "camera" ? "video calls" : "calls"}. Your phone was told not to allow it, so it won&apos;t ask again until you change that.
        </p>
        <div className="cl-allow-how">
          <p className="cl-allow-phone">On Android</p>
          <ol>
            <li>Tap the small icon to the left of the web address (or ⋮, then the ⓘ).</li>
            <li>Tap Permissions, then {Both}.</li>
            <li>Choose Allow, then come back here.</li>
          </ol>
          <p className="cl-allow-phone">On iPhone</p>
          <ol>
            <li>Tap aA at the left of the web address.</li>
            <li>Tap Website Settings, then {Both}.</li>
            <li>Choose Allow, then come back here.</li>
          </ol>
          <p className="cl-allow-note">In the Porchbook app on Android: Settings, Apps, Porchbook, Permissions, {Both}, Allow.</p>
        </div>
        <div className="cl-allow-keys">
          {onRetry ? (
            <button type="button" className="ui-btn is-main" onClick={onRetry}>
              Try again
            </button>
          ) : null}
          <button type="button" className="ui-btn is-quiet" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- At the top of the screen ----------------

/** Someone calls while you're busy elsewhere in Porchbook: a banner with Decline and Answer. */
function Banner({ call, who }: { call: Call; who: Who }) {
  return (
    <div className="cl-banner" role="alertdialog" aria-label={`${who.name} is calling`} data-call-state="incoming-banner">
      <button type="button" className="cl-banner-open" onClick={showFull} aria-label="Open the call">
        <Face id={call.peerId} name={who.name} imageUrl={who.image} size={44} />
        <span className="cl-banner-words">
          <b>{who.name}</b>
          <span>Porchbook {call.video ? "video" : "voice"} call</span>
        </span>
      </button>
      <button type="button" className="cl-mini is-end" aria-label="Decline" onClick={decline}>
        <HangIcon size={22} />
      </button>
      <button type="button" className="cl-mini is-answer" aria-label="Answer" onClick={() => void answer()}>
        {call.video ? <Video size={20} aria-hidden="true" /> : <Phone size={20} aria-hidden="true" />}
      </button>
    </div>
  );
}

/** A shrunk call: a slim olive bar at the very top; the app moves down so the bar covers nothing. */
function ShrunkBar({ call, who }: { call: Call; who: Who }) {
  const time = useCallClock(call.connectedAt);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const fit = () => root.style.setProperty("--call-bar", `${ref.current?.offsetHeight ?? 50}px`);
    root.classList.add("has-call-bar");
    fit();
    window.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("resize", fit);
      root.classList.remove("has-call-bar");
      root.style.removeProperty("--call-bar");
    };
  }, []);
  return (
    <div ref={ref} className="cl-bar" role="region" aria-label="Call in progress" data-call-state="shrunk">
      <button type="button" className="cl-bar-open" onClick={showFull} aria-label="Back to the call">
        <span className="cl-bar-dot" aria-hidden="true" />
        <b>{who.name}</b>
        <span>{call.connectedAt ? time : call.status === "ringing" ? "Ringing…" : "Calling…"} · Tap to return</span>
      </button>
      <button type="button" className="cl-bar-key" aria-label={call.muted ? "Unmute" : "Mute"} aria-pressed={call.muted} onClick={() => mute(!call.muted)}>
        {call.muted ? <MicOff size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
      </button>
      <button type="button" className="cl-bar-key is-end" aria-label="End call" onClick={hangUp}>
        <HangIcon size={18} />
      </button>
    </div>
  );
}
