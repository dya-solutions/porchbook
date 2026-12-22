// R8 (22 Dec 2026): where the signed-in person stands (email confirmed? in a church? waiting? details
// missing? acting as a ministry?), on the shared data layer.
//
// Filed under the person's own id, so when one person's sign-in ends and another signs in on the same
// phone, the second person never sees the first person's account for a moment (the old copy was one
// shared value for whoever was signed in).

import { useEffect } from "react";
import { accountState } from "@/lib/porch/membership";
import { refreshData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { keepJoinCode } from "@/screens/sign-in/join-code";

export type Account = Awaited<ReturnType<typeof accountState>>;

const KEY = "account";

/** The signed-in person's account (null until known). */
export function useAccount(userId: string | undefined): Account | null {
  const user = useCurrentUser();
  const seed = { displayName: user?.displayName ?? "", email: user?.primaryEmail ?? null };
  const account = useData(userId ? `${KEY}:${userId}` : null, () => accountState({ data: seed }), { fresh: 60_000, what: "your account" });
  const value = account.data ?? null;
  // 13 Dec 2026: already in a church, or already asked to join one: no saved invite is needed any more.
  useEffect(() => {
    if (value?.member || value?.waiting) keepJoinCode("");
  }, [value?.member, value?.waiting]);
  return value;
}

/** Ask again (after confirming the email, asking to join, saving details…). */
export function reloadAccount() {
  void refreshData(`${KEY}:`);
}
