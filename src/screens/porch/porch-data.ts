// R2 (16 Dec 2026, REBUILD-PLAN.md rule 2): everything the porch screens load, through the shared data
// layer only. Keys start with "porch:", so `refreshData("porch:")` freshens every porch screen.

import { useRef } from "react";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { useData } from "@/lib/data/use-data";
import { refreshData, setData } from "@/lib/data/store";
import { phoneGet, phoneSet } from "@/lib/data/phone";
import { reportProblem } from "@/lib/data/problems";
import { seedOf, type Seed } from "@/frame/frame-data";
import { getFeed, getOnePost, listPeople } from "@/lib/porch/api";
import { bellCount, bellNotes } from "@/lib/porch/notes";
import { myAdminLevel } from "@/lib/porch/admin-levels";
import { waitingJoinCount } from "@/lib/porch/membership";
import { getRhema } from "@/lib/porch/rhema";
import { findPorches, myPorchPublicPosts, porchPage, publicFeed, publicPostById } from "@/lib/porch/public-porch";
import { publicComments } from "@/lib/porch/public-comments";
import type { FeedFilter, FeedPage, Post } from "@/lib/porch/model";

/** The person signed in, and what the server functions still ask for (their name and picture). */
export function useMe(): { id: string; seed: Seed } {
  const user = useCurrentUser();
  return { id: user?.id ?? "", seed: seedOf(user) };
}

/** Keeps the latest seed for loaders without making it part of the question. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

// ---------------- My porch ----------------

export const feedKey = (me: string, filter: FeedFilter, mine: boolean) => `porch:feed:${me}:${filter}:${mine ? "mine" : "all"}`;

/** The first page of the feed. Kept on the phone, so it shows at once and with no data. */
export function useFeed(me: string, seed: Seed, filter: FeedFilter, mine: boolean) {
  const latest = useLatest(seed);
  return useData<FeedPage>(me ? feedKey(me, filter, mine) : null, () => getFeed({ data: { filter, before: null, mine, ...latest.current } }), {
    phone: true,
    fresh: 30_000,
    what: "the porch",
  });
}

/** An older page of the feed (Older posts). */
export function olderPosts(filter: FeedFilter, mine: boolean, before: string, seed: Seed) {
  return getFeed({ data: { filter, before, mine, ...seed } });
}

/** "Mine" (my posts first) is remembered for this person. */
export const mineChoice = {
  get: () => phoneGet<boolean>("porch-mine") === true,
  set: (on: boolean) => phoneSet("porch-mine", on),
};

/**
 * After a change to one post: every feed on screen freshens, and `onFresh` gets the post as it is now
 * (for screens holding it outside the first page: older pages, the bell's post). Returns false if the
 * post is gone.
 */
export async function freshenPost(postId: number, onFresh?: (post: Post | null) => void) {
  void refreshData("porch:feed:");
  if (!onFresh) return;
  try {
    const result = await getOnePost({ data: { postId } });
    onFresh(result.ok ? result.post : null);
  } catch (error) {
    // The feed itself is freshening; the post on screen stays as it was, and the trouble is reported.
    reportProblem("porch:freshen-post", error);
  }
}

/** One post (opened from the bell). */
export function usePost(postId: number) {
  return useData(postId ? `porch:post:${postId}` : null, async () => {
    const result = await getOnePost({ data: { postId } });
    return result.ok ? result.post : null;
  }, { what: "this post" });
}
export function putPost(post: Post) {
  setData<Post | null>(`porch:post:${post.id}`, () => post);
}

/** Moderators and Lead admins may remove anyone's post. Asked once a visit. */
export function useCanModerate(me: string) {
  const level = useData(me ? `porch:level:${me}` : null, () => myAdminLevel(), { fresh: 10 * 60_000, what: "your admin level" });
  return Boolean(level.data?.moderator);
}

/** Admins: people waiting to join (kept live, like the bell). */
export function useWaitingToJoin(me: string) {
  const waiting = useData(me ? `porch:waiting:${me}` : null, () => waitingJoinCount(), { live: 60_000, liveHidden: 0, what: "who's waiting to join" });
  return waiting.data?.count ?? 0;
}

