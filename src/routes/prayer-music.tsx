import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/components/porch/frame";
import { PrayerMusic } from "@/components/porch/prayer-music";

// 11 Dec 2026: Prayer music, its own page (Back goes to the Tour).
export const Route = createFileRoute("/prayer-music")({
  component: PrayerMusicPage,
});

function PrayerMusicPage() {
  return (
    <AppFrame>
      <div className="pb pb-column">
        <PrayerMusic />
      </div>
    </AppFrame>
  );
}
