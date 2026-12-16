// 10 Dec 2026: the small bar that shows what the background player is playing (prayer now, the
// Radio later), with Pause/Play and Stop. It sits in the page's column just above the menu bar, so
// it never covers the menu bar or the page.
import { useEffect, useState } from "react";
import { Pause, Play, Square } from "lucide-react";
import { pauseSound, resumeSound, stopSound, useBgPlayer } from "@/lib/porch/bg-player";

/**
 * Measures the bars at the bottom (this mini-player and the menu bar) into --pb-bottom-bars, so
 * anything pinned to the bottom of a screen (a book on Read, the full-screen button) stops above
 * them at every screen width and never covers the menu bar.
 */
export function measureBottomBars() {
  const height = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().height ?? 0;
  const total = Math.round(height(".fr-menu") + height(".mini-player"));
  document.documentElement.style.setProperty("--pb-bottom-bars", `${total}px`);
}

export function MiniPlayer() {
  const bg = useBgPlayer();
  // Rendered only after the page has loaded in the browser (the server never has a sound playing).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Re-measure after every render of the frame (the menu bar can come and go) and on resizing.
  useEffect(() => {
    measureBottomBars();
  });
  useEffect(() => {
    const again = () => measureBottomBars();
    window.addEventListener("resize", again);
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(again);
    const nav = document.querySelector(".fr-menu");
    if (watch && nav) watch.observe(nav);
    return () => {
      window.removeEventListener("resize", again);
      watch?.disconnect();
    };
  }, []);
  if (!mounted || !bg.id) return null;
  return (
    <div className="pb mini-player" role="region" aria-label="Now playing">
      <span className={`mini-player-dot${bg.playing ? " is-on" : ""}`} aria-hidden="true" />
      <span className="mini-player-words">
        <b>{bg.title}</b>
        <span>{bg.playing ? "Playing" : "Paused"}</span>
      </span>
      <button type="button" className="mini-player-btn" aria-label={bg.playing ? "Pause" : "Play"} onClick={() => (bg.playing ? pauseSound() : resumeSound())}>
        {bg.playing ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
      </button>
      <button type="button" className="mini-player-btn" aria-label="Stop" onClick={() => stopSound()}>
        <Square size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
