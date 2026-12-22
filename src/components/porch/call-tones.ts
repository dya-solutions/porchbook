// The old calls' ring tones (moved from bits.tsx in R9). Old calls code: removed with call-screen.tsx once
// JT confirms New calls (switched for everyone on 22 Dec 2026).
import { isDoNotDisturb } from "@/lib/porch/presence-store";

let toneStop: (() => void) | null = null;

export function startTone(kind: "out" | "in") {
  stopTone();
  // Do not disturb: the call still shows, it just doesn't ring.
  if (kind === "in" && isDoNotDisturb()) return;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  const gain = ctx.createGain();
  gain.gain.value = 0.045;
  gain.connect(ctx.destination);
  const pulse = () => {
    if (ctx.state === "closed") return;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = kind === "in" ? 523 : 466;
    osc.connect(gain);
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
  };
  void ctx.resume().then(pulse).catch(() => undefined);
  const id = window.setInterval(pulse, kind === "in" ? 1300 : 1700);
  toneStop = () => {
    window.clearInterval(id);
    void ctx.close().catch(() => undefined);
  };
}

export function stopTone() {
  toneStop?.();
  toneStop = null;
}
