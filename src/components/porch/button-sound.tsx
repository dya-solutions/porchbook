// R6 (18 Dec 2026): the founder's sound setter moved to screens/manage/sounds.tsx; this file keeps
// only the frame's hook that loads the church's sounds once someone is signed in.
import { useEffect } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { ensureButtonSound } from "@/lib/porch/button-sound-play";

export function useButtonSound() {
  const { user } = useCurrentUserState();
  const seed = {
    displayName: user?.displayName ?? "",
    email: user?.primaryEmail ?? null,
    imageUrl: user?.profileImageUrl ?? null,
  };

  useEffect(() => {
    if (!user?.id) return;
    void ensureButtonSound(seed);
  }, [user?.id, seed.displayName, seed.email, seed.imageUrl]);
}
