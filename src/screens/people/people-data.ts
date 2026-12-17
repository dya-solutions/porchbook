// R5 (18 Dec 2026): People, profiles and Your account on the shared data layer (REBUILD-PLAN.md rule 2).
// Every answer is shared, kept fresh, retried by itself, and (where it helps) kept on the phone for the
// person signed in, so the screens open at once and with no data.

import { useRef } from "react";
import { useData } from "@/lib/data/use-data";
import { refreshData } from "@/lib/data/store";
import { listPorch } from "@/lib/porch/roll";
import { getPerson } from "@/lib/porch/api";
import { getMyFace } from "@/lib/porch/faces";
import { amIFounder } from "@/lib/porch/password-reset";
import { memberDetailsOf, myDetails } from "@/lib/porch/membership";
import { myPorches } from "@/lib/porch/porch-join";
import type { PersonPage, Seed } from "@/lib/porch/model";

function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

export type PeopleRow = { userId: string; displayName: string; imageUrl: string | null; offices: string };

/** Everyone in my church (the People list). Kept on the phone. */
export function usePeople(me: string, seed: Seed) {
  const latest = useLatest(seed);
  return useData<PeopleRow[]>(me ? `people:list:${me}` : null, async () => (await listPorch({ data: latest.current })).people as PeopleRow[], {
    phone: true,
    fresh: 60_000,
    what: "the people",
  });
}

export const personKey = (me: string, userId: string) => `people:page:${me}:${userId}`;

/** Someone's page: their profile and recent posts. */
export function usePerson(me: string, seed: Seed, userId: string) {
  const latest = useLatest(seed);
  return useData<PersonPage>(me && userId ? personKey(me, userId) : null, () => getPerson({ data: { userId, ...latest.current } }), {
    phone: true,
    fresh: 30_000,
    what: "this page",
  });
}

/** My own photo, shared by the top bar and my page, so a change shows everywhere at once. */
export function useMyFace(me: string | undefined) {
  const face = useData<string | null>(me ? `people:face:${me}` : null, async () => (await getMyFace()).imageUrl ?? null, {
    phone: true,
    fresh: 5 * 60_000,
    what: "your photo",
  });
  return face.data ?? null;
}

/** Church admins only: a member's details (full name, phone, city, email). Null for everyone else. */
export function useMemberDetails(me: string, userId: string) {
  return useData(me && userId ? `people:details:${me}:${userId}` : null, async () => {
    const result = await memberDetailsOf({ data: { userId } });
    return result.ok ? { details: result.details, email: result.email } : null;
  }, { fresh: 60_000, what: "their details" });
}

/** Am I a founder (a church admin who can take down someone's photo)? */
export function useFounder(me: string) {
  return useData(me ? `people:founder:${me}` : null, async () => (await amIFounder()).founder, { phone: true, fresh: 5 * 60_000, what: "your admin role" });
}

/** My details (full name, phone, city, username, "show my church"). */
export function useMyDetails(me: string) {
  return useData(me ? `people:mine:${me}` : null, () => myDetails(), { fresh: 30_000, what: "your details" });
}

/** The porches I run, and where each stands. */
export function useMyPorches(me: string) {
  return useData(me ? `people:porches:${me}` : null, () => myPorches(), { phone: true, fresh: 60_000, what: "your porches" });
}

/** After a change to someone's page or photo. */
export function freshenPeople() {
  void refreshData("people:");
}
