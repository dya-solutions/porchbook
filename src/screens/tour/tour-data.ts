// R5 (18 Dec 2026): the Tour's data on the shared data layer: events (with travel, hotels and the
// guest board), my groups and who can lead them, and the Serve form. Shared, kept fresh, retried by
// itself; the events list is kept on the phone so it opens at once and with no data.

import { useRef } from "react";
import { useData } from "@/lib/data/use-data";
import { refreshData } from "@/lib/data/store";
import { eventHotels, guestBoard, listEvents } from "@/lib/porch/events";
import { listLeaders, myGroups } from "@/lib/porch/groups";
import { listPeople } from "@/lib/porch/api";
import { loadServe } from "@/lib/porch/serve";
import type { Seed } from "@/lib/porch/model";

function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

export const eventsKey = (me: string) => `tour:events:${me}`;

/** Upcoming and past events, whether I'm a founder (can add and edit) and on the guest board team. */
export function useEvents(me: string) {
  return useData(me ? eventsKey(me) : null, () => listEvents(), { phone: true, fresh: 30_000, what: "the events" });
}

/** An event's hotels and rooms. */
export function useHotels(me: string, eventId: number) {
  return useData(me && eventId ? `tour:hotels:${me}:${eventId}` : null, async () => (await eventHotels({ data: { eventId } })).hotels, {
    fresh: 30_000,
    what: "the hotels",
  });
}

/** The teams' guest board for an event (who's coming, arriving when, which rooms wait for approval). */
export function useGuestBoard(me: string, eventId: number) {
  return useData(me && eventId ? `tour:board:${me}:${eventId}` : null, async () => {
    const result = await guestBoard({ data: { eventId } });
    if (!result.ok) throw new Error(result.error);
    return result;
  }, { fresh: 20_000, what: "the guest board" });
}

/** After a change to an event, its travel, hotels or rooms. */
export function freshenEvents() {
  void refreshData("tour:events:");
  void refreshData("tour:hotels:");
  void refreshData("tour:board:");
}

/** My groups, and whether I can start one (a Leader) or choose Leaders (a founder). */
export function useMyGroups(me: string, seed: Seed) {
  const latest = useLatest(seed);
  return useData(me ? `tour:groups:${me}` : null, () => myGroups({ data: latest.current }), { phone: true, fresh: 30_000, what: "your groups" });
}

/** For founders choosing Leaders: everyone, and who leads now. */
export function useLeaders(me: string, seed: Seed, on: boolean) {
  const latest = useLatest(seed);
  return useData(me && on ? `tour:leaders:${me}` : null, async () => {
    const [list, lead] = await Promise.all([listPeople({ data: latest.current }), listLeaders()]);
    return {
      people: list.people.map((person) => ({ userId: person.userId, displayName: person.displayName, imageUrl: person.imageUrl ?? null })),
      leaders: lead.leaderIds,
    };
  }, { fresh: 30_000, what: "the people" });
}

export function freshenGroups() {
  void refreshData("tour:groups:");
  void refreshData("tour:leaders:");
  void refreshData("chat:");
}

/** My Serve form (as I last sent it), and whether I can download everyone's. */
export function useServe(me: string, seed: Seed) {
  const latest = useLatest(seed);
  return useData(me ? `tour:serve:${me}` : null, () => loadServe({ data: latest.current }), { fresh: 60_000, what: "the Serve form" });
}
