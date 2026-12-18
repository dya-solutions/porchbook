import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { OfficePage, type OfficeSearch } from "@/screens/offices/offices";

// R6 (18 Dec 2026): each view of an office has its own address, so the phone's Back goes back one step:
// ?room= (a member's form), ?mine= (my request), ?request= (the team's view), ?team=1 (team chat),
// ?v=docs|people|settings and ?doc= (a document's comments).
export const Route = createFileRoute("/offices/$officeKey")({
  validateSearch: (search: Record<string, unknown>): OfficeSearch => ({
    member: typeof search.member === "string" ? search.member : "",
    room: typeof search.room === "string" ? search.room : "",
    request: Number(search.request) > 0 ? Number(search.request) : undefined,
    mine: Number(search.mine) > 0 ? Number(search.mine) : undefined,
    team: search.team === 1 || search.team === "1" || search.team === true ? true : undefined,
    v: search.v === "docs" || search.v === "people" || search.v === "settings" ? search.v : undefined,
    doc: typeof search.doc === "string" && search.doc ? search.doc.slice(0, 120) : undefined,
  }),
  component: OfficeRoute,
});

function OfficeRoute() {
  const { officeKey } = Route.useParams();
  const search = Route.useSearch();
  return (
    <AppFrame>
      <OfficePage officeKey={officeKey} search={search} />
    </AppFrame>
  );
}
