import { createFileRoute } from "@tanstack/react-router";
import { getSql, runAsUser } from "@/lib/db";

/**
 * A photo sent in a private conversation (R3, 17 Dec 2026). Opens only with a link signed for the
 * signed-in person (lib/porch/file-links.server.ts), and only while they are one of the two people in
 * that conversation. Someone signed out, someone else, and an expired link are all refused.
 */
export const Route = createFileRoute("/api/chat-photo")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { checkFileLink, privateCache, refuse } = await import("@/lib/porch/file-links.server");
        const id = Number(new URL(request.url).searchParams.get("id"));
        if (!Number.isInteger(id) || id <= 0) return refuse({ status: 404, why: "That photo isn't here." });
        const check = await checkFileLink(request, "chat", String(id));
        if (!check.ok) return refuse(check);
        const sql = await getSql();
        const rows = await runAsUser(check.userId, () =>
          sql.query<{ photo: string; photo_mime: string }>(
            `select m.photo, m.photo_mime
             from messages m join conversations c on c.id = m.conversation_id
             where m.id = $1 and m.deleted_at is null and coalesce(m.photo, '') <> ''
               and $2 in (c.low_user_id, c.high_user_id)`,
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
