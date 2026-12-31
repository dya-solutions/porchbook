// R7 (18 Dec 2026): the new calls, written fresh. One call at a time, one-to-one, voice or video.
//
// - Speaks the same language as the current calls (protocol.ts), through the same call line on our own
//   server (line-server.server.ts keeps the rules: same church or admins of the same ministry, Do not
//   disturb, the call history, Cloudflare's relay with its stop at 800 GB a month).
// - Joins the line only to make or answer a call (line.ts) and leaves 30 seconds after, so the
//   database can sleep when nobody is calling.
// - Someone ringing reaches this phone through its phone alert (passed straight to an open Porchbook by
//   the service worker) or the message check; then this phone joins the line and rings (ringNow).
// - The screens (screens/calls/) only read `useCalls()` and call the actions below.
import { useSyncExternalStore } from "react";
import { after, every } from "@/lib/data/live";
import { phoneSet } from "@/lib/data/phone";
import { reportProblem } from "@/lib/data/problems";
import { refreshData } from "@/lib/data/store";
import { Line } from "./line";
import {
  commitFor,
  isAccountId,
  newCallId,
  newCertificate,
  printInDetails,
  printOf,
  type Certificate,
  type LineMessage,
} from "./protocol";

export type CallStatus = "incoming" | "calling" | "ringing" | "connecting" | "reconnecting" | "connected";

export type Call = {
  peerId: string;
  name: string;
  video: boolean;
  incoming: boolean;
  status: CallStatus;
  startedAt: number;
  /** When the call connected (0 until then): the call timer. */
  connectedAt: number;
  weak: boolean;
  canFlip: boolean;
  facing: "user" | "environment";
  muted: boolean;
  cameraOff: boolean;
  /** Sound from the loudspeaker (only the Porchbook Android app can choose). */
  speaker: boolean;
  local: MediaStream | null;
  remote: MediaStream | null;
};

export type Ended = { reason: string; peerId: string; name: string; video: boolean; seconds: number; outgoing: boolean };

export type CallsView = {
  call: Call | null;
  ended: Ended | null;
  /** The microphone or camera was refused during a call. */
  blocked: null | "mic" | "camera";
  /** Full screen, shrunk to the bar at the top, or (an incoming call while you're busy) a banner. */
  look: "full" | "shrunk" | "banner";
};

type Slot = {
  id: string;
  peer: string;
  name: string;
  video: boolean;
  role: "caller" | "callee";
  /** The caller's commit (callee) or the one this phone sent (caller). */
  commit: string;
  cert?: Certificate;
  myPrint?: string;
  peerPrint?: string;
  local?: MediaStream;
  remote?: MediaStream;
  pc?: RTCPeerConnection;
  pendingIce: RTCIceCandidateInit[];
  accepted?: boolean;
  peerAway?: boolean;
  stops: (() => void)[];
};

// ---------------- The view the screens read ----------------

const EMPTY: CallsView = { call: null, ended: null, blocked: null, look: "full" };
let view: CallsView = EMPTY;
const watchers = new Set<() => void>();

function publish(next: Partial<CallsView>) {
  view = { ...view, ...next };
  watchers.forEach((fn) => fn());
}
function patch(next: Partial<Call>) {
  if (view.call) publish({ call: { ...view.call, ...next } });
}

export function useCalls(): CallsView {
  return useSyncExternalStore(
    (fn) => {
      watchers.add(fn);
      return () => {
        watchers.delete(fn);
      };
    },
    () => view,
    () => EMPTY,
  );
}

/** True while a call is going (or ringing) on the new calls. */
export function inNewCall() {
  return Boolean(view.call);
}

// ---------------- The line ----------------

let me = "";
let line: Line | null = null;
let opening: Promise<boolean> | null = null;
let slot: Slot | null = null;
let iceServers: RTCIceServer[] = [{ urls: "stun:stun.cloudflare.com:3478" }];
let answeringFromAlert = false;

function stampAlive() {
  phoneSet("calls:alive", Date.now());
}

function openLine(): Promise<boolean> {
  if (line?.isOpen) return Promise.resolve(true);
  if (opening) return opening;
  const next = new Line({ message: (m) => void onMessage(m), closed: onLineClosed });
  line = next;
  opening = next.open().then((registered) => {
    opening = null;
    if (line !== next) return false;
    if (!registered) {
      line = null;
      next.close();
      return false;
    }
    if (Array.isArray(registered.iceServers) && registered.iceServers.length) iceServers = registered.iceServers as RTCIceServer[];
    stampAlive();
    leaveSoon();
    return true;
  });
  return opening;
}

