import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { LeadersChat } from "@/screens/offices/leaders";

// The Church leaders chat (every office Head and the Lead admins). Opened from Chat → Groups.
export const Route = createFileRoute("/leaders")({
  component: () => (
    <AppFrame>
      <LeadersChat />
    </AppFrame>
  ),
});
