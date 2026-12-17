import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { EventsScreen } from "@/screens/tour/events";

/** R5 (18 Dec 2026): Events, Upcoming and Past. */
export const Route = createFileRoute("/next/events/")({
  component: () => (
    <AppFrame>
      <EventsScreen />
    </AppFrame>
  ),
});
