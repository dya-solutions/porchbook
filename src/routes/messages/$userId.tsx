import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { ChatPanels } from "@/screens/chat/chat-panels";
import { ThreadScreen } from "@/screens/chat/thread";

// R3 (17 Dec 2026): a one-to-one conversation (beside the chat list on a tablet or computer).
export const Route = createFileRoute("/messages/$userId")({
  component: ThreadRoute,
});

function ThreadRoute() {
  const { userId } = Route.useParams();
  return (
    <AppFrame>
      <ChatPanels openKey={`p-${userId}`}>
        <ThreadScreen key={userId} userId={userId} />
      </ChatPanels>
    </AppFrame>
  );
}
