import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { BookScreen } from "@/screens/read/book";

// R4 (17 Dec 2026): one church book (?edit=1: an admin writes its pages).
export const Route = createFileRoute("/read/book/$key")({
  validateSearch: (search: Record<string, unknown>): { edit?: 1 } => (search.edit === 1 || search.edit === "1" ? { edit: 1 } : {}),
  component: BookRoute,
});

function BookRoute() {
  const { key } = Route.useParams();
  const { edit } = Route.useSearch();
  return (
    <AppFrame>
      <BookScreen key={key} bookKey={key} edit={edit === 1} />
    </AppFrame>
  );
}
