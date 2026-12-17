import { createFileRoute, redirect } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { ReadHome } from "@/screens/read/read-home";

// R4 (17 Dec 2026): Read. Links from older versions (/read?open=…) go straight to the page they meant.
export const Route = createFileRoute("/read/")({
  validateSearch: (search: Record<string, unknown>): { open?: string } => (typeof search.open === "string" && search.open ? { open: search.open } : {}),
  beforeLoad: ({ search }) => {
    const open = search.open;
    if (!open) return;
    if (open === "bible") throw redirect({ to: "/read/bible", replace: true });
    if (open === "devotion") throw redirect({ to: "/read/devotional", replace: true });
    if (open === "devotion-write") throw redirect({ to: "/read/devotional", search: { write: 1 }, replace: true });
    if (open === "notebook" || open === "note") throw redirect({ to: "/read/notebook", replace: true });
    throw redirect({ to: "/read/book/$key", params: { key: open }, replace: true });
  },
  component: () => (
    <AppFrame>
      <ReadHome />
    </AppFrame>
  ),
});
