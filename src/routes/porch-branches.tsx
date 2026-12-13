import { createFileRoute, redirect } from "@tanstack/react-router";

// 9 Dec 2026: this page is now part of Manage. Old links and alerts still land in the right place.
export const Route = createFileRoute("/porch-branches")({
  beforeLoad: () => {
    throw redirect({ to: "/manage", search: { s: "settings", f: "branches" } as never });
  },
});
