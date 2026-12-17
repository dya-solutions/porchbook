import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { ChatPanels } from "@/screens/chat/chat-panels";
import { GroupScreen } from "@/screens/chat/group";

// R3 (17 Dec 2026): a group opens as its conversation; its name opens Group info.
export const Route = createFileRoute("/groups/$groupId")({
  component: GroupRoute,
});

function GroupRoute() {
  const { groupId } = Route.useParams();
  return (
    <AppFrame>
      <ChatPanels openKey={`g-${groupId}`}>
        <GroupScreen key={groupId} groupId={groupId} />
      </ChatPanels>
    </AppFrame>
  );
}
