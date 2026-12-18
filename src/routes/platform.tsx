import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { PlatformScreen } from "@/screens/platform/platform";

/** R6 (18 Dec 2026): the platform owner's Platform page. */
export const Route = createFileRoute("/platform")({
  component: () => (
    <AppFrame>
      <PlatformScreen />
    </AppFrame>
  ),
});
