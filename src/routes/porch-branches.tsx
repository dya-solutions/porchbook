import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/porch/frame";
import { BranchesPanel } from "@/components/porch/branches-panel";

/** Stage 7: Porch settings → Branches (a church's Lead admin). */
export const Route = createFileRoute("/porch-branches")({
  component: () => (
    <AppFrame>
      <BranchesPanel />
    </AppFrame>
  ),
});
