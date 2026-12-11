import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/porch/frame";
import { GroupChat } from "@/components/porch/group-chat";
import { MessagesRail } from "@/components/porch/messages-view";
import { ChatList } from "@/components/porch/chat-screens";

// 10 Dec 2026 (chat rebuild): a group opens as its conversation; its name opens Group info.
export const Route = createFileRoute("/groups/$groupId")({
  component: GroupRoute,
});

function GroupRoute() {
  const { groupId } = Route.useParams();
  return (
    <AppFrame rail={<MessagesRail />}>
      {/* 11 Dec 2026: on tablets and computers the chat list stays on the left, as in a one-to-one chat. */}
      <div className="pc-chat">
        <div className="pc-chat-list">
          <ChatList />
        </div>
        <div className="pc-chat-open">
          <GroupChat groupId={groupId} />
        </div>
      </div>
    </AppFrame>
  );
}
