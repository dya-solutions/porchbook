import { createFileRoute, redirect } from "@tanstack/react-router";
import { shown } from "@/lib/porch/on-hold";
import { AppFrame } from "@/components/porch/frame";
import { BranchesPanel } from "@/components/porch/branches-panel";

/** Stage 7: Porch settings → Branches (a church's Lead admin). */
export const Route = createFileRoute("/porch-branches")({
  // 9 Dec 2026: this page is now part of Manage (old links and alerts land there).
  beforeLoad: () => {
    if (!shown("oldAdminEntries")) throw redirect({ to: "/manage", search: { s: "settings", f: "branches" } as never });
  },
  component: () => (
    <AppFrame>
      <BranchesPanel />
    </AppFrame>
  ),
});
