import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { ServeScreen } from "@/screens/tour/serve";

/** R5 (18 Dec 2026): the Serve form, as its own page. */
export const Route = createFileRoute("/next/serve")({
  component: () => (
    <AppFrame>
      <ServeScreen />
    </AppFrame>
  ),
});
