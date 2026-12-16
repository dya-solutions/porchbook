import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { FindPorches } from "@/screens/porch/public";

/** Find porches (by name, country and type). R2: the rebuilt screen (screens/porch/public.tsx). */
export const Route = createFileRoute("/find")({
  component: () => (
    <AppFrame>
      <FindPorches />
    </AppFrame>
  ),
});
