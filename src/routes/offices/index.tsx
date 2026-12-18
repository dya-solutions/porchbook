import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { OfficesHome } from "@/screens/offices/offices";

export const Route = createFileRoute("/offices/")({
  component: () => (
    <AppFrame>
      <OfficesHome />
    </AppFrame>
  ),
});
