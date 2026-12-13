import { forgetShared, shared } from "@/lib/porch/shared-call";
// 10 Dec 2026: for the bottom bar. Is this person a platform owner, and how many porches are waiting?
// Counts again every 2 minutes, when the phone comes back to Porchbook, and after Approve/Decline.
import { useEffect, useState } from "react";
import { platformCount } from "@/lib/porch/platform";

export const PLATFORM_CHANGED = "porch-platform-changed";

export function usePlatformCount(userId: string | undefined) {
  const [state, setState] = useState({ owner: false, waiting: 0, for: "" });
  useEffect(() => {
    if (!userId) return;
    let cancel = false;
    const load = () =>
      shared(`platformCount:${userId}`, () => platformCount())
        .then((r) => !cancel && setState({ owner: r.owner, waiting: r.waiting, for: userId }))
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(() => document.visibilityState === "visible" && load(), 120_000);
    const back = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", back);
    const changed = () => {
      forgetShared(`platformCount:${userId}`);
      void load();
    };
    window.addEventListener(PLATFORM_CHANGED, changed);
    return () => {
      cancel = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener(PLATFORM_CHANGED, changed);
    };
  }, [userId]);
  // 13 Dec 2026: an answer about another account never counts (the Platform tab showed for both accounts).
  return state.for === userId ? { owner: state.owner, waiting: state.waiting } : { owner: false, waiting: 0 };
}
