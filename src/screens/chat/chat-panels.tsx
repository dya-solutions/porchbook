// R3 (17 Dec 2026): Chat's layout (UX-RULES.md rule 7).
// - Phone: the list is the page; an open conversation is the whole screen.
// - Tablet and computer: two panels, the list on the left and the conversation on the right
//   ("Choose a chat" until one is open), with the app's bars.

import type { ReactNode } from "react";
import { ChatList } from "./chat-list";

export function ChatPanels({ openKey = "", children }: { openKey?: string; children?: ReactNode }) {
  return (
    <div className={`ch-panels${children ? " is-open" : ""}`}>
      <div className="ch-list-panel">
        <ChatList openKey={openKey} />
      </div>
      <div className="ch-open-panel">
        {children ?? (
          <div className="ch-pick">
            <b>Choose a chat</b>
            <p>Pick a person, group or office on the left to read and reply.</p>
          </div>
        )}
      </div>
    </div>
  );
}
