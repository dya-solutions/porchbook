import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { DevotionalScreen } from "@/screens/read/devotional";

// R4 (17 Dec 2026): today's devotional (?write=1: an admin writes one).
export const Route = createFileRoute("/read/devotional")({
  validateSearch: (search: Record<string, unknown>): { write?: 1 } => (search.write === 1 || search.write === "1" ? { write: 1 } : {}),
  component: DevotionalRoute,
});

function DevotionalRoute() {
  const { write } = Route.useSearch();
  return (
    <AppFrame>
      <DevotionalScreen write={write === 1} />
    </AppFrame>
  );
}
