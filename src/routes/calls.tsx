import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { shown } from "@/lib/porch/on-hold";
import { AppFrame } from "@/frame/app-frame";
import { CallsPage } from "@/screens/calls/calls-page";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { callPerson, someoneRinging } from "@/lib/calls/choice";

type CallsSearch = { to: string; name: string; video: string; answer?: string };

export const Route = createFileRoute("/calls")({
  // Calls are switched off unless VITE_CALLS_ON=1 (on-hold.ts): old links go to the porch.
  beforeLoad: () => {
    if (!shown("calls")) throw redirect({ to: "/", search: { room: "all" } as never });
  },
  validateSearch: (search: Record<string, unknown>): CallsSearch => ({
    ...((typeof search.answer === "string" || typeof search.answer === "number") && search.answer ? { answer: String(search.answer) } : {}),
    to: typeof search.to === "string" ? search.to : "",
    name: typeof search.name === "string" ? search.name : "",
    video: search.video === "1" || search.video === 1 || search.video === true ? "1" : "",
  }),
  component: CallsRoute,
});

function CallsRoute() {
  const { to, name, video, answer } = Route.useSearch();
  const navigate = useNavigate();
  const { user } = useCurrentUserState();
  const asked = useRef("");

  // (30 Dec 2026: the old ?try= links for choosing calls are gone with the usual calls; they're ignored.)
  // Old links and call alerts: /calls?to=<id> calls them; /calls?answer=<id> shows their call full screen.
  useEffect(() => {
    if (!user?.id) return;
    if (answer) someoneRinging(true);
    const target = to.trim();
    const key = `${target}:${video}`;
    if (target && asked.current !== key) {
      asked.current = key;
      callPerson(target, name.trim(), video === "1");
    }
    // Take it out of the address, so a refresh (or reopening the app) never calls them again.
    if (target || answer) void navigate({ to: "/calls", search: { to: "", name: "", video: "" }, replace: true });
  }, [to, name, video, answer, user?.id, navigate]);

  return (
    <AppFrame>
      <CallsPage />
    </AppFrame>
  );
}
