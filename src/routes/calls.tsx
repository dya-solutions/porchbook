import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { shown } from "@/lib/porch/on-hold";
import { AppFrame } from "@/components/porch/frame";
import { CallsHome } from "@/components/porch/calls-home";
import { answeringFromNotification } from "@/components/porch/call-screen";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { askLine, openLine } from "@/lib/porch/line-call";

export const Route = createFileRoute("/calls")({
  // Calls are switched off unless VITE_CALLS_ON=1 (on-hold.ts): old links go to the porch.
  beforeLoad: () => {
    if (!shown("calls")) throw redirect({ to: "/", search: { room: "all" } as never });
  },
  validateSearch: (search: Record<string, unknown>): { to: string; name: string; video: string; answer?: string } => ({
    ...((typeof search.answer === "string" || typeof search.answer === "number") && search.answer ? { answer: String(search.answer) } : {}),
    to: typeof search.to === "string" ? search.to : "",
    name: typeof search.name === "string" ? search.name : "",
    video: search.video === "1" || search.video === 1 || search.video === true ? "1" : "",
  }),
  component: CallsPage,
});

function CallsPage() {
  const { to, name, video, answer } = Route.useSearch();
  const navigate = useNavigate();
  const { user } = useCurrentUserState();
  const asked = useRef("");

  // On the Calls page this phone stays ready on the line, so calls arrive at once.
  useEffect(() => {
    if (user?.id) openLine(user.id);
  }, [user?.id]);

  // Old links and call alerts: /calls?to=<id> calls them; /calls?answer=1 shows their call full screen.
  useEffect(() => {
    if (!user?.id) return;
    if (answer) answeringFromNotification();
    const target = to.trim();
    const key = `${target}:${video}`;
    if (target && asked.current !== key) {
      asked.current = key;
      openLine(user.id);
      askLine(target, video === "1", name.trim());
    }
    // Take it out of the address, so a refresh (or reopening the app) never calls them again.
    if (target || answer) void navigate({ to: "/calls", search: { to: "", name: "", video: "" }, replace: true });
  }, [to, name, video, answer, user?.id]);

  return (
    <AppFrame>
      <CallsHome />
    </AppFrame>
  );
}
