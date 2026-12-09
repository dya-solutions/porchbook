import { createFileRoute, redirect } from "@tanstack/react-router";
import { shown } from "@/lib/porch/on-hold";
import { AppFrame } from "@/components/porch/frame";
import { PorchSettings } from "@/components/porch/porch-settings";

/** Porch settings, for the porch's admins (Stage 4c): theme and Tour doors. */
export const Route = createFileRoute("/porch-settings")({
  // 9 Dec 2026: this page is now part of Manage (old links and alerts land there).
  beforeLoad: () => {
    if (!shown("oldAdminEntries")) throw redirect({ to: "/manage", search: { s: "settings" } as never });
  },
  component: () => (
    <AppFrame>
      <PorchSettings />
    </AppFrame>
  ),
});
