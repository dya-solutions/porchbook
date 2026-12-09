import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/porch/frame";
import { InviteView } from "@/components/porch/invite-view";

export const Route = createFileRoute("/invite")({
  component: InvitePage,
});

function InvitePage() {
  return (
    <AppFrame>
      <InviteView />
    </AppFrame>
  );
}
