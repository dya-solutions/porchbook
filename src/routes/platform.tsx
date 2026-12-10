import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/porch/frame";
import { PorchApprovals } from "@/components/porch/porch-approvals";

/** 10 Dec 2026: the platform owner's Platform section (waiting porches, all porches, owner tools). */
export const Route = createFileRoute("/platform")({
  component: () => (
    <AppFrame>
      <PorchApprovals />
    </AppFrame>
  ),
});
