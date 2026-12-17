import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { NotebookList } from "@/screens/read/notebook";

// R4 (17 Dec 2026): My notebook.
export const Route = createFileRoute("/read/notebook/")({
  component: () => (
    <AppFrame>
      <NotebookList />
    </AppFrame>
  ),
});