/** Off the line 30 seconds after the last call (nobody asks the database anything while no call goes). */
function leaveSoon() {
  after("calls:leave-line", 30_000, () => {
    if (slot) return leaveSoon();
    line?.close();
    line = null;
  });
}

function onLineClosed(why: "replaced" | "lost") {
  line = null;
  const s = slot;
  if (!s) return;
  // This account joined the line on another screen: the call is there now.
  if (why === "replaced") return finish(s, "replaced");
  // Lost the line during a call that's connected: the call itself goes on; join again for hang-ups.
  if (view.call?.connectedAt) {
    void openLine();
    return;
  }
  finish(s, "signaling-lost");
}

function sendPeer(s: Slot, type: string, extra: Partial<LineMessage> = {}) {
  line?.send({ type, to: s.peer, callId: s.id, ...extra });
  stampAlive();
}

// ---------------- Someone is ringing ----------------

/**
 * Someone is ringing this person (a phone alert passed on by the service worker, or the message check):
 * join the line here, where the ring is waiting. 31 Dec 2026: every open Porchbook of this person joins
 * and rings (phone, computer, a second tab); answering or declining on one stops the others ("taken").
 */
export function ringNow() {
  if (!me || slot || line?.isOpen || opening) return;
  void openLine();
}

/** Opened from a call alert (Answer, or a tap): the call shows full screen straight away. */
export function ringFromAlert() {
  answeringFromAlert = true;
  ringNow();
  after("calls:from-alert", 30_000, () => {
    answeringFromAlert = false;
  });
}

/** The person signed in (the frame says who). Someone else signing in ends any call of the last one. */
export function claimCalls(userId: string) {
  if (userId === me) return;
  if (slot) finish(slot, "replaced");
  line?.close();
  line = null;
  me = userId;
}

// ---------------- Making a call ----------------

function media(video: boolean) {
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: video ? { facingMode: "user" } : false,
  });
}

const refused = (error: unknown) => error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError");

function freshCall(peerId: string, name: string, video: boolean, incoming: boolean): Call {
  return {
    peerId,
    name,
    video,
    incoming,
    status: incoming ? "incoming" : "calling",
    startedAt: Date.now(),
    connectedAt: 0,
    weak: false,
    canFlip: false,
    facing: "user",
    muted: false,
    cameraOff: !video,
    speaker: video,
    local: null,
    remote: null,
  };
}

/** Call someone (voice or video). Only people in your church, or admins of the same ministry, can be rung. */
export async function startCall(peerId: string, name: string, video: boolean) {
  if (!me || slot || peerId === me) return;
  if (!isAccountId(peerId)) {
    publish({ ended: { reason: "error", peerId, name, video, seconds: 0, outgoing: true } });
    return;
  }
  const s: Slot = { id: newCallId(), peer: peerId, name, video, role: "caller", commit: "", pendingIce: [], stops: [] };
  slot = s;
  primeSound();
  publish({ call: freshCall(peerId, name, video, false), ended: null, blocked: null, look: "full" });
  const lineReady = openLine();
  try {
    s.cert = await newCertificate();
    s.myPrint = printOf(s.cert);
    s.local = await media(video);
  } catch (error) {
    if (slot === s) finish(s, refused(error) ? "no-permission" : "error");
    if (!refused(error)) reportProblem("calls:start", error);
    return;
  }
  if (slot !== s) return stopTracks(s.local);
  patch({ local: s.local });
  if (!(await lineReady)) {
    if (slot === s) finish(s, "unavailable");
    return;
  }
  if (slot !== s) return;
  s.commit = await commitFor(s.myPrint ?? "");
  sendPeer(s, "ring", { video, commit: s.commit });
  // Long enough for someone rung by a phone alert to open Porchbook.
  s.stops.push(after("calls:no-answer", 65_000, () => slot === s && end(s, "no-answer")));
}

// ---------------- Answering ----------------

