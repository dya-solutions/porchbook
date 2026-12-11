import { createFileRoute } from "@tanstack/react-router";
import { auth } from "@/lib/auth/server";
import { readCoverFor } from "@/lib/porch/read";

// 11 Dec 2026 (Manage books): a church book's cover picture, only for members of that church.
// The address carries ?v=<when it changed>, so a phone keeps it until the cover is changed.
export const Route = createFileRoute("/api/read-cover")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user) return new Response("Sign in first.", { status: 401 });
        const key = (new URL(request.url).searchParams.get("key") ?? "").slice(0, 40);
        const cover = key ? await readCoverFor(session.user.id, key) : null;
        if (!cover) return new Response("No cover.", { status: 404 });
        const { storedResponse } = await import("@/lib/porch/stored-file.server");
        if (cover.startsWith("data:")) {
          const match = /^data:([^;,]+);base64,(.*)$/s.exec(cover);
          if (!match) return new Response("No cover.", { status: 404 });
          return new Response(new Uint8Array(Buffer.from(match[2], "base64")), {
            headers: { "content-type": match[1], "cache-control": "private, max-age=31536000, immutable" },
          });
        }
        return storedResponse(cover, "image/jpeg");
      },
    },
  },
});
