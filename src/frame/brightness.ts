// R9 (22 Dec 2026): the screen's brightness on this phone (Your account → Full, Softer, Dimmest).
// A gentle dimmer over every theme: even Dimmest is never nearly black (BUILD-BRIEF.md decision 4).
// The level is a phone setting ("porch-bright", kept when the person changes). The page's first
// script (routes/__root.tsx) applies it before anything is drawn, with the same sums as `paint`.

import { useSyncExternalStore } from "react";
import { setting } from "@/lib/data/phone";

export const BRIGHTNESS = { full: 100, softer: 50, dimmest: 0 } as const;
export type Brightness = keyof typeof BRIGHTNESS;

const NAME = "porch-bright";
const watchers = new Set<() => void>();

function saved(): number {
  const raw = setting.get(NAME);
  if (raw !== null && raw !== "") {
    const value = Number(raw);
    if (Number.isFinite(value)) return Math.max(0, Math.min(100, Math.round(value)));
  }
  // Before 4a the dimmer was a "feel" (lamp, quiet); the first script reads those too.
  const feel = setting.get("porch-feel");
  return feel === "lamp" ? 8 : feel === "quiet" ? 46 : 100;
}

function paint(level: number) {
  const t = Math.max(0, Math.min(100, level)) / 100;
  const root = document.documentElement.style;
  root.setProperty("--porch-dim", ((1 - t) * 0.4).toFixed(3));
  root.setProperty("--porch-gain", (1 + Math.pow(t, 1.5) * 1.05).toFixed(3));
  root.setProperty("--porch-wash", (Math.pow(t, 2.4) * 0.48).toFixed(3));
}

export function setBrightness(choice: Brightness) {
  const level = BRIGHTNESS[choice];
  paint(level);
  setting.set(NAME, String(level));
  for (const watcher of watchers) watcher();
}

/** The nearest of Full / Softer / Dimmest to this phone's level. */
export function useBrightness(): Brightness {
  const level = useSyncExternalStore(
    (watcher) => {
      watchers.add(watcher);
      return () => watchers.delete(watcher);
    },
    saved,
    () => 100,
  );
  return level >= 75 ? "full" : level >= 25 ? "softer" : "dimmest";
}
