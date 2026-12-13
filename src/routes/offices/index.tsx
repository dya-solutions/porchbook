import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/porch/frame";
import { DeskHome } from "@/components/porch/office-desk-view";

export const Route = createFileRoute("/offices/")({
  component: OfficesPage,
});

function OfficesPage() {
  // 12 Dec 2026 (Part B): the new front desk; the old list stays switched off (on-hold.ts: oldOffices).
  return <AppFrame><DeskHome /></AppFrame>;
}
