import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { PorchPage } from "@/screens/porch/public";

/** A porch's public page (design-reference/PorchPage.dc.html). R2: screens/porch/public.tsx. */
export const Route = createFileRoute("/porch/$porchId")({
  component: Page,
});

function Page() {
  const { porchId } = Route.useParams();
  return (
    <AppFrame>
      <PorchPage key={porchId} porchId={Number(porchId) || 0} />
    </AppFrame>
  );
}
