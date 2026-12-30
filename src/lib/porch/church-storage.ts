// 12 Dec 2026 (JT): storage allowance per church (see church-storage.server.ts).
// Admins: what's used and the biggest files (Manage → Settings → Storage), with a delete for each.
// The platform owner: every church's use, raising one church's allowance, and Blob's total.
import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { noteAttempt } from "@/lib/porch/guard.server";

const yes = (value: unknown) => value === true || value === "t" || value === "true" || value === 1 || value === "1";

async function adminPorch(sql: Sql, userId: string): Promise<number> {
  const rows = await sql.query<{ admin: unknown; porch: number | null }>("select is_porch_admin($1) as admin, my_porch($1) as porch", [userId]);
  return yes(rows[0]?.admin) && rows[0]?.porch ? Number(rows[0].porch) : 0;
}
async function isOwner(sql: Sql, userId: string) {
  const rows = await sql.query<{ ok: unknown }>("select is_platform_owner($1) as ok", [userId]);
  return yes(rows[0]?.ok);
}

const KINDS = ["book", "cover", "prayer", "photo", "flyer", "church", "office", "office-copy", "market"] as const;

/** Manage → Settings → Storage: what the church uses, and its biggest files. */
export const churchStorage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const porch = await adminPorch(sql, context.userId);
    if (!porch) return { ok: false as const, error: "Only an admin sees the church's storage." };
    const { asOwner } = await import("@/lib/db");
    const { churchUsage } = await import("@/lib/porch/church-storage.server");
    const usage = await asOwner(() => churchUsage(sql, porch));
    return { ok: true as const, used: usage.used, allowance: usage.allowance, files: usage.files.slice(0, 25), count: usage.files.length };
  });

/** Delete one of the church's files (the book, post or event stays, without that file). */
export const deleteChurchFile = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = (input ?? {}) as Record<string, unknown>;
    const kind = KINDS.find((k) => k === raw.kind) ?? "";
    return { kind, key: typeof raw.key === "string" ? raw.key.slice(0, 60) : "" };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const porch = await adminPorch(sql, context.userId);
    if (!porch) {
      noteAttempt(context.userId, "delete-church-file", "Tried to delete a church file without being its admin.");
      return { ok: false as const, error: "Only an admin can delete the church's files." };
    }
    if (!data.kind || !data.key) return { ok: false as const, error: "Pick a file." };
    const { asOwner } = await import("@/lib/db");
    const { clearChurchFile } = await import("@/lib/porch/church-storage.server");
    const { deleteStored } = await import("@/lib/porch/stored-file.server");
    const value = await asOwner(() => clearChurchFile(sql, porch, data.kind as (typeof KINDS)[number], data.key));
    if (!value) return { ok: false as const, error: "That file isn't here any more." };
    await deleteStored(value).catch(() => undefined);
    return { ok: true as const };
  });

/** Platform → Storage: Blob's total across all churches, and each church's use and allowance. */
export const platformStorage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    if (!(await isOwner(sql, context.userId))) return { ok: false as const, error: "Only the platform owner sees this." };
    const { asOwner } = await import("@/lib/db");
    const { churchUsage, FREE_PLAN_BYTES, R2_FREE_BYTES } = await import("@/lib/porch/church-storage.server");
    const { storeTotal, storeMode } = await import("@/lib/porch/stored-file.server");
    const churches = await asOwner(async () => {
      const rows = await sql.query<{ id: number; name: string }>("select id, name from porches where kind = 'church' and coalesce(status, '') <> 'declined' order by name");
      const out: { id: number; name: string; used: number; allowance: number }[] = [];
      for (const row of rows) {
        const usage = await churchUsage(sql, Number(row.id));
        out.push({ id: Number(row.id), name: row.name, used: usage.used, allowance: usage.allowance });
      }
      return out;
    });
    const total = await storeTotal().catch(() => null);
    return {
      ok: true as const,
      connected: storeMode() !== "db",
      // Without Blob (a test computer), the churches' own files stand in for the total.
      total: total?.bytes ?? churches.reduce((sum, c) => sum + c.used, 0),
      files: total?.files ?? null,
      // 24 Dec 2026: R2's free plan is 10 GB (Blob's is 1 GB).
      store: storeMode() === "r2" ? ("r2" as const) : ("blob" as const),
      limit: storeMode() === "r2" ? R2_FREE_BYTES : FREE_PLAN_BYTES,
      churches: churches.sort((a, b) => b.used - a.used),
    };
  });

/** Platform owner: set one church's allowance (MB). */
export const setChurchAllowance = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = (input ?? {}) as Record<string, unknown>;
    return { porchId: Math.trunc(Number(raw.porchId) || 0), mb: Math.trunc(Number(raw.mb) || 0) };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    if (!(await isOwner(sql, context.userId))) {
      noteAttempt(context.userId, "storage-allowance", "Tried to change a church's storage allowance without being the platform owner.");
      return { ok: false as const, error: "Only the platform owner can change this." };
    }
    if (data.mb < 10 || data.mb > 1024) return { ok: false as const, error: "Choose between 10 and 1024 MB." };
    const { asOwner } = await import("@/lib/db");
    const { setAllowanceMb } = await import("@/lib/porch/church-storage.server");
    const found = await asOwner(() => sql.query("select 1 from porches where id = $1 and kind = 'church'", [data.porchId]));
    if (!found.length) return { ok: false as const, error: "That church isn't here." };
    await asOwner(() => setAllowanceMb(sql, data.porchId, data.mb));
    return { ok: true as const };
  });
