import { createFileRoute, redirect } from "@tanstack/react-router";
import { shown } from "@/lib/porch/on-hold";
import { AppFrame } from "@/components/porch/frame";
import { AdminsPanel } from "@/components/porch/admins-panel";

/** Stage 5d: Porch settings → Admins (every admin can look; Lead admins change them). */
export const Route = createFileRoute("/porch-admins")({
  // 9 Dec 2026: this page is now part of Manage (old links and alerts land there).
  beforeLoad: () => {
    if (!shown("oldAdminEntries")) throw redirect({ to: "/manage", search: { s: "settings", f: "admins" } as never });
  },
  component: () => (
    <AppFrame>
      <AdminsPanel />
    </AppFrame>
  ),
});
