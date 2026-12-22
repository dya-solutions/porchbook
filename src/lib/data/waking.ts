// 22 Dec 2026 (JT: "pages take about 10 seconds after a quiet spell, and once said 'could not load'"):
// after a quiet spell the server and the database are asleep, and the first answer can take several
// seconds. During that time Porchbook is patient: a calm "Waking up…" note, quiet retries for up to
// 25 seconds, and never "couldn't load" just because the first request was slow. After 25 seconds
// without any answer, the usual kind problem words and Try again come back (and the failure is reported).
import { useSyncExternalStore } from "react";
import { after } from "./live.ts";

/** How long without any answer before the server may have gone to sleep. */
const QUIET = 4 * 60_000;
/** How long to wait patiently for a waking server. */
export const PATIENCE = 25_000;
/** Show "Waking up…" when the first answer is slower than this. */
const NOTE_AFTER = 2_500;

let lastAnswer = 0;
let patientUntil = 0;
let waking = false;
const listeners = new Set<() => void>();

function setWaking(on: boolean) {
  if (waking === on) return;
  waking = on;
  for (const listener of [...listeners]) listener();
}

/** A request to the server is starting. After a quiet spell this opens the patient window. */
export function askingServer() {
  const now = Date.now();
  if (now - lastAnswer < QUIET || now < patientUntil) return;
  patientUntil = now + PATIENCE;
  const asked = now;
  after("data:waking-note", NOTE_AFTER, () => {
    if (lastAnswer < asked && Date.now() < patientUntil) setWaking(true);
  });
}

/** The server answered: it is awake. */
export function serverAnswered() {
  lastAnswer = Date.now();
  patientUntil = 0;
  setWaking(false);
}

/** Still inside the patient window (a failure now is retried quietly). */
export function stillPatient(): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  return Date.now() < patientUntil;
}

/** A request failed inside the patient window: say "Waking up…" and try again quietly. */
export function wakingSlowly() {
  setWaking(true);
}

/** The patient window ended without an answer: the normal problem words take over. */
export function stopWaiting() {
  patientUntil = 0;
  setWaking(false);
}

/** True while Porchbook is waiting for a waking server. */
export function useWaking(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => waking,
    () => false,
  );
}

/** Tests only. */
export function resetWaking() {
  lastAnswer = 0;
  patientUntil = 0;
  waking = false;
}
