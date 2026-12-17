import { createFileRoute } from "@tanstack/react-router";
import { getSql, runAsUser } from "@/lib/db";

/**
 * A church post's photo (R3, 17 Dec 2026: private files). Opens only with a link signed for the
 * signed-in person (lib/porch/file-links.server.ts), and only while the post is in their church.
 * Someone signed out, another church's member, and an expired link are all refused.
 */
export const Route = createFileRoute("/api/post-photo")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { checkFileLink, privateCache, refuse } = await import("@/lib/porch/file-links.server");
        const id = Number(new URL(request.url).searchParams.get("id"));
        if (!Number.isInteger(id) || id <= 0) return refuse({ status: 404, why: "That photo isn't here." });
        const check = await checkFileLink(request, "post", String(id));
        if (!check.ok) return refuse(check);
        const sql = await getSql();
        const rows = await runAsUser(check.userId, () =>
          sql.query<{ photo: string; photo_mime: string }>(
            "select photo, photo_mime from posts where id = $1 and coalesce(photo, '') <> '' and post_in_my_porch($2, $1)",
            [id, check.userId],
          ),
        );
        const row = rows[0];
        if (!row) return refuse({ status: 404, why: "That photo isn't here." });
        const { storedResponse } = await import("@/lib/porch/stored-file.server");
        return storedResponse(row.photo, row.photo_mime || "image/jpeg", privateCache(check.secondsLeft));
      },
    },
  },
});
