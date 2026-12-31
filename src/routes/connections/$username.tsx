import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { ChatPanels } from "@/screens/chat/chat-panels";
import { ConnectPerson } from "@/screens/connections/person";

/** 31 Dec 2026: one person in Connections, by username (beside the chat list on a tablet or computer). */
export const Route = createFileRoute("/connections/$username")({
  component: PersonRoute,
});

function PersonRoute() {
  const { username } = Route.useParams();
  const clean = username.replace(/^@/, "");
  return (
    <AppFrame>
      <ChatPanels openKey={`c-${clean.toLowerCase()}`}>
        <ConnectPerson key={clean} username={clean} />
      </ChatPanels>
    </AppFrame>
  );
}