function incoming(m: LineMessage) {
  const s: Slot = {
    id: String(m.callId ?? ""),
    peer: String(m.from ?? ""),
    name: String(m.fromName ?? "Someone"),
    video: m.video === true,
    role: "callee",
    commit: String(m.commit ?? ""),
    pendingIce: [],
    stops: [],
  };
  slot = s;
  s.stops.push(after("calls:missed", 45_000, () => slot === s && finish(s, "missed")));
  // Tell the caller this phone has the call, so they see "Ringing…".
  sendPeer(s, "ringing");
  const onCallsPage = typeof location !== "undefined" && location.pathname.startsWith("/calls");
  const onScreen = typeof document !== "undefined" && document.visibilityState === "visible";
  const look = answeringFromAlert || onCallsPage || !onScreen ? "full" : "banner";
  answeringFromAlert = false;
  publish({ call: freshCall(s.peer, s.name, s.video, true), ended: null, blocked: null, look });
}

export async function answer() {
  const s = slot;
  if (!s || s.role !== "callee" || s.accepted) return;
  s.accepted = true;
  primeSound();
  s.stops.forEach((stop) => stop());
  s.stops = [];
  publish({ look: "full" });
  patch({ incoming: false, status: "connecting" });
  try {
    s.cert = await newCertificate();
    s.myPrint = printOf(s.cert);
    s.local = await media(s.video);
  } catch (error) {
    if (slot === s) end(s, refused(error) ? "no-permission" : "error");
    if (!refused(error)) reportProblem("calls:answer", error);
    return;
  }
  if (slot !== s) return stopTracks(s.local);
  patch({ local: s.local });
  connect(s);
  sendPeer(s, "accept", { fp: s.myPrint });
}

export function decline() {
  const s = slot;
  if (!s) return;
  sendPeer(s, "decline");
  finish(s, "declined");
}

export function hangUp() {
  if (slot) end(slot, "hangup");
}

// ---------------- The connection ----------------

function connect(s: Slot) {
  if (!s.cert) return;
  const pc = new RTCPeerConnection({ iceServers, certificates: [s.cert], iceTransportPolicy: "all" });
  s.pc = pc;
  if (s.role === "caller" && s.local) {
    for (const track of s.local.getTracks()) pc.addTrack(track, s.local);
    // A voice call still opens a quiet video lane, so either side can turn the camera on mid-call.
    if (!s.local.getVideoTracks().length) pc.addTransceiver("video", { direction: "sendrecv", streams: [s.local] });
  }
  pc.onicecandidate = (event) => {
    if (event.candidate) sendPeer(s, "ice", { candidate: event.candidate.toJSON() });
  };
  // Everything the other side sends joins one stream: sound now, their camera whenever it comes on.
  pc.ontrack = (event) => {
    if (!s.remote) s.remote = event.streams[0] ?? new MediaStream();
    if (!s.remote.getTracks().includes(event.track)) s.remote.addTrack(event.track);
    playSound(s.remote);
    patch({ remote: s.remote });
    if (view.call) holdSoundRoute(view.call.speaker);
  };
  pc.onconnectionstatechange = () => {
    if (slot !== s) return;
    const state = pc.connectionState;
    if (state === "connected") {
      stopNamed("calls:drop");
      patch({ status: "connected", weak: false, ...(view.call?.connectedAt ? {} : { connectedAt: Date.now() }) });
      watchQuality(s, pc);
      void checkFlip();
    } else if (state === "disconnected") {
      // Not frozen: say the connection is weak while it tries to recover.
      patch({ weak: true, status: "reconnecting" });
      s.stops.push(after("calls:drop", 15_000, () => slot === s && end(s, "connection-lost")));
    } else if (state === "failed") end(s, "connection-failed");
  };
}

function stopNamed(name: string) {
  // after() with the same name replaces the earlier one: an empty job that does nothing.
  after(name, 0, () => undefined);
}

async function onMessage(m: LineMessage) {
  stampAlive();
  try {
    await handle(m);
  } catch (error) {
    reportProblem("calls:message", error);
    if (slot) end(slot, "error");
  }
}

