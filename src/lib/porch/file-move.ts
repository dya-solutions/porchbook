// "Ready for real members" (item 2): moving the files already in the database to Blob storage.
// Only the platform owner starts it (Porches waiting for approval → Files). It moves a small batch
// each time (so no single request runs long), and the page repeats it until nothing is left.
// It crosses churches on purpose, so it runs as the database owner.
import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { noteAttempt } from "@/lib/porch/guard.server";

/** Every place files used to be kept: table, key column, file column, type column (or a fixed type). */
const PLACES = [
  { name: "Post photos", table: "posts", key: "id", column: "photo", mime: "photo_mime", folder: "posts" },
  { name: "Profile pictures", table: "profile_faces", key: "user_id", column: "data", mime: "mime", folder: "faces" },
  { name: "Office PDFs", table: "office_pdfs", key: "ctid", column: "pdf", mime: "'application/pdf'", folder: "office" },
  { name: "Office PDFs (H.O.O copies)", table: "office_pdfs", key: "ctid", column: "hoo_pdf", mime: "'application/pdf'", folder: "office" },
  { name: "Read shelf PDFs", table: "read_docs", key: "ctid", column: "pdf", mime: "'application/pdf'", folder: "read" },
  { name: "Event flyers", table: "pb_events", key: "id", column: "flyer", mime: "''", folder: "events" },
  { name: "Note pictures", table: "note_pictures", key: "id", column: "picture", mime: "''", folder: "notes" },
] as const;

async function isOwner(sql: Sql, userId: string) {
  const rows = await sql.query<{ ok: unknown }>("select is_platform_owner($1) as ok", [userId]);
  return rows[0]?.ok === true || rows[0]?.ok === "t";
}
async function exists(sql: Sql, table: string, column: string) {
  const rows = await sql.query("select 1 from information_schema.columns where table_schema = 'public' and table_name = $1 and column_name = $2", [table, column]);
  return rows.length > 0;
}

async function counts(sql: Sql) {
  const out: { name: string; inDatabase: number; inBlob: number }[] = [];
  for (const place of PLACES) {
    if (!(await exists(sql, place.table, place.column))) continue;
    const rows = await sql.query<{ db: number; blob: number }>(
      `select count(*) filter (where coalesce(${place.column}, '') <> '' and ${place.column} not like 'blob:%')::int as db,
              count(*) filter (where ${place.column} like 'blob:%')::int as blob
         from ${place.table}`,
    );
    out.push({ name: place.name, inDatabase: Number(rows[0]?.db ?? 0), inBlob: Number(rows[0]?.blob ?? 0) });
  }
  return out;
}

/** Platform owner: how many files are still in the database, and how many are in Blob. */
export const fileStorageStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    if (!(await isOwner(sql, context.userId))) return { ok: false as const, error: "Only the platform owner sees this." };
    const { asOwner } = await import("@/lib/db");
    const { storeMode } = await import("@/lib/porch/stored-file.server");
    const places = await asOwner(() => counts(sql));
    return { ok: true as const, connected: storeMode() !== "db", places };
  });

/** Platform owner: move the next small batch of files to Blob. Returns how many are left. */
export const moveFilesToBlob = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    if (!(await isOwner(sql, context.userId))) {
      noteAttempt(context.userId, "move-files", "Tried to move files without being the platform owner.");
      return { ok: false as const, error: "Only the platform owner can do this." };
    }
    const { asOwner } = await import("@/lib/db");
    const { storeMode, storeFile, storeDataUrl } = await import("@/lib/porch/stored-file.server");
    if (storeMode() === "db") return { ok: false as const, error: "Blob storage isn't connected here." };
    let moved = 0;
    await asOwner(async () => {
      for (const place of PLACES) {
        if (moved >= 15) break;
        if (!(await exists(sql, place.table, place.column))) continue;
        const rows = await sql.query<{ k: string; value: string; mime: string | null }>(
          `select ${place.key}::text as k, ${place.column} as value, ${place.mime} as mime from ${place.table}
            where coalesce(${place.column}, '') <> '' and ${place.column} not like 'blob:%' limit ${15 - moved}`,
        );
        for (const row of rows) {
          const stored = row.value.startsWith("data:")
            ? await storeDataUrl(place.folder, row.value)
            : await storeFile(place.folder, new Uint8Array(Buffer.from(row.value, "base64")), row.mime || "application/octet-stream");
          // Only replace it if it hasn't changed meanwhile.
          await sql.query(`update ${place.table} set ${place.column} = $1 where ${place.key}::text = $2 and ${place.column} = $3`, [stored, row.k, row.value]);
          moved += 1;
        }
      }
    });
    const left = (await asOwner(() => counts(sql))).reduce((n, p) => n + p.inDatabase, 0);
    return { ok: true as const, moved, left };
  });
