// R1 (16 Dec 2026): the church's look (name, initials, accent) and the member's own Light or Dark, on the
// shared data layer. Shown at once from the phone (filed under the person signed in), then freshened.
// The colours go on the page as the --pb-* variables (brand.ts, from brand/BRAND.md), which porch.css uses.

import { useEffect } from "react";
import { myPorchLook, type PorchLook } from "@/lib/porch/porch-look";
import { THEME_CACHE_KEY, type ThemeId } from "@/lib/porch/themes";
import { brandVars, type AccentId, type LookMode } from "@/lib/porch/brand";
import { refreshData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { setting } from "@/lib/data/phone";

const LOOK = "look";

/** Put the colours on the page, and remember them (not personal) so the next start shows them at once. */
export function applyLook(look: { theme: ThemeId; accent?: AccentId; mode?: LookMode }) {
  if (typeof document === "undefined") return;
  const mode = look.mode ?? "light";
  const vars = brandVars(mode, look.accent);
  const root = document.documentElement;
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  root.dataset.pbMode = mode;
  root.classList.add("pb-on");
  root.classList.toggle("pb-dark", mode === "dark");
  setting.set(THEME_CACHE_KEY, JSON.stringify(vars));
  setting.set("porch-mode-v1", mode);
}

/** The viewer's church: name, initials, accent, Light or Dark (null until known). */
export function usePorchLook(): PorchLook | null {
  const look = useData(LOOK, () => myPorchLook(), { phone: true, fresh: 5 * 60_000, what: "your church's look" });
  useEffect(() => {
    if (look.data) applyLook(look.data);
  }, [look.data]);
  return look.data ?? null;
}

/** False until the church's look is known (kept on the phone, or answered), so the bar can wait quietly. */
export function usePorchLookKnown(): boolean {
  return useData(LOOK, () => myPorchLook(), { phone: true, fresh: 5 * 60_000, what: "your church's look" }).data !== undefined;
}

/** After the church's look or name changes. */
export function reloadPorchLook() {
  void refreshData(LOOK);
}
