import { createFileRoute } from "@tanstack/react-router";
import { AppFrame } from "@/frame/app-frame";
import { PublicPostPage } from "@/screens/porch/public";

/** One public post, opened from a link shared into a church's porch. R2: screens/porch/public.tsx. */
export const Route = createFileRoute("/public/$postId")({
  component: Page,
});

function Page() {
  const { postId } = Route.useParams();
  return (
    <AppFrame>
      <PublicPostPage key={postId} postId={Number(postId) || 0} />
    </AppFrame>
  );
}