async function handle(m: LineMessage) {
  if (m.type === "presence") return rerangIfBack(m);
  if (m.type === "ring") {
    // The same call ringing again (the caller saw this person come back): this screen already has it.
    if (slot?.id === m.callId) return;
    if (slot) {
      line?.send({ type: "busy", to: m.from, callId: m.callId });
      return;
    }
    return incoming(m);
  }
  if (m.type === "taken") {
    // Answered or declined on another screen of this person (or that screen answered a moment
    // sooner, "lost"): stop ringing here, quietly.
    const ringing = slot;
    if (ringing && ringing.role === "callee" && ringing.id === m.callId && (!ringing.accepted || m.lost === true)) finish(ringing, "replaced");
    return;
  }
  const s = slot;
  if (!s || m.callId !== s.id || m.from !== s.peer) return;
  switch (m.type) {
    case "ringing":
      if (s.role === "caller" && !s.peerPrint) patch({ status: "ringing" });
      return;
    case "accept": {
      if (s.role !== "caller" || s.peerPrint || typeof m.fp !== "string") return;
      s.stops.forEach((stop) => stop());
      s.stops = [];
      s.peerPrint = m.fp.toUpperCase();
      patch({ status: "connecting" });
      connect(s);
      if (!s.pc) return;
      await s.pc.setLocalDescription(await s.pc.createOffer());
      sendPeer(s, "offer", { sdp: s.pc.localDescription?.sdp });
      return;
    }
    case "offer": {
      if (s.role !== "callee" || !s.pc || typeof m.sdp !== "string") return;
      const print = printInDetails(m.sdp);
      // Not the phone that rang: stop, to keep the call safe.
      if (!print || (await commitFor(print)) !== s.commit) return end(s, "security-check-failed");
      s.peerPrint = print;
      await s.pc.setRemoteDescription({ type: "offer", sdp: m.sdp });
      const local = s.local;
      if (local) for (const track of local.getTracks()) s.pc.addTrack(track, local);
      // Keep the video lane open both ways (a voice call can turn the camera on later).
      for (const lane of s.pc.getTransceivers()) {
        if (lane.receiver.track.kind !== "video" || lane.sender.track) continue;
        lane.direction = "sendrecv";
        if (local) (lane.sender as RTCRtpSender & { setStreams?: (...streams: MediaStream[]) => void }).setStreams?.(local);
      }
      await s.pc.setLocalDescription(await s.pc.createAnswer());
      sendPeer(s, "answer", { sdp: s.pc.localDescription?.sdp });
      await addWaitingIce(s);
      return;
    }
    case "answer": {
      if (s.role !== "caller" || !s.pc || typeof m.sdp !== "string") return;
      if (printInDetails(m.sdp) !== s.peerPrint) return end(s, "security-check-failed");
      await s.pc.setRemoteDescription({ type: "answer", sdp: m.sdp });
      await addWaitingIce(s);
      return;
    }
    case "ice":
      if (!m.candidate) return;
      if (s.pc?.remoteDescription) await addIce(s.pc, m.candidate);
      else s.pendingIce.push(m.candidate);
      return;
    case "camera":
      if (m.on) patch({ video: true });
      return;
    case "decline":
      return finish(s, "declined");
    case "busy":
    case "unavailable":
    case "dnd":
    case "not-allowed":
      return finish(s, m.type);
    case "hangup":
      return finish(s, "remote-hangup");
    default:
      return;
  }
}

async function addIce(pc: RTCPeerConnection, candidate: RTCIceCandidateInit) {
  try {
    await pc.addIceCandidate(candidate);
  } catch (error) {
    // One route that can't be used; the others still can.
    reportProblem("calls:ice", error);
  }
}

async function addWaitingIce(s: Slot) {
  if (!s.pc) return;
  for (const candidate of s.pendingIce.splice(0)) await addIce(s.pc, candidate);
}

/** Ringing someone who just opened Porchbook on another screen (from the call alert): ring that one too. */
function rerangIfBack(m: LineMessage) {
  const s = slot;
  if (!s || s.role !== "caller" || s.peerPrint || !s.commit) return;
  const online = Array.isArray(m.online) ? (m.online as { id?: string }[]) : [];
  const here = online.some((person) => person.id === s.peer);
  if (!here) {
    s.peerAway = true;
    return;
  }
  if (!s.peerAway) return;
  s.peerAway = false;
  sendPeer(s, "ring", { video: s.video, commit: s.commit });
}

