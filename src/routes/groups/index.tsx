import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { GroupsScreen } from "@/screens/tour/groups";

export const Route = createFileRoute("/groups/")({
  component: () => (
    <AppFrame>
      <GroupsScreen />
    </AppFrame>
  ),
});
