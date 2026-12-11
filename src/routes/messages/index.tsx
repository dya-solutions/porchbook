import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/porch/frame";
import { MessagesRail } from "@/components/porch/messages-view";
import { ChatList } from "@/components/porch/chat-screens";

export const Route = createFileRoute("/messages/")({
  component: MessagesPage,
});

function MessagesPage() {
  return (
    <AppFrame rail={<MessagesRail />}>
      <div className="pc-chat">
        <div className="pc-chat-list is-alone">
          <ChatList />
        </div>
        <div className="pc-chat-open pc-chat-pick">
          <b>Choose a chat</b>
          <p>Pick a person, group or office on the left to read and reply.</p>
        </div>
      </div>
    </AppFrame>
  );
}
