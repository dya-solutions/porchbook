// R1 (16 Dec 2026): everything the frame needs from the server, on the shared data layer and the shared
// clock (REBUILD-PLAN.md rules 2-4). No fetching of its own, no timers of its own, no swallowed errors.

import { useEffect, useRef, useState } from "react";
import type { AppUser } from "@/lib/auth/use-current-user";
import { useData } from "@/lib/data/use-data";
import { refreshData } from "@/lib/data/store";
import { after, every } from "@/lib/data/live";
import { reportProblem } from "@/lib/data/problems";
import { inboxUnread } from "@/lib/porch/api";
import { porchStanding } from "@/lib/porch/roll";
import { manageAccess, manageOverview, type ManageAccess } from "@/lib/porch/manage";
import { platformCount } from "@/lib/porch/platform";
import { INBOX_EVENT } from "@/lib/porch/inbox-events";
import { isDoNotDisturb, startPresence } from "@/lib/porch/presence-store";
import { refreshMessageSound, ringForUnread } from "@/lib/porch/message-sound-play";
import { alertsSupported, pushIsArmed } from "@/lib/porch/alerts";
import { setEveryonesCalls, someoneRinging } from "@/lib/calls/choice";

export type Seed = { displayName: string; email: string | null; imageUrl: string | null };

export function seedOf(user: AppUser | null): Seed {
  return { displayName: user?.displayName ?? "", email: user?.primaryEmail ?? null, imageUrl: user?.profileImageUrl ?? null };
}

/**
 * Unread private messages, for the Chat tab. Every 10 s on screen, once a minute in the background; an
 * open chat asks straight away (INBOX_EVENT). Also: someone ringing, the message ring, and a phone
 * notice when alerts aren't set up.
 */
export function useUnread(user: AppUser | null, pathname: string, inCall: boolean): number {
  const me = user?.id ?? "";
  const seed = seedOf(user);
  const seedRef = useRef(seed);
  seedRef.current = seed;
  // R7: with phone alerts allowed, messages and calls reach this phone as alerts, so Porchbook left open
  // in the background stops asking (and the database can sleep when nobody is using Porchbook).
  const alerted = alertsSupported() && Notification.permission === "granted";
  const inbox = useData(me ? `frame:inbox:${me}` : null, () => inboxUnread({ data: seedRef.current }), { live: 10_000, liveHidden: alerted ? 0 : 60_000, fresh: 5_000, what: "your messages" });

  const seen = useRef<number | null>(null);
  const reading = pathname.startsWith("/messages");
  const state = useRef({ reading, inCall });
  state.current = { reading, inCall };

  useEffect(() => {
    const result = inbox.data;
    if (!result) return;
    if (result.ring) someoneRinging();
    if ("calls" in result) setEveryonesCalls(result.calls === "new" ? "new" : "current");
    if (seen.current !== null && result.unread > seen.current && document.hidden && alertsSupported() && Notification.permission === "granted" && !pushIsArmed()) {
      const notice = new Notification("Porchbook", { body: "New private message", icon: "/icon-192.png?v=6", badge: "/badge-icon.png?v=6" });
      notice.onclick = () => {
        window.focus();
        window.location.assign("/messages");
      };
    }
    ringForUnread(result.unread, { reading: state.current.reading || isDoNotDisturb(), inCall: state.current.inCall });
    seen.current = result.unread;
  }, [inbox.data]);

  // Opening Chat quiets the ring at once.
  useEffect(() => {
    if (inbox.data) ringForUnread(inbox.data.unread, { reading: reading || isDoNotDisturb(), inCall });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reading]);

  useEffect(() => {
    if (!me) return;
    const ping = () => void refreshData(`frame:inbox:${me}`);
    window.addEventListener(INBOX_EVENT, ping);
    // Say "I'm here" to the porch (who's online), and keep the founder's message sound current.
    startPresence(seedRef.current, me);
    refreshMessageSound(seedRef.current).catch((error) => reportProblem("frame:message-sound", error));
    const stop = every("message-sound", 180_000, () => void refreshMessageSound(seedRef.current, true).catch((error) => reportProblem("frame:message-sound", error)), { hidden: 0 });
    return () => {
      window.removeEventListener(INBOX_EVENT, ping);
      stop();
    };
  }, [me]);

  return inbox.data?.unread ?? 0;
}

/** What this person may manage (null until known), for the Manage tab. Shared with the Manage screen. */
export function useManage(me: string): { access: ManageAccess | null; waiting: number } {
  const access = useData(me ? "manage:access" : null, () => manageAccess(), { fresh: 5 * 60_000, what: "Manage" });
  const value = access.data ?? null;
  const counts = Boolean(value?.ok && !value.acting && (value.sections.includes("members") || value.sections.includes("reports")));
  const overview = useData(counts ? "manage:overview" : null, () => manageOverview(), { live: 60_000, liveHidden: 0, what: "what's waiting" });
  const waiting = counts ? (overview.data?.waiting ?? 0) + (overview.data?.newReports ?? 0) : 0;
  return { access: value, waiting };
}

/** The platform owner's Platform tab, with porches waiting for approval. */
export function usePlatform(me: string): { owner: boolean; waiting: number } {
  const count = useData(me ? "platform:count" : null, () => platformCount(), { live: 120_000, liveHidden: 0, what: "Platform" });
  return { owner: Boolean(count.data?.owner), waiting: count.data?.waiting ?? 0 };
}

/** False once this person has been removed from their church. */
export function useRemoved(user: AppUser | null): boolean {
  const seedRef = useRef(seedOf(user));
  seedRef.current = seedOf(user);
  const standing = useData(user?.id ? "frame:standing" : null, () => porchStanding({ data: seedRef.current }), { fresh: 5 * 60_000, what: "your church" });
  return Boolean(standing.data?.removed);
}

/** Is a newer Porchbook published? Asks 20 s after starting, then every 4 minutes on screen. */
export function useNewVersion(): string {
  const [newer, setNewer] = useState("");
  useEffect(() => {
    const check = () => {
      void latestBuild().then((build) => {
        if (build && build !== __PORCH_BUILD__) setNewer(build);
      });
    };
    const cancelFirst = after("new-version:first", 20_000, check);
    const stop = every("new-version", 4 * 60_000, check, { hidden: 0 });
    return () => {
      cancelFirst();
      stop();
    };
  }, []);
  return newer;
}

/** The version the site serves now ("" when it can't be reached: no signal is not a problem). */
export async function latestBuild(): Promise<string> {
  try {
    const response = await fetch(`/api/build?t=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) {
      reportProblem("frame:new-version", new Error(`The version check answered ${response.status}`));
      return "";
    }
    return ((await response.json()) as { build?: string }).build ?? "";
  } catch (error) {
    reportProblem("frame:new-version", error);
    return "";
  }
}
