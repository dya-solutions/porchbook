import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/porch/frame";
import { ManageBooks } from "@/components/porch/manage-books";

// 11 Dec 2026: Manage books, its own page (Back goes to Read).
export const Route = createFileRoute("/read-books")({
  component: ReadBooksPage,
});

function ReadBooksPage() {
  return (
    <AppFrame>
      <div className="pb pb-column">
        <ManageBooks />
      </div>
    </AppFrame>
  );
}