/** Every 2.5 s while connected: is the connection struggling? (round trip time, or lost sound) */
function watchQuality(s: Slot, pc: RTCPeerConnection) {
  let lastLost = 0;
  let lastGot = 0;
  const stop = every(
    "calls:quality",
    2500,
    () => {
      if (slot !== s || pc.connectionState === "closed") return stop();
      void pc
        .getStats()
        .then((stats) => {
          let rtt = 0;
          let lost = 0;
          let got = 0;
          stats.forEach((report) => {
            const row = report as RTCStats & { state?: string; nominated?: boolean; currentRoundTripTime?: number; kind?: string; packetsLost?: number; packetsReceived?: number };
            if (row.type === "candidate-pair" && row.nominated && row.state === "succeeded" && row.currentRoundTripTime) rtt = Math.max(rtt, row.currentRoundTripTime);
            if (row.type === "inbound-rtp" && row.kind === "audio") {
              lost += row.packetsLost ?? 0;
              got += row.packetsReceived ?? 0;
            }
          });
          const newLost = lost - lastLost;
          const newGot = got - lastGot;
          lastLost = lost;
          lastGot = got;
          const lossy = newGot + newLost > 20 && newLost / (newGot + newLost) > 0.08;
          const weak = pc.connectionState === "disconnected" || rtt > 0.7 || lossy;
          if (slot === s && view.call && view.call.weak !== weak) patch({ weak });
        })
        .catch((error) => reportProblem("calls:quality", error));
    },
    { hidden: 10_000 },
  );
  s.stops.push(stop);
}

/** Phones with a front and a back camera get a Flip button in video calls. */
async function checkFlip() {
  try {
    const touch = navigator.maxTouchPoints > 0;
    const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput").length;
    patch({ canFlip: touch && cameras > 1 });
  } catch (error) {
    reportProblem("calls:cameras", error);
  }
}

// ---------------- During a call ----------------

export function mute(muted: boolean) {
  slot?.local?.getAudioTracks().forEach((track) => {
    track.enabled = !muted;
  });
  patch({ muted });
}

/** Camera off / on. A voice call turns into a video call when the camera comes on. */
export function camera(off: boolean) {
  const s = slot;
  if (!s || !view.call) return;
  if (!off && !s.local?.getVideoTracks().length) {
    patch({ cameraOff: false, video: true });
    speaker(true);
    void startCamera(s).then((ok) => {
      if (!ok && slot === s) patch({ cameraOff: true });
    });
    return;
  }
  s.local?.getVideoTracks().forEach((track) => {
    track.enabled = !off;
  });
  if (!off) sendPeer(s, "camera", { on: true });
  patch({ cameraOff: off });
}

async function startCamera(s: Slot): Promise<boolean> {
  if (!s.pc || !s.local) return false;
  let track: MediaStreamTrack | undefined;
  try {
    track = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } })).getVideoTracks()[0];
  } catch (error) {
    if (refused(error)) publish({ blocked: "camera" });
    else reportProblem("calls:camera", error);
    return false;
  }
  if (!track || slot !== s || !s.pc) {
    track?.stop();
    return false;
  }
  const lane = s.pc.getTransceivers().find((t) => t.receiver.track.kind === "video");
  if (!lane) {
    track.stop();
    return false;
  }
  if (lane.direction === "recvonly" || lane.direction === "inactive") lane.direction = "sendrecv";
  await lane.sender.replaceTrack(track);
  s.local.addTrack(track);
  s.video = true;
  patch({ local: new MediaStream(s.local.getTracks()) });
  sendPeer(s, "camera", { on: true });
  return true;
}

/** Swap between the front and back camera. */
export async function flip() {
  const s = slot;
  const old = s?.local?.getVideoTracks()[0];
  if (!s?.pc || !s.local || !old || !view.call) return;
  const now = view.call.facing;
  const next = now === "user" ? "environment" : "user";
  old.stop(); // some phones can't open both cameras at once
  let track: MediaStreamTrack | undefined;
  try {
    track = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: next } } })).getVideoTracks()[0];
  } catch (error) {
    reportProblem("calls:flip", error);
    try {
      track = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: now } })).getVideoTracks()[0];
    } catch (again) {
      reportProblem("calls:flip-back", again);
      return;
    }
  }
  if (!track) return;
  if (slot !== s || !s.pc) {
    track.stop();
    return;
  }
  const sender = s.pc.getSenders().find((x) => x.track === old || x.track?.kind === "video");
  await sender?.replaceTrack(track);
  s.local.removeTrack(old);
  s.local.addTrack(track);
  const facing = (track.getSettings().facingMode as string | undefined) === "environment" ? "environment" : next;
  patch({ facing, local: new MediaStream(s.local.getTracks()) });
}

// ---------------- Sound ----------------

