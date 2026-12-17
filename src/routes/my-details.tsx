import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { MyDetailsScreen } from "@/screens/people/details";

export const Route = createFileRoute("/my-details")({
  component: () => (
    <AppFrame>
      <MyDetailsScreen />
    </AppFrame>
  ),
});
