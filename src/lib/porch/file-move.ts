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

// ---------------- 24 Dec 2026 (JT): copying every file from Vercel Blob to Cloudflare R2 ----------------
// Only the platform owner, from Platform, after seeing the counts (that button is JT's yes). It
// runs on Vercel because only Vercel can read the Blob store (its own sign-in token; there's no Blob
// key on JT's computer). It copies, keeping each path, so no database row changes. It deletes
// nothing from Blob. A file already in R2 with the same size is skipped, so it can be run again.

type Listed = { pathname: string; size: number };

async function bothLists(): Promise<{ blob: Listed[]; r2: Listed[] }> {
  const { blobList } = await import("@/lib/porch/stored-file.server");
  const { r2List } = await import("@/lib/porch/r2.server");
  const [blob, r2] = await Promise.all([blobList(), r2List()]);
  return { blob, r2 };
}
function stillToCopy(blob: Listed[], r2: Listed[]) {
  const inR2 = new Map(r2.map((item) => [item.pathname, item.size]));
  return blob.filter((item) => inR2.get(item.pathname) !== item.size).sort((a, b) => a.pathname.localeCompare(b.pathname));
}
const sum = (list: Listed[]) => list.reduce((n, item) => n + item.size, 0);

/** Platform owner: which store is in use, and Blob and R2 side by side (files and bytes). */
export const r2CopyStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    if (!(await isOwner(sql, context.userId))) return { ok: false as const, error: "Only the platform owner sees this." };
    const { storeInfo } = await import("@/lib/porch/stored-file.server");
    const info = storeInfo();
    if (!info.blob || !info.r2) return { ok: true as const, ...info, ready: false as const };
    try {
      const { blob, r2 } = await bothLists();
      const todo = stillToCopy(blob, r2);
      return {
        ok: true as const,
        ...info,
        ready: true as const,
        blobFiles: blob.length,
        blobBytes: sum(blob),
        r2Files: r2.length,
        r2Bytes: sum(r2),
        toCopy: todo.length,
        toCopyBytes: sum(todo),
      };
    } catch (error) {
      console.error("[files] couldn't list Blob and R2:", error instanceof Error ? error.message : String(error));
      return { ok: false as const, error: "Couldn't count the files in Blob and R2. Check the R2 settings, then try again." };
    }
  });

/** Platform owner: copy the next 20 files from Blob to R2 (the page repeats it until none are left). */
export const copyBlobToR2 = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    if (!(await isOwner(sql, context.userId))) {
      noteAttempt(context.userId, "copy-files", "Tried to copy files to R2 without being the platform owner.");
      return { ok: false as const, error: "Only the platform owner can do this." };
    }
    const { storeInfo, blobRead } = await import("@/lib/porch/stored-file.server");
    const { r2Put, r2Head } = await import("@/lib/porch/r2.server");
    const info = storeInfo();
    if (!info.blob || !info.r2) return { ok: false as const, error: "Both Blob and R2 have to be connected to copy." };
    const { blob, r2 } = await bothLists();
    const todo = stillToCopy(blob, r2);
    const batch = todo.slice(0, 20);
    let copied = 0;
    const failed: string[] = [];
    for (const item of batch) {
      try {
        const file = await blobRead(item.pathname);
        if (!file) throw new Error("not readable in Blob");
        await r2Put(item.pathname, file.bytes, file.mime || "application/octet-stream");
        const check = await r2Head(item.pathname);
        if (check?.size !== item.size) throw new Error(`size in R2 ${check?.size ?? "none"}, in Blob ${item.size}`);
        copied += 1;
      } catch (error) {
        console.error(`[files] ${item.pathname} wasn't copied to R2:`, error instanceof Error ? error.message : String(error));
        failed.push(item.pathname);
      }
    }
    return { ok: true as const, copied, failed, left: todo.length - copied };
  });

/** Platform owner: open up to 5 files in both stores and compare them byte for byte. */
export const checkR2Sample = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    if (!(await isOwner(sql, context.userId))) return { ok: false as const, error: "Only the platform owner can do this." };
    const { storeInfo, blobRead } = await import("@/lib/porch/stored-file.server");
    const { r2Get } = await import("@/lib/porch/r2.server");
    const { createHash } = await import("node:crypto");
    const info = storeInfo();
    if (!info.blob || !info.r2) return { ok: false as const, error: "Both Blob and R2 have to be connected to compare." };
    const { blob } = await bothLists();
    const picked = [...blob].sort(() => Math.random() - 0.5).slice(0, 5);
    const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
    let same = 0;
    const different: string[] = [];
    for (const item of picked) {
      const a = await blobRead(item.pathname).catch(() => null);
      const response = await r2Get(item.pathname).catch(() => null);
      const b = response ? new Uint8Array(await response.arrayBuffer()) : null;
      if (a && b && hash(a.bytes) === hash(b)) same += 1;
      else different.push(item.pathname);
    }
    return { ok: true as const, checked: picked.length, same, different };
  });

/**
 * Platform owner: prove that a phone can send a file straight to R2 (the keys, and the bucket's
 * CORS rule) before switching. "start" signs an address for a tiny test file; the browser sends it;
 * "done" checks it arrived whole and deletes it. Only the test file is ever touched.
 */
export const r2UploadTest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = (input ?? {}) as Record<string, unknown>;
    const path = typeof raw.path === "string" && /^porchbook-check\/[0-9a-f-]{36}\.txt$/.test(raw.path) ? raw.path : "";
    return { step: raw.step === "done" ? ("done" as const) : ("start" as const), path };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    if (!(await isOwner(sql, context.userId))) {
      noteAttempt(context.userId, "copy-files", "Tried the R2 upload test without being the platform owner.");
      return { ok: false as const, error: "Only the platform owner can do this." };
    }
    const { r2Ready, r2SignedPut, r2Head, r2Delete } = await import("@/lib/porch/r2.server");
    if (!r2Ready()) return { ok: false as const, error: "R2 isn't connected yet." };
    const words = "Porchbook upload test";
    if (data.step === "start") {
      const { randomUUID } = await import("node:crypto");
      const path = `porchbook-check/${randomUUID()}.txt`;
      const target = await r2SignedPut(path, "text/plain", words.length, 600);
      return { ok: true as const, path, words, target };
    }
    if (!data.path) return { ok: false as const, error: "That test file isn't one Porchbook named." };
    const found = await r2Head(data.path).catch(() => null);
    await r2Delete(data.path).catch((error) => console.error("[files] the R2 test file wasn't removed:", error instanceof Error ? error.message : String(error)));
    return found?.size === words.length ? { ok: true as const, arrived: true } : { ok: false as const, error: "The test file didn't arrive in R2." };
  });
