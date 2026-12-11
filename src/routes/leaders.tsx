import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/porch/frame";
import { LeadersChat } from "@/components/porch/office-desk-view";

// 13 Dec 2026: the Church leaders chat (every office Head and the Lead admins). Opened from Chat → Groups.
export const Route = createFileRoute("/leaders")({
  component: LeadersPage,
});

function LeadersPage() {
  return (
    <AppFrame>
      <LeadersChat />
    </AppFrame>
  );
}