/** Everyone in the church (for "Ask someone"), loaded only when needed. */
export function usePeople(me: string, seed: Seed, wanted: boolean) {
  const latest = useLatest(seed);
  return useData(wanted && me ? `porch:people:${me}` : null, () => listPeople({ data: latest.current }), { fresh: 5 * 60_000, what: "the people in your church" });
}

/** The church's Rhemaclip (the same key the old Rhema screens freshen: "getRhema"). */
export function useRhema(me: string, seed: Seed) {
  const latest = useLatest(seed);
  return useData(me ? `getRhema:${me}` : null, () => getRhema({ data: latest.current }), { fresh: 5 * 60_000, what: "the Rhemaclip" });
}
/** One clip setting: a new clip, or new times, counts as unseen again. */
export function rhemaStamp(clip: { videoId: string | null; start: number; end: number | null; updatedAt: string | null } | null | undefined) {
  return clip?.videoId ? `${clip.videoId}|${clip.start}|${clip.end ?? ""}|${clip.updatedAt ?? ""}` : "";
}
export const rhemaSeen = {
  get: () => phoneGet<string>("rhema-seen") ?? "",
  set: (stamp: string) => phoneSet("rhema-seen", stamp),
};

// ---------------- The bell ----------------

/** The bell's count: every 2 minutes on screen, paused in the background. */
/** As quick as Chat's unread count: every 10 s while Porchbook is on screen, every minute while hidden. */
export function useBell(me: string) {
  return useData(me ? `porch:bell:${me}` : null, () => bellCount(), { live: 10_000, liveHidden: 60_000, fresh: 5_000, what: "your notifications" });
}
export function useBellNotes(me: string, open: boolean) {
  return useData(open && me ? `porch:bell-notes:${me}` : null, () => bellNotes({ data: {} }), { fresh: 0, live: 10_000, what: "your notifications" });
}
export function earlierNotes(before: string) {
  return bellNotes({ data: { before } });
}

// ---------------- The public porch ----------------

/** The church someone with no church asked to join, from Find porches (the join form opens on Porch). */
export function keepJoinPorch(id: number) {
  phoneSet("join-porch", id || 0);
}
export function keptJoinPorch(): number {
  return phoneGet<number>("join-porch") ?? 0;
}

export function usePublicFeed(me: string) {
  return useData(me ? `porch:public:${me}` : null, () => publicFeed(), { phone: true, what: "the public porch" });
}
export function useFind(me: string, query: string, country: string, type: string) {
  return useData(me ? `porch:find:${query}|${country}|${type}` : null, () => findPorches({ data: { query, country, type } }), { fresh: 60_000, what: "porches" });
}
export function usePorchPage(porchId: number) {
  return useData(porchId ? `porch:page:${porchId}` : null, () => porchPage({ data: { porchId } }), { what: "this porch" });
}
export function usePublicPost(postId: number) {
  return useData(postId ? `porch:public-post:${postId}` : null, () => publicPostById({ data: { postId } }), { what: "this post" });
}
export function useDesk(porchId: number, direct: boolean) {
  return useData(`porch:desk:${porchId}:${direct ? "direct" : "acting"}`, () => myPorchPublicPosts({ data: direct ? { porchId } : {} }), { what: "its public posts" });
}
/** 23 Dec 2026: one post's comments; `limit` grows with "Show more" (the list stays on screen meanwhile). */
export function usePublicComments(postId: number, limit: number) {
  return useData(postId ? `porch:comments:${postId}:` : null, () => publicComments({ data: { postId, limit } }), { live: 60_000, liveHidden: 0, what: "the comments" });
}
/** After following, posting publicly or reacting: every public screen freshens. */
export function freshenPublic() {
  return refreshData("porch:public").then(() => Promise.all([refreshData("porch:find:"), refreshData("porch:page:"), refreshData("porch:desk:")]));
}
