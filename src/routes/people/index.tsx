import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { PeopleScreen } from "@/screens/people/people";

export const Route = createFileRoute("/people/")({
  component: () => (
    <AppFrame>
      <PeopleScreen />
    </AppFrame>
  ),
});
