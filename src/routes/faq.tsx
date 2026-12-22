import { createFileRoute } from "@tanstack/react-router";
import { FaqPage } from "@/screens/help/faq";

export const Route = createFileRoute("/faq")({
  component: FaqPage,
});
