// R1 (16 Dec 2026): what Porchbook sets up once when it starts in a browser tab. Delayed work uses the
// shared clock (live.ts); failures are reported (problems.ts), never swallowed.

import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import { after } from "@/lib/data/live";
import { reportProblem } from "@/lib/data/problems";
import { setting } from "@/lib/data/phone";
import { guardStart } from "@/lib/porch/back-stack";
import { keepAlertsCurrent } from "@/lib/porch/alerts";
import { warmReading } from "@/screens/read/read-data";
import type { Seed } from "./frame-data";

let started = false;

/** Once per browser tab, as soon as the first screen is up. */
export function useAppStart() {
  const router = useRouter();
  useEffect(() => {
    if (started) return;
    started = true;
    // The menu bar steps aside while typing on a phone (typing-watch.ts).
    void import("@/lib/porch/typing-watch").then((mod) => mod.watchTyping()).catch((error) => reportProblem("start:typing-watch", error));
    // The app's pages are kept on the phone (public/sw.js), so Read and My notebook open with no data.
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch((error) => reportProblem("start:offline-helper", error));
    }
    // A phone still running the version before an update may ask for a screen file that's gone: reload
    // once (at most once an hour) to get the new version.
    window.addEventListener("vite:preloadError", (event) => {
      const hour = String(new Date().getHours());
      if (setting.get("porch-stale-reload") === hour) return;
      setting.set("porch-stale-reload", hour);
      event.preventDefault();
      window.location.reload();
    });
    // No long-press menu on pictures and posts (never inside a typing place: on Android that menu has
    // Select, Cut, Copy and Paste). A screenshot key briefly covers the screen.
    document.addEventListener("contextmenu", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
      event.preventDefault();
    });
    document.addEventListener("keyup", (event) => {
      if (event.key !== "PrintScreen") return;
      const cover = document.createElement("div");
      cover.setAttribute("aria-hidden", "true");
      cover.style.cssText = "position:fixed;inset:0;z-index:9999;background:#000";
      document.body.appendChild(cover);
      after("print-cover", 800, () => cover.remove());
    });
    // At the very start, Back warns once before leaving Porchbook.
    guardStart();
    keepAlertsCurrent();
    // Once the first screen is up and the phone is quiet, fetch the main tabs' screens in the background:
    // switching tabs is then instant, and they're kept for use without data.
    after("warm-tabs", 4000, () => {
      for (const path of ["/", "/next", "/offices", "/read", "/messages", "/manage"] as const) {
        const byPath = router.routesByPath as unknown as Record<string, { id?: string } | undefined>;
        const route = byPath[path] ?? byPath[`${path}/`];
        // Never the screen on show: loading its file again would start it afresh.
        const showing = router.state.matches.some((match) => match.routeId === route?.id);
        if (route && !showing) Promise.resolve(router.loadRouteChunk(route as never)).catch((error) => reportProblem(`start:warm ${path}`, error));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

let warmedFor = "";

/** Once per person: today's devotional and the Read screens are fetched while there's data. */
export function useWarmForPerson(userId: string, seed: Seed) {
  const router = useRouter();
  useEffect(() => {
    if (!userId || warmedFor === userId) return;
    warmedFor = userId;
    warmReading(userId, seed);
    after("warm-read", 9000, () => {
      if (navigator.onLine === false) return;
      const warm = (what: string, work: Promise<unknown>) => void work.catch((error) => reportProblem(`start:warm ${what}`, error));
      warm("bible", router.preloadRoute({ to: "/read/bible" }));
      warm("devotional", router.preloadRoute({ to: "/read/devotional" }));
      warm("notebook", router.preloadRoute({ to: "/read/notebook" }));
      // A note opens and is written with no data too.
      warm("note", router.preloadRoute({ to: "/read/notebook/$noteId", params: { noteId: "new" } }));
      warm("pdf", import("@/screens/read/pdf-reader"));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
}
