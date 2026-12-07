import { shown } from "@/lib/porch/on-hold";

/** 7 Dec 2026: these servers belong to the original creator. Nothing may reach them while the radio is on hold. */
function refuseWhileOnHold() {
  if (!shown("radio")) throw new Error("The radio is on hold: its sound servers are switched off.");
}

/**
 * Where the radio's sound work runs: its own server, Porchbook Audio (Render),
 * kept apart from the calls server so heavy jobs never slow a call down.
 */
export function audioWorkerBase() {
  refuseWhileOnHold();
  // 8 Dec 2026: no built-in address (the old default was the original creator's server).
  const base = (process.env.AUDIO_WORKER_URL || "").replace(/\/+$/, "");
  if (!base) throw new Error("No sound server is set.");
  return base;
}

/** The calls server's older copy of the worker (used for video sound until Porchbook Audio is up). */
export function callsWorkerBase() {
  refuseWhileOnHold();
  // 8 Dec 2026: no built-in address (the old default was the original creator's server).
  const relay = process.env.CALL_RELAY_URL || "";
  if (!relay) throw new Error("No call server is set.");
  return relay.replace(/\/relay\/?$/, "");
}

let known: { base: string; at: number } | null = null;
/** Porchbook Audio if it answers, otherwise the calls server (remembered for 10 minutes). */
export async function videoWorkerBase() {
  refuseWhileOnHold();
  if (known && Date.now() - known.at < 10 * 60 * 1000) return known.base;
  let base = callsWorkerBase();
  try {
    const res = await fetch(`${audioWorkerBase()}/fm/status`, { signal: AbortSignal.timeout(6000) });
    const s = (await res.json()) as { mixer?: number };
    if (s.mixer) base = audioWorkerBase();
  } catch {
    /* not up (or asleep): the calls server still does video sound */
  }
  known = { base, at: Date.now() };
  return base;
}
