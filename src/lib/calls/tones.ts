// R7 (18 Dec 2026): the call sounds, written fresh: a gentle ring while someone calls you, and a
// ringback while their phone rings. The pulses are laid out ahead on the sound card's own clock (no
// timers at all), for up to 70 seconds, and stop the moment the call is answered or ends.
import { isDoNotDisturb } from "@/lib/porch/presence-store";
import { reportProblem } from "@/lib/data/problems";

let playing: AudioContext | null = null;

export function startTone(kind: "in" | "out") {
  stopTone();
  // Do not disturb: the call still shows, it just doesn't ring.
  if (kind === "in" && isDoNotDisturb()) return;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  playing = ctx;
  const gain = ctx.createGain();
  gain.gain.value = 0.045;
  gain.connect(ctx.destination);
  const gap = kind === "in" ? 1.3 : 1.7;
  const lay = () => {
    const start = ctx.currentTime + 0.05;
    for (let i = 0; i * gap < 70; i += 1) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = kind === "in" ? 523 : 466;
      osc.connect(gain);
      osc.start(start + i * gap);
      osc.stop(start + i * gap + 0.16);
    }
  };
  // A phone may hold sound back until the page has been tapped; then it simply stays quiet.
  ctx
    .resume()
    .then(lay)
    .catch((error) => reportProblem("calls:tone", error));
  if (kind === "in") {
    try {
      navigator.vibrate?.([400, 300, 400, 300, 400]);
    } catch (error) {
      reportProblem("calls:vibrate", error);
    }
  }
}

export function stopTone() {
  const ctx = playing;
  playing = null;
  if (ctx) void ctx.close().catch((error) => reportProblem("calls:tone-stop", error));
  try {
    navigator.vibrate?.(0);
  } catch {
    // no vibration on this phone: nothing to stop
  }
}
