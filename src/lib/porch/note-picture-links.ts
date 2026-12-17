// R4 (17 Dec 2026, REBUILD-PLAN.md "R3 also: private files"): pictures inside notes open only through
// a link signed for their owner, for a short time (file-links.server.ts). The notebook asks for its
// pictures' links here; /api/note-picture checks the link, the sign-in and that the picture is theirs.
import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { ensureNotePictures } from "@/lib/porch/note-pictures";

const PICTURE_ID = /^[A-Za-z0-9]{20,40}$/;

/** Signed links for the note pictures asked for that belong to the person signed in (others are left out). */
export const notePictureLinks = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = input && typeof input === "object" ? (input as { ids?: unknown }).ids : null;
    const ids = Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string" && PICTURE_ID.test(id)) : [];
    return { ids: [...new Set(ids)].slice(0, 60) };
  })
  .handler(async ({ context, data }) => {
    if (!data.ids.length) return { ok: true as const, links: {} as Record<string, string> };
    const sql = await getSql();
    await ensureNotePictures(sql);
    const rows = await sql.query<{ id: string }>("select id from note_pictures where user_id = $1 and id = any($2::text[])", [context.userId, data.ids]);
    const { fileLink } = await import("@/lib/porch/file-links.server");
    const links: Record<string, string> = {};
    for (const row of rows) links[row.id] = fileLink("/api/note-picture", { id: row.id }, "note", row.id, context.userId);
    return { ok: true as const, links };
  });
