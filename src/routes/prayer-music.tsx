import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { PrayerMusic } from "@/screens/platform/prayer-music";

/** R6 (18 Dec 2026): Prayer music, its own page (Back goes to the Tour). */
export const Route = createFileRoute("/prayer-music")({
  component: () => (
    <AppFrame>
      <PrayerMusic />
    </AppFrame>
  ),
});
