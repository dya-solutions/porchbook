// 24 Dec 2026: Porch Market's data on the shared data layer (lib/porch/market.ts does the checking).
import { useData } from "@/lib/data/use-data";
import { refreshData } from "@/lib/data/store";
import { marketHome, marketList, marketMine, marketPost, marketReports, marketServicesOf, marketSettings, marketOverview, type MarketKind } from "@/lib/porch/market";

export function useMarketHome(me: string) {
  return useData(me ? `market:home:${me}` : null, () => marketHome(), { fresh: 30_000, what: "Porch Market" });
}

export function useMarketList(me: string, kind: MarketKind | null) {
  return useData(me && kind ? `market:list:${me}:${kind}` : null, async () => {
    const result = await marketList({ data: { kind } });
    if (!result.ok) throw new Error(result.error);
    return result.posts;
  }, { fresh: 30_000, what: "the Market" });
}

export function useMarketMine(me: string, on: boolean) {
  return useData(me && on ? `market:mine:${me}` : null, async () => {
    const result = await marketMine();
    if (!result.ok) throw new Error(result.error);
    return result.posts;
  }, { fresh: 20_000, what: "your Market posts" });
}

export function useMarketPost(me: string, id: number) {
  return useData(me && id ? `market:post:${me}:${id}` : null, () => marketPost({ data: { id } }), { fresh: 20_000, what: "the post" });
}

export function useMarketReports(me: string, on: boolean) {
  return useData(me && on ? `market:reports:${me}` : null, () => marketReports(), { fresh: 20_000, live: 60_000, liveHidden: 0, what: "the Market reports" });
}

export function useMarketServices(me: string, userId: string) {
  return useData(me && userId ? `market:services:${me}:${userId}` : null, () => marketServicesOf({ data: { userId } }), { fresh: 60_000, what: "their services" });
}

export function useMarketSettings(me: string) {
  return useData(me ? `market:settings:${me}` : null, () => marketSettings(), { fresh: 0, what: "Porch Market settings" });
}

export function useMarketOverview(me: string) {
  return useData(me ? `market:overview:${me}` : null, () => marketOverview(), { fresh: 30_000, live: 60_000, liveHidden: 0, what: "Market activity" });
}

/** After any Market change: every Market screen, and the bell. */
export function freshenMarket() {
  void refreshData("market:");
  void refreshData("porch:bell:");
}
