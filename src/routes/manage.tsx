import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { ManageScreen } from "@/screens/manage/manage";

/** R6 (18 Dec 2026): Manage (?s= section, ?f= filter or sub-page). */
export const Route = createFileRoute("/manage")({
  validateSearch: (search: Record<string, unknown>): { s?: string; f?: string } => ({
    ...(typeof search.s === "string" && /^[a-z]{2,12}$/.test(search.s) ? { s: search.s } : {}),
    ...(typeof search.f === "string" && /^[a-z0-9]{2,12}$/.test(search.f) ? { f: search.f } : {}),
  }),
  component: ManagePage,
});

function ManagePage() {
  const { s, f } = Route.useSearch();
  return (
    <AppFrame>
      <ManageScreen section={s} filter={f} />
    </AppFrame>
  );
}
