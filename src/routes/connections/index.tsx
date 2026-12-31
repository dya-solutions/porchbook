import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { ConnectionsScreen, type ConnectTab } from "@/screens/connections/connections";

const TABS = ["connections", "requests", "find", "privacy"];

/** 31 Dec 2026: Connections (?tab=requests | find | privacy). */
export const Route = createFileRoute("/connections/")({
  validateSearch: (search: Record<string, unknown>): { tab?: ConnectTab } =>
    typeof search.tab === "string" && TABS.includes(search.tab) ? { tab: search.tab as ConnectTab } : {},
  component: ConnectionsPage,
});

function ConnectionsPage() {
  const { tab } = Route.useSearch();
  return (
    <AppFrame>
      <ConnectionsScreen tab={tab} />
    </AppFrame>
  );
}
