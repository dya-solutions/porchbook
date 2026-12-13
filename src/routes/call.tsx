import { createFileRoute, redirect } from "@tanstack/react-router";
import { shown } from "@/lib/porch/on-hold";

export const Route = createFileRoute("/call")({
  // Calls are switched off until Stage 8 (on-hold.ts): old links go to the porch.
  // Stage 8: one-to-one calls happen on the Calls page (Porchbook's own line); old links go there.
  beforeLoad: ({ search }) => {
    if (!shown("calls")) throw redirect({ to: "/", search: { room: "all" } as never });
    const s = search as { userId?: string; video?: string; pick?: string };
    if (s.pick === "1") throw redirect({ to: "/calls", search: { to: "", name: "", video: "", answer: s.userId || "1" } as never });
    throw redirect({ to: "/calls", search: { to: s.userId ?? "", name: "", video: s.video === "1" ? "1" : "" } as never });
  },
});
