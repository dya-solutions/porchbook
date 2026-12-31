// 31 Dec 2026 (JT): everything Connections loads, through the shared data layer only (REBUILD-PLAN.md
// rule 2). Keys start with "connect:", so `refreshData("connect:")` freshens every Connections screen.
import { useData } from "@/lib/data/use-data";
import { refreshData } from "@/lib/data/store";
import { connectHome, findPeople, personCard } from "@/lib/porch/connections";
import { pingInbox } from "@/lib/porch/inbox-events";

/** My connections, requests, settings and blocked list. */
export function useConnectHome(me: string) {
  return useData(me ? `connect:home:${me}` : null, () => connectHome(), {
    live: 15_000,
    liveHidden: 60_000,
    fresh: 5_000,
    what: "your connections",
  });
}

/** People found by username (asked only once two letters are typed). */
export function useFindPeople(me: string, q: string) {
  const clean = q.trim().replace(/^@/, "").toLowerCase();
  return useData(me && clean.length >= 2 ? `connect:find:${me}:${clean}` : null, () => findPeople({ data: { q: clean } }), {
    fresh: 10_000,
    what: "people with that username",
  });
}

/** One person's card, and the conversation once connected (every 3 s while it's open). */
export function usePerson(me: string, username: string) {
  return useData(me && username ? `connect:person:${me}:${username.toLowerCase()}` : null, () => personCard({ data: { username } }), {
    live: 3_000,
    liveHidden: 30_000,
    fresh: 2_000,
    what: "this person",
  });
}

/** After any change: every Connections screen, the chat list and the Chat tab's count ask again. */
export function freshenConnections() {
  void refreshData("connect:");
  void refreshData("chat:list:");
  pingInbox();
}
