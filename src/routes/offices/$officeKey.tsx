import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/porch/frame";
import { OfficeRoom } from "@/components/porch/offices-view";
import { DeskOffice } from "@/components/porch/office-desk-view";
import { shown } from "@/lib/porch/on-hold";

type Search = { member: string; room: string; request?: number; mine?: number; team?: boolean };

export const Route = createFileRoute("/offices/$officeKey")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    member: typeof search.member === "string" ? search.member : "",
    room: typeof search.room === "string" ? search.room : "",
    // 12 Dec 2026 (Part B): open a request (team), my own request, or the team chat straight away.
    request: Number(search.request) > 0 ? Number(search.request) : undefined,
    mine: Number(search.mine) > 0 ? Number(search.mine) : undefined,
    team: search.team === 1 || search.team === "1" || search.team === true ? true : undefined,
  }),
  component: OfficePage,
});

function OfficePage() {
  const { officeKey } = Route.useParams();
  const { member, room, request, mine, team } = Route.useSearch();
  const key = officeKey === "prayer" ? "pastor" : officeKey;
  const desk = officeKey === "prayer" ? "thanks" : room;
  if (!shown("oldOffices")) {
    return (
      <AppFrame>
        <DeskOffice key={`${key}:${request ?? ""}:${mine ?? ""}:${team ?? ""}`} officeKey={key} start={{ request, mine, team }} />
      </AppFrame>
    );
  }
  return (
    <AppFrame>
      <OfficeRoom officeKey={key} member={member} room={desk} />
    </AppFrame>
  );
}
