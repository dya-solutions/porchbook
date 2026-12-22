import { createFileRoute } from "@tanstack/react-router";
import { JoinLink } from "@/screens/help/join-link";

/** An invite link or a scanned invite QR code (screens/help/join-link.tsx). */
export const Route = createFileRoute("/join/$code")({
  component: JoinRoute,
});

function JoinRoute() {
  const { code } = Route.useParams();
  return <JoinLink code={code} />;
}
