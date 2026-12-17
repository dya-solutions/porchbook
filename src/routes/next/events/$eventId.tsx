import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { EventScreen } from "@/screens/tour/event";

/** R5 (18 Dec 2026): one event's own page. */
export const Route = createFileRoute("/next/events/$eventId")({
  component: EventRoute,
});

function EventRoute() {
  const { eventId } = Route.useParams();
  return (
    <AppFrame>
      <EventScreen eventId={Number(eventId) || 0} />
    </AppFrame>
  );
}
