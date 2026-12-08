import { createFileRoute, redirect } from "@tanstack/react-router";
import { shown } from "@/lib/porch/on-hold";
import { AppFrame } from "@/components/porch/frame";
import { PersonCallView } from "@/components/porch/groups-view";

export const Route = createFileRoute("/call")({
  // Calls are switched off until Stage 8 (on-hold.ts): old links go to the porch.
  // Stage 8: one-to-one calls happen on the Calls page (Porchbook's own line); old links go there.
  beforeLoad: ({ search }) => {
    if (!shown("calls")) throw redirect({ to: "/", search: { room: "all" } as never });
    const s = search as { userId?: string; video?: string; pick?: string };
    if (s.pick === "1") throw redirect({ to: "/calls", search: { to: "", name: "", video: "", answer: s.userId || "1" } as never });
    throw redirect({ to: "/calls", search: { to: s.userId ?? "", name: "", video: s.video === "1" ? "1" : "" } as never });
  },
  validateSearch: (search: Record<string, unknown>): { userId: string; join: string; video: string; pick: string } => ({
    userId: typeof search.userId === "string" ? search.userId : "",
    join: search.join === "1" ? "1" : "",
    video: search.video === "1" ? "1" : "",
    pick: search.pick === "1" ? "1" : "",
  }),
  component: CallPage,
});

function CallPage() {
  const { userId, join, video, pick } = Route.useSearch();
  return (
    <AppFrame>
      <PersonCallView userId={userId} autoJoin={join === "1"} video={video === "1"} picking={pick === "1"} />
    </AppFrame>
  );
}