import { createFileRoute, redirect } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { TourScreen } from "@/screens/tour/tour";

/** R5 (18 Dec 2026): the Tour doors. Old links (?door=events|serve|groups) go to the door's own page. */
export const Route = createFileRoute("/next/")({
  validateSearch: (search: Record<string, unknown>): { door?: string } =>
    typeof search.door === "string" && /^[a-z0-9]{2,12}$/.test(search.door) ? { door: search.door } : {},
  beforeLoad: ({ search }) => {
    if (search.door === "events") throw redirect({ to: "/next/events", replace: true });
    if (search.door === "serve") throw redirect({ to: "/next/serve", replace: true });
    if (search.door === "groups") throw redirect({ to: "/groups", replace: true });
  },
  component: () => (
    <AppFrame>
      <TourScreen />
    </AppFrame>
  ),
});
