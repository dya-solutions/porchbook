import { createFileRoute } from "@tanstack/react-router";
import { shown } from "@/lib/porch/on-hold";
import { auth } from "@/lib/auth/server";
import { ensureDbReady } from "@/lib/db";

/**
 * Tapped "Decline" on a Porchbook call alert: the caller's phone stops ringing and says so
 * straight away (Stage 8: through Porchbook's own call line).
 */
export const Route = createFileRoute("/api/line-decline")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!shown("calls")) return new Response("Calls are switched off.", { status: 404 });
        await ensureDbReady();
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user) return Response.json({ ok: false }, { status: 401 });
        const caller = (new URL(request.url).searchParams.get("caller") || "").slice(0, 120);
        if (!caller) return Response.json({ ok: false }, { status: 400 });
        const { declineByAlert } = await import("@/lib/porch/line-server.server");
        await declineByAlert(session.user.id, caller).catch(() => undefined);
        return Response.json({ ok: true });
      },
    },
  },
});
