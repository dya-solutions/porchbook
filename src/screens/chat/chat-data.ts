// R3 (17 Dec 2026, REBUILD-PLAN.md rule 2): everything Chat loads, through the shared data layer only.
// Keys start with "chat:", so `refreshData("chat:")` freshens every chat screen. Everything live runs on
// the shared clock (lib/data/live.ts): quick while Porchbook is on screen, slower while it's hidden.

import { useRef } from "react";
import { useData } from "@/lib/data/use-data";
import { peek, refreshData, setData } from "@/lib/data/store";
import { phoneGet, phoneSet } from "@/lib/data/phone";
import type { Seed } from "@/frame/frame-data";
import { getThread, listPeople, listThreads } from "@/lib/porch/api";
import { getGroup, listGroupAccounts, myGroups, openPlainGroup, type GroupPage, type PlainGroup } from "@/lib/porch/groups";
import { myOfficeChats, type OfficeChat } from "@/lib/porch/offices";
import { myLeadersChat, type LeadersRow } from "@/lib/porch/office-desk";
import type { PublicProfile, ThreadPage, ThreadSummary } from "@/lib/porch/model";

/** Keeps the latest seed for loaders without making it part of the question. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

// ---------------- The chat list ----------------

export type ChatLists = { threads: ThreadSummary[]; groups: PlainGroup[]; offices: OfficeChat[]; leaders: LeadersRow | null };

/**
 * People, groups, offices and (for leaders) the Church leaders row, in one answer. Kept on the phone so
 * the list shows at once and with no data; as quick as the Chat tab's unread count while on screen.
 */
export function useChatLists(me: string, seed: Seed) {
  const latest = useLatest(seed);
  return useData<ChatLists>(
    me ? `chat:list:${me}` : null,
    async () => {
      const [threads, groups, offices, leaders] = await Promise.all([
        listThreads({ data: latest.current }),
        myGroups({ data: { ...latest.current, chat: true } }),
        myOfficeChats(),
        myLeadersChat(),
      ]);
      return { threads: threads.threads, groups: groups.groups, offices, leaders };
    },
    { live: 10_000, liveHidden: 60_000, fresh: 5_000, phone: true, what: "your chats" },
  );
}

/** Everyone in the church (for a new message and for adding people to a group). Only asked when needed. */
export function usePeople(me: string, seed: Seed, wanted: boolean) {
  const latest = useLatest(seed);
  return useData<PublicProfile[]>(wanted && me ? `chat:people:${me}` : null, async () => (await listPeople({ data: latest.current })).people, {
    fresh: 5 * 60_000,
    what: "the people in your church",
  });
}

/** The small "Turn on alerts" card, once closed, stays closed for this person on this phone. */
export const alertsCard = {
  closed: () => phoneGet<boolean>("chat-alerts-closed") === true,
  close: () => phoneSet("chat-alerts-closed", true),
};

// ---------------- One-to-one conversations ----------------

export const threadKey = (me: string, userId: string) => `chat:thread:${me}:${userId}`;

/**
 * One conversation. Every 3 s while it's on screen (new messages, "is responding…", ticks), every 30 s
 * in the background. Its photo links are signed for this person and short-lived (R3 private files).
 */
export function useThread(me: string, userId: string, seed: Seed) {
  const latest = useLatest(seed);
  return useData<ThreadPage>(me && userId ? threadKey(me, userId) : null, () => getThread({ data: { userId, ...latest.current } }), {
    live: 3_000,
    liveHidden: 30_000,
    fresh: 2_000,
    what: "this conversation",
  });
}

/**
 * An open conversation is read: its unread count in the chat list goes at once (the list beside it on a
 * tablet or computer too), and the Chat tab's count asks again. Safe to call on every refresh.
 */
export function markThreadRead(me: string, userId: string) {
  const key = `chat:list:${me}`;
  const lists = peek<ChatLists>(key).data;
  if (!lists?.threads.some((thread) => thread.otherUserId === userId && thread.unread > 0)) return;
  setData<ChatLists>(key, (old) => (old ? { ...old, threads: old.threads.map((thread) => (thread.otherUserId === userId ? { ...thread, unread: 0 } : thread)) } : (old as unknown as ChatLists)));
  void refreshData(`frame:inbox:${me}`);
}

/** After a change: this conversation and the chat list ask again. */
export function freshenThread(me: string, userId: string) {
  void refreshData(threadKey(me, userId));
  void refreshData(`chat:list:${me}`);
}

// ---------------- Groups ----------------

export const groupKey = (me: string, id: number) => `chat:group:${me}:${id}`;

/** A group's conversation (null when it isn't this person's). Every 5 s on screen, 30 s hidden. */
export function useGroup(me: string, id: number, seed: Seed) {
  const latest = useLatest(seed);
  return useData<GroupPage | null>(me && id ? groupKey(me, id) : null, () => getGroup({ data: { id, ...latest.current } }), {
    live: 5_000,
    liveHidden: 30_000,
    fresh: 2_000,
    what: "this group",
  });
}

/** Group info: who's in it, and what this person may do (add, remove, leave). */
export function useGroupInfo(me: string, id: number, seed: Seed, open: boolean) {
  const latest = useLatest(seed);
  return useData(open && me && id ? `chat:group-info:${me}:${id}` : null, () => openPlainGroup({ data: { id, ...latest.current } }), {
    fresh: 0,
    what: "the group's details",
  });
}

/** The group's accountability (its leader and the developer only). */
export function useGroupAccounts(me: string, id: number, wanted: boolean) {
  return useData(wanted && me && id ? `chat:group-accounts:${me}:${id}` : null, () => listGroupAccounts({ data: { groupId: id } }), {
    fresh: 0,
    what: "the group's accountability",
  });
}

/** After a change to a group: its conversation, its info, its accounts and the chat list ask again. */
export function freshenGroup(me: string, id: number) {
  void refreshData(groupKey(me, id));
  void refreshData(`chat:group-info:${me}:${id}`);
  void refreshData(`chat:group-accounts:${me}:${id}`);
  void refreshData(`chat:list:${me}`);
}
