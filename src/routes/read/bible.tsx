import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { BibleScreen } from "@/screens/read/bible";

// R4 (17 Dec 2026): the Bible.
export const Route = createFileRoute("/read/bible")({
  component: () => (
    <AppFrame>
      <BibleScreen />
    </AppFrame>
  ),
});
