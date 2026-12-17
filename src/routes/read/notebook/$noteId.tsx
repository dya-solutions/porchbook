import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { NoteEditor } from "@/screens/read/notebook";

// R4 (17 Dec 2026): writing a note ("new" for a new one).
export const Route = createFileRoute("/read/notebook/$noteId")({
  component: NoteRoute,
});

function NoteRoute() {
  const { noteId } = Route.useParams();
  return (
    <AppFrame>
      <NoteEditor key={noteId} noteId={noteId} />
    </AppFrame>
  );
}
