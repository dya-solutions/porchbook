import { useSyncExternalStore } from "react";
import { setting } from "@/lib/data/phone";
import { every } from "@/lib/data/live";
import { reportProblem } from "@/lib/data/problems";
import { presenceBeat, setPresence, setQuiet, type OnlinePerson, type PresenceStatus } from "@/lib/porch/presence";

/** This phone's view of who's on the porch, and my own status (online / do not disturb / hidden). */

type Seed = { displayName: string; email: string | null; imageUrl: string | null };
export type Porch = { loaded: boolean; status: PresenceStatus; chose: boolean; quiet: boolean; count: number; people: OnlinePerson[] };

const STATUS_KEY = "porch-presence";
const BEAT_MS = 30_000;
let porch: Porch = { loaded: false, status: readStatus(), chose: false, quiet: false, count: 0, people: [] };
const watchers = new Set<() => void>();
const tell = () => watchers.forEach((fn) => fn());

function readStatus(): PresenceStatus {
  if (typeof window === "undefined") return "hidden";
  const value = setting.get(STATUS_KEY);
  return value === "online" || value === "dnd" ? value : "hidden";
}
function keepStatus(status: PresenceStatus) {
  setting.set(STATUS_KEY, status);
}

function take(result: { status: PresenceStatus; chose: boolean; quiet: boolean; count: number; people: OnlinePerson[] }) {
  porch = { loaded: true, status: result.status, chose: result.chose, quiet: result.quiet, count: result.count, people: result.people };
  keepStatus(result.status);
  tell();
}

export function usePorch() {
  return useSyncExternalStore(
    (fn) => {
      watchers.add(fn);
      return () => {
        watchers.delete(fn);
      };
    },
    () => porch,
    () => porch,
  );
}

/** Do not disturb: calls arrive quietly and the message ring stays silent. */
export function isDoNotDisturb() {
  return porch.status === "dnd" || porch.quiet;
}

export function onlineState(userId: string): "online" | "idle" | "dnd" | null {
  const person = porch.people.find((item) => item.userId === userId);
  if (!person) return null;
  return person.dnd ? "dnd" : person.idle ? "idle" : "online";
}

let seed: Seed | null = null;
let stopBeat: (() => void) | null = null;
let lastTouch = Date.now();
let started = "";

async function beat(here = true) {
  if (!seed) return;
  try {
    take(await presenceBeat({ data: { ...seed, active: Date.now() - lastTouch < BEAT_MS + 5000, here } }));
  } catch (error) {
    // Tried again at the next beat (R1: reported, not swallowed).
    reportProblem("presence:beat", error);
  }
}

export function startPresence(next: Seed, userId: string) {
  seed = next;
  if (started === userId) return;
  started = userId;
  const touched = () => {
    lastTouch = Date.now();
  };
  window.addEventListener("pointerdown", touched, { passive: true });
  window.addEventListener("keydown", touched);
  window.addEventListener("scroll", touched, { passive: true, capture: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void beat(false);
    else {
      touched();
      void beat();
    }
  });
  window.addEventListener("pagehide", () => void beat(false));
  void beat();
  stopBeat?.();
  // R1: on the shared clock (paused while Porchbook isn't on screen).
  stopBeat = every("presence", BEAT_MS, () => void beat(), { hidden: 0 });
}

export async function choosePresence(status: PresenceStatus) {
  if (!seed) return;
  porch = { ...porch, status, chose: true };
  keepStatus(status);
  tell();
  try {
    const result = await setPresence({ data: { ...seed, status } });
    if (result.ok) take(result);
  } catch (failure) {
    // Kept on this phone; the next beat brings the truth. Reported so a lasting fault shows in the log.
    reportProblem("presence:save", failure);
  }
}

/** Stage 8: switch "Do not disturb" on or off. R7: says when it didn't work (and switches back). */
export async function chooseQuiet(on: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!seed) return { ok: false, error: "Open Porchbook again, then try once more." };
  const was = porch.quiet;
  porch = { ...porch, quiet: on };
  tell();
  const result = await setQuiet({ data: { ...seed, on } });
  if (result.ok) {
    take(result);
    return { ok: true };
  }
  porch = { ...porch, quiet: was };
  tell();
  return { ok: false, error: "Couldn't change Do not disturb just now. Try again." };
}
