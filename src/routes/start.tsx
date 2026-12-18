import { createFileRoute } from "@tanstack/react-router";
import { StartPorch } from "@/screens/platform/start-porch";

/** R6 (18 Dec 2026): Start a porch (decision 44). Signed out, it shows Log in / Create account. */
export const Route = createFileRoute("/start")({
  component: StartPorch,
});
