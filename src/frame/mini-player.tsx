// R9 (22 Dec 2026): the small bar that shows what's playing in the background (Prayer music), with
// Pause/Play and Stop. It sits in the page's column just above the menu bar, so it never covers the
// menu bar or the page. The frame measures both bars into --pb-bottom-bars (see `measureBottomBars`),
// so anything pinned to the bottom of a screen stops above them at every width.
import { useEffect, useState } from "react";
import { Pause, Play, Square } from "lucide-react";
import { pauseSound, resumeSound, stopSound, useBgPlayer } from "@/lib/porch/bg-player";

export function measureBottomBars() {
  const height = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().height ?? 0;
  const total = Math.round(height(".fr-menu") + height(".fr-player"));
  document.documentElement.style.setProperty("--pb-bottom-bars", `${total}px`);
}

export function MiniPlayer() {
  const bg = useBgPlayer();
  // Drawn only once the page is running in the browser (the server never has a sound playing).
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  // The menu bar can come and go, so measure after every draw, on resizing, and when it changes size.
  useEffect(() => {
    measureBottomBars();
  });
  useEffect(() => {
    const again = () => measureBottomBars();
    window.addEventListener("resize", again);
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(again);
    const menu = document.querySelector(".fr-menu");
    if (watch && menu) watch.observe(menu);
    return () => {
      window.removeEventListener("resize", again);
      watch?.disconnect();
    };
  }, []);
  if (!ready || !bg.id) return null;
  return (
    <div className="fr-player" role="region" aria-label="Now playing">
      <span className={`fr-player-dot${bg.playing ? " is-on" : ""}`} aria-hidden="true" />
      <span className="fr-player-words">
        <b>{bg.title}</b>
        <span>{bg.playing ? "Playing" : "Paused"}</span>
      </span>
      <button type="button" className="ui-iconbtn" aria-label={bg.playing ? "Pause" : "Play"} onClick={() => (bg.playing ? pauseSound() : resumeSound())}>
        {bg.playing ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
      </button>
      <button type="button" className="ui-iconbtn" aria-label="Stop" onClick={() => stopSound()}>
        <Square size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
