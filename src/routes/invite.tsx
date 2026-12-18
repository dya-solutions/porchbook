import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { InviteCard } from "@/screens/manage/invite";

/** R6 (18 Dec 2026): Invite, the church's code, link and QR code. */
export const Route = createFileRoute("/invite")({
  component: () => (
    <AppFrame>
      <div className="pp-column mg-page">
        <InviteCard />
      </div>
    </AppFrame>
  ),
});
