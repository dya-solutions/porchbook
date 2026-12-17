import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { ManageBooks } from "@/screens/read/manage-books";

// R4 (17 Dec 2026): Manage books, its own page (Back goes to Read).
export const Route = createFileRoute("/read-books")({
  component: () => (
    <AppFrame>
      <ManageBooks />
    </AppFrame>
  ),
});
