import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { ensureNotePictures } from "@/lib/porch/note-pictures";

/**
 * A picture inside a note. R4 (17 Dec 2026, private files): it opens only through a link signed for its
 * owner and still in time (note-picture-links.ts hands them out), opened by that same person signed in.
 * Signed out, someone else, an old link or no link: refused. Kept by the owner's own browser only while
 * the link is good; the notebook keeps its own copy for reading with no data (note-pictures.ts).
 */
export const Route = createFileRoute("/api/note-picture")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { checkFileLink, privateCache, refuse } = await import("@/lib/porch/file-links.server");
        const id = new URL(request.url).searchParams.get("id") ?? "";
        if (!/^[A-Za-z0-9]{20,40}$/.test(id)) return refuse({ status: 404, why: "That picture isn't here." });
        const check = await checkFileLink(request, "note", id);
        if (!check.ok) return refuse(check);
        const sql = await getSql();
        await ensureNotePictures(sql);
        const rows = await sql.query<{ picture: string }>("select picture from note_pictures where id = $1 and user_id = $2", [id, check.userId]);
        const picture = rows[0]?.picture ?? "";
        if (!picture) return refuse({ status: 404, why: "That picture isn't here." });
        const { storedResponse } = await import("@/lib/porch/stored-file.server");
        return storedResponse(picture, "image/jpeg", privateCache(check.secondsLeft));
      },
    },
  },
});
