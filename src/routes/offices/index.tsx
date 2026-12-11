import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/porch/frame";
import { OfficesList } from "@/components/porch/office-screens";
import { DeskHome } from "@/components/porch/office-desk-view";
import { shown } from "@/lib/porch/on-hold";

export const Route = createFileRoute("/offices/")({
  component: OfficesPage,
});

function OfficesPage() {
  // 12 Dec 2026 (Part B): the new front desk; the old list stays switched off (on-hold.ts: oldOffices).
  return <AppFrame>{shown("oldOffices") ? <OfficesList /> : <DeskHome />}</AppFrame>;
}
