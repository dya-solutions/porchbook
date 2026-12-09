import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/porch/frame";
import { ManageDashboard } from "@/components/porch/manage";

/** 9 Dec 2026: the Manage dashboard (?s= section, ?f= filter or sub-page). */
export const Route = createFileRoute("/manage")({
  validateSearch: (search: Record<string, unknown>): { s?: string; f?: string } => ({
    ...(typeof search.s === "string" && /^[a-z]{2,12}$/.test(search.s) ? { s: search.s } : {}),
    ...(typeof search.f === "string" && /^[a-z0-9]{2,12}$/.test(search.f) ? { f: search.f } : {}),
  }),
  component: () => (
    <AppFrame>
      <ManageDashboard />
    </AppFrame>
  ),
});
