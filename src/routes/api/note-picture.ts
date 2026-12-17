import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { ensureNotePictures } from "@/lib/porch/note-pictures";

/**
 * A picture inside a note. R3 (17 Dec 2026, private files): only its owner, signed in, can open it;
 * someone signed out or anyone else is refused. (Its link becomes signed and short-lived when the
 * notebook is rebuilt in R4: the notebook draws its own links today.)
 */
export const Route = createFileRoute("/api/note-picture")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { refuse } = await import("@/lib/porch/file-links.server");
        const id = new URL(request.url).searchParams.get("id") ?? "";
        if (!/^[A-Za-z0-9]{20,40}$/.test(id)) return refuse({ status: 404, why: "That picture isn't here." });
        const { auth } = await import("@/lib/auth/server");
        const session = await auth.api.getSession({ headers: request.headers });
        const userId = session?.user?.id ?? "";
        if (!userId) return new Response("Sign in to see this.", { status: 401, headers: { "cache-control": "no-store" } });
        const sql = await getSql();
        await ensureNotePictures(sql);
        const rows = await sql.query<{ picture: string }>("select picture from note_pictures where id = $1 and user_id = $2", [id, userId]);
        const picture = rows[0]?.picture ?? "";
        if (!picture) return refuse({ status: 404, why: "That picture isn't here." });
        // Kept a day by this person's own browser, so the notebook still shows it without data.
        const { storedResponse } = await import("@/lib/porch/stored-file.server");
        return storedResponse(picture, "image/jpeg", "private, max-age=86400");
      },
    },
  },
});
