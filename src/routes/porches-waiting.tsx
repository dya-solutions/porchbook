import { createFileRoute, redirect } from "@tanstack/react-router";

/** The old address of the owner's list (Stage 5a). Since 10 Dec 2026 it's the Platform section. */
export const Route = createFileRoute("/porches-waiting")({
  beforeLoad: () => {
    throw redirect({ to: "/platform" as never });
  },
});
