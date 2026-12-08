import { createFileRoute } from "@tanstack/react-router";
import { shown } from "@/lib/porch/on-hold";
import { auth } from "@/lib/auth/server";
import { getSql } from "@/lib/db";

export const Route = createFileRoute("/api/calling/ice-config")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!shown("calls")) return new Response("Calls are switched off.", { status: 404 });
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user) return Response.json({ error: "Sign in." }, { status: 401 });
        // Stage 8: Cloudflare's STUN, and its relay with a short-lived password (line-server.server.ts).
        const { iceServersFor } = await import("@/lib/porch/line-server.server");
        const config = await iceServersFor(await getSql());
        return Response.json({ iceServers: config.iceServers, turn: config.relay, reason: config.relay ? "" : "The call relay isn't set up yet." });
      },
    },
  },
});
