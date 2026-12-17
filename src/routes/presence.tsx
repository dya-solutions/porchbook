import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { PresenceScreen } from "@/screens/people/presence";

/** Who is on the porch. */
export const Route = createFileRoute("/presence")({
  component: () => (
    <AppFrame>
      <PresenceScreen />
    </AppFrame>
  ),
});
