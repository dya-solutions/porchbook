import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";

/**
 * 10 Dec 2026 (chat rebuild): a photo sent in a private conversation.
 * Like post photos: the `v` code (part of the photo's fingerprint) is only handed to the two people
 * in the conversation, inside the conversation itself, so the photo stays private.
 */
export const Route = createFileRoute("/api/chat-photo")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const id = Number(url.searchParams.get("id"));
        const v = url.searchParams.get("v") ?? "";
        if (!Number.isInteger(id) || id <= 0 || !/^[0-9a-f]{16}$/.test(v)) return new Response("Missing.", { status: 404 });
        const sql = await getSql();
        const rows = await sql.query<{ photo: string; photo_mime: string }>(
          "select photo, photo_mime from messages where id = $1 and deleted_at is null and coalesce(photo, '') <> '' and left(md5(photo), 16) = $2",
          [id, v],
        );
        const row = rows[0];
        if (!row) return new Response("Missing.", { status: 404 });
        const { storedResponse } = await import("@/lib/porch/stored-file.server");
        return storedResponse(row.photo, row.photo_mime || "image/jpeg");
      },
    },
  },
});
