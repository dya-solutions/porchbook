import { createFileRoute } from "@tanstack/react-router";
import { shown } from "@/lib/porch/on-hold";
import { auth } from "@/lib/auth/server";
import { ensureDbReady } from "@/lib/db";

/**
 * Stage 8 (8 Dec 2026): Porchbook's own call line (line-server.server.ts). Phones post their call
 * messages here and collect what's waiting for them. Signed-in members only; each phone is on the
 * line as its own account. The original creator's call server is no longer used (and is blocked).
 */
export const Route = createFileRoute("/api/line-relay")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!shown("calls")) return new Response("Calls are switched off.", { status: 404 });
        await ensureDbReady();
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user) return Response.json({ error: "Sign in first." }, { status: 401 });
        let body: Record<string, unknown> = {};
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return Response.json({ error: "Bad request." }, { status: 400 });
        }
        const line = await import("@/lib/porch/line-server.server");
        const userId = session.user.id;
        const seat = String(body.session || "").slice(0, 64);
        const reply = (data: unknown) => Response.json(data, { headers: { "cache-control": "no-store" } });
        switch (body.op) {
          case "register":
            return reply(await line.register(userId));
          case "poll":
            return reply(await line.poll(userId, seat));
          case "send":
            return reply(await line.send(userId, seat, body.message));
          case "leave":
            return reply(await line.leave(userId, seat));
          default:
            return Response.json({ error: "Bad request." }, { status: 400 });
        }
      },
    },
  },
});
