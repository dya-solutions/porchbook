import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { FILTERS, type FeedFilter } from "@/lib/porch/model";
import { PorchScreen } from "@/screens/porch/porch-screen";

/** The Porch tab: My porch and the Public porch. R2: the rebuilt screen (screens/porch/). */
export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { room: FeedFilter; view?: "public" } => {
    const room = typeof search.room === "string" ? search.room : "all";
    return {
      room: (FILTERS as readonly string[]).includes(room) ? (room as FeedFilter) : "all",
      ...(search.view === "public" ? { view: "public" as const } : {}),
    };
  },
  component: Home,
});

function Home() {
  const { room, view } = Route.useSearch();
  return (
    <AppFrame>
      <PorchScreen room={room} view={view === "public" ? "public" : "mine"} />
    </AppFrame>
  );
}
