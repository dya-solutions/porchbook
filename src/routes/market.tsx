import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { MarketScreen, type MarketTab } from "@/screens/tour/market";
import type { MarketKind } from "@/lib/porch/market";

const TABS = ["service", "sale", "wanted", "job", "mine", "reports"];
const KINDS = ["service", "sale", "wanted", "job"];

/** 24 Dec 2026: Porch Market (?tab=, ?post= one post, ?add= a new post of a kind, ?edit= change my post). */
export const Route = createFileRoute("/market")({
  validateSearch: (search: Record<string, unknown>): { tab?: MarketTab; post?: number; add?: MarketKind; edit?: number } => ({
    ...(typeof search.tab === "string" && TABS.includes(search.tab) ? { tab: search.tab as MarketTab } : {}),
    ...(Number(search.post) > 0 ? { post: Number(search.post) } : {}),
    ...(typeof search.add === "string" && KINDS.includes(search.add) ? { add: search.add as MarketKind } : {}),
    ...(Number(search.edit) > 0 ? { edit: Number(search.edit) } : {}),
  }),
  component: MarketPage,
});

function MarketPage() {
  const search = Route.useSearch();
  return (
    <AppFrame>
      <MarketScreen {...search} />
    </AppFrame>
  );
}
