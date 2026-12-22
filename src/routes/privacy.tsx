import { createFileRoute } from "@tanstack/react-router";
import { PrivacyPage } from "@/screens/help/privacy";

export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
});
