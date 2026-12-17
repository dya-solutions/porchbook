import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { ChatPanels } from "@/screens/chat/chat-panels";

// R3 (17 Dec 2026): Chat. On a tablet or computer "Choose a chat" sits beside the list.
export const Route = createFileRoute("/messages/")({
  component: () => (
    <AppFrame>
      <ChatPanels />
    </AppFrame>
  ),
});
