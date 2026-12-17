import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { ProfileScreen } from "@/screens/people/profile";

export const Route = createFileRoute("/people/$userId")({
  component: PersonRoute,
});

function PersonRoute() {
  const { userId } = Route.useParams();
  return (
    <AppFrame>
      <ProfileScreen key={userId} userId={userId} />
    </AppFrame>
  );
}
