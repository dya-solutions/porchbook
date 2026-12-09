import { createFileRoute, redirect } from "@tanstack/react-router";
import { shown } from "@/lib/porch/on-hold";
import { AppFrame } from "@/components/porch/frame";
import { RollView } from "@/components/porch/roll-view";

export const Route = createFileRoute("/roll")({
  // 9 Dec 2026: this page is now part of Manage (old links and alerts land there).
  beforeLoad: () => {
    if (!shown("oldAdminEntries")) throw redirect({ to: "/manage", search: { s: "members" } as never });
  },
  component: RollPage,
});

function RollPage() {
  return (
    <AppFrame>
      <RollView />
    </AppFrame>
  );
}