// The call's sound plays from one element for the whole app, so it goes on when you leave the call
// screen (shrink it and open the Tour, for example).
let sound: HTMLAudioElement | null = null;
function soundElement() {
  if (!sound) {
    sound = document.createElement("audio");
    sound.autoplay = true;
    sound.setAttribute("playsinline", "");
    sound.style.display = "none";
    document.body.appendChild(sound);
  }
  return sound;
}
/** Tapped Call or Answer: let this page play the call's sound when it arrives (phones ask for a tap). */
function primeSound() {
  void soundElement()
    .play()
    .catch(() => undefined); // nothing to play yet; the tap is what counts
}
function playSound(stream: MediaStream | null) {
  const el = soundElement();
  if (!stream) {
    el.pause();
    el.srcObject = null;
    return;
  }
  if (el.srcObject !== stream) el.srcObject = stream;
  void el.play().catch((error) => reportProblem("calls:sound", error));
}

/** The Porchbook Android app can send call sound to the earpiece or the loudspeaker; a browser can't choose. */
type NativeSound = { speaker?: (on: boolean) => void; soundDone?: () => void };
function nativeSound(): NativeSound | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as unknown as { PorchMic?: NativeSound }).PorchMic;
  return bridge && typeof bridge.speaker === "function" ? bridge : null;
}
export function canChooseEarpiece() {
  return Boolean(nativeSound());
}
function routeSound(on: boolean) {
  try {
    nativeSound()?.speaker?.(on);
  } catch (error) {
    reportProblem("calls:speaker", error);
  }
}
// Right after a call connects, the phone's own call handling can switch the sound back to the
// loudspeaker: apply the choice again a few times so it sticks.
function holdSoundRoute(on: boolean) {
  routeSound(on);
  for (const [i, ms] of [1000, 2500, 5000].entries()) after(`calls:route-${i}`, ms, () => view.call && routeSound(view.call.speaker));
}
export function speaker(on: boolean) {
  patch({ speaker: on });
  routeSound(on);
}

// ---------------- Ending ----------------

function stopTracks(stream: MediaStream | undefined) {
  stream?.getTracks().forEach((track) => track.stop());
}

/** End the call and tell the other phone. */
function end(s: Slot, reason: string) {
  sendPeer(s, "hangup");
  finish(s, reason);
}

/** Close this phone's side of the call and say how it ended. */
function finish(s: Slot, reason: string) {
  if (slot !== s) return;
  s.stops.forEach((stop) => stop());
  stopNamed("calls:drop");
  s.pc?.close();
  stopTracks(s.local);
  slot = null;
  playSound(null);
  try {
    nativeSound()?.soundDone?.();
  } catch (error) {
    reportProblem("calls:sound-done", error);
  }
  const was = view.call;
  // You hung up before they answered, declined, or the call moved to another screen: just close.
  const quiet = !was || reason === "replaced" || (reason === "hangup" && !was.connectedAt) || (reason === "declined" && s.role === "callee");
  publish({
    call: null,
    look: "full",
    blocked: null,
    ended: quiet
      ? null
      : {
          reason,
          peerId: s.peer,
          name: was?.name ?? s.name,
          video: was?.video ?? s.video,
          seconds: was?.connectedAt ? Math.round((Date.now() - was.connectedAt) / 1000) : 0,
          outgoing: s.role === "caller",
        },
  });
  void refreshData("calls:history");
  leaveSoon();
}

// ---------------- The screens' small choices ----------------

export function shrink() {
  if (view.call) publish({ look: "shrunk" });
}
export function showFull() {
  publish({ look: "full" });
}
export function clearEnded() {
  publish({ ended: null });
}
export function dismissBlocked() {
  publish({ blocked: null });
}

if (typeof window !== "undefined") {
  // Back in Porchbook (after locking the phone or using another app): straight back into the call.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && view.call && view.look !== "full") publish({ look: "full" });
  });
  // For the after pictures on the test copy only: show each call screen without a real call.
  if (import.meta.env.DEV) {
    (window as unknown as { __porchCalls?: unknown }).__porchCalls = {
      show(next: Partial<CallsView> & { call?: Partial<Call> | null }) {
        const call = next.call === null ? null : next.call ? { ...freshCall(next.call.peerId ?? "", next.call.name ?? "", Boolean(next.call.video), Boolean(next.call.incoming)), ...next.call } : view.call;
        publish({ ...next, call } as Partial<CallsView>);
      },
    };
  }
}
