import { createFileRoute } from "@tanstack/react-router";
import { shown } from "@/lib/porch/on-hold";
import { auth } from "@/lib/auth/server";
import { iceConfigFor } from "@/lib/porch/ice-config.server";

export const Route = createFileRoute("/api/calling/ice-config")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        // Calls are switched off until Stage 8 (on-hold.ts): nothing is passed to any call server.
        if (!shown("calls")) return new Response("Calls are switched off.", { status: 404 });
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user) return Response.json({ error: "Sign in." }, { status: 401 });
        const config = iceConfigFor(session.user.id);
        return Response.json({
          iceServers: config.iceServers,
          turn: config.turn,
          reason: config.turn ? "" : "Porchbook is waiting for real TURN credentials.",
        });
      },
    },
  },
});
