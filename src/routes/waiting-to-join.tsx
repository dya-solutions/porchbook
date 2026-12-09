import { createFileRoute, redirect } from "@tanstack/react-router";
import { shown } from "@/lib/porch/on-hold";
import { AppFrame } from "@/components/porch/frame";
import { WaitingList } from "@/components/porch/member-pages";

/** Stage 5c. */
export const Route = createFileRoute("/waiting-to-join")({
  // 9 Dec 2026: this page is now part of Manage (old links and alerts land there).
  beforeLoad: () => {
    if (!shown("oldAdminEntries")) throw redirect({ to: "/manage", search: { s: "members", f: "waiting" } as never });
  },
  component: () => (
    <AppFrame>
      <WaitingList />
    </AppFrame>
  ),
});
