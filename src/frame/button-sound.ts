// R9 (22 Dec 2026): the church's button sound (chosen in Manage → Sounds) is loaded once someone is
// signed in. The player itself is lib/porch/button-sound-play.ts.
import { useEffect } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { ensureButtonSound } from "@/lib/porch/button-sound-play";

export function useButtonSound() {
  const { user } = useCurrentUserState();
  const id = user?.id ?? "";
  const displayName = user?.displayName ?? "";
  const email = user?.primaryEmail ?? null;
  const imageUrl = user?.profileImageUrl ?? null;
  useEffect(() => {
    if (id) void ensureButtonSound({ displayName, email, imageUrl });
  }, [id, displayName, email, imageUrl]);
}
