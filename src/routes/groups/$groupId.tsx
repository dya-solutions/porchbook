import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/porch/frame";
import { GroupChat } from "@/components/porch/group-chat";

// 10 Dec 2026 (chat rebuild): a group opens as its conversation; its name opens Group info.
export const Route = createFileRoute("/groups/$groupId")({
  component: GroupRoute,
});

function GroupRoute() {
  const { groupId } = Route.useParams();
  return (
    <AppFrame>
      <GroupChat groupId={groupId} />
    </AppFrame>
  );
}
