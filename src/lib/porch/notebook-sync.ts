// 12 Dec 2026 (JT): My notebook works fully offline. The phone keeps every note (notebook-store.ts)
// and sends its changes here when there's data. Each note carries a version (the time it was last
// saved here, in milliseconds). A change made on the phone says which version it started from; if
// the note was changed somewhere else since then, BOTH versions are kept: the other one stays as
// it is and the phone's becomes a new note marked "(copy from this phone)". Nothing is lost.
// Same table as before (notebook_notes in read.ts): old notes open in the new notebook unchanged.
import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { setupDone } from "@/lib/setup-state";

export type SyncedNote = {
  id: string;
  title: string;
  subtitle: string;
  phaneroo: string;
  kind: string;
  body: string;
  pinned: boolean;
  ver: number;
};

const rec = (input: unknown): Record<string, unknown> => (input && typeof input === "object" ? (input as Record<string, unknown>) : {});
const str = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, max) : "");
const yes = (value: unknown) => value === true || value === "t" || value === "true" || value === 1;
const LIMIT = 100;

let ready = false;
export async function ensure(sql: Sql) {
  if (setupDone()) return; // 22 Dec 2026: already done at this update (setup-all.server.ts)
  if (ready) return;
  // read.ts makes the table (as it always has); this only adds the pin.
  const { readTablesReady } = await import("@/lib/porch/read");
  await readTablesReady(sql);
  await sql.query("alter table notebook_notes add column if not exists pinned boolean not null default false");
  ready = true;
}

const COLUMNS = "id, title, subtitle, phaneroo, kind, body, pinned, floor(extract(epoch from updated_at) * 1000)::bigint::text as ver";
type Row = { id: string; title: string; subtitle: string; phaneroo: string; kind: string; body: string; pinned: unknown; ver: string };
const shape = (row: Row): SyncedNote => ({
  id: row.id,
  title: row.title,
  subtitle: row.subtitle,
  phaneroo: row.phaneroo,
  kind: row.kind === "office" ? "office" : "personal",
  body: row.body,
  pinned: yes(row.pinned),
  ver: Number(row.ver),
});

/** Every note of mine, with its words (the phone keeps them all, to read with no data). */
export const notebookAll = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await ensure(sql);
    const rows = await sql.query<Row>(`select ${COLUMNS} from notebook_notes where user_id = $1 and deleted_at is null order by updated_at desc limit ${LIMIT + 20}`, [context.userId]);
    return { ok: true as const, notes: rows.map(shape) };
  });

async function insert(sql: Sql, userId: string, note: { title: string; subtitle: string; phaneroo: string; kind: string; body: string; pinned: boolean }) {
  await sql.query(`delete from notebook_notes where user_id = $1 and deleted_at < now() - interval '75 seconds'`, [userId]);
  const count = await sql.query<{ n: number }>("select count(*)::int as n from notebook_notes where user_id = $1 and deleted_at is null", [userId]);
  if (Number(count[0]?.n ?? 0) >= LIMIT) return null;
  const id = `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const rows = await sql.query<Row>(
    `insert into notebook_notes (id, user_id, title, subtitle, phaneroo, kind, body, pinned) values ($1, $2, $3, $4, $5, $6, $7, $8) returning ${COLUMNS}`,
    [id, userId, note.title, note.subtitle, note.phaneroo, note.kind, note.body, note.pinned],
  );
  return rows[0] ? shape(rows[0]) : null;
}

/**
 * One change from the phone: a new note (no id, or a "local-" id), an edit, a pin, or a delete.
 * base = the version the phone's edit started from.
 */
export const notebookPush = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = rec(input);
    const id = str(raw.id, 80);
    return {
      id: id.startsWith("local-") ? "" : id,
      base: Math.max(0, Math.trunc(Number(raw.base) || 0)),
      title: str(raw.title, 60).trim(),
      subtitle: str(raw.subtitle, 80).trim(),
      phaneroo: str(raw.phaneroo, 8),
      kind: raw.kind === "office" ? "office" : "personal",
      body: str(raw.body, 8000),
      pinned: yes(raw.pinned),
      deleted: yes(raw.deleted),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql);
    const words = { title: data.title, subtitle: data.subtitle, phaneroo: data.phaneroo, kind: data.kind, body: data.body, pinned: data.pinned };
    if (!data.id) {
      if (data.deleted) return { ok: true as const, gone: true };
      if (!data.title && !data.body.trim()) return { ok: true as const, gone: true };
      const made = await insert(sql, context.userId, words);
      return made ? { ok: true as const, note: made } : { ok: false as const, error: "The notebook is full (100 notes). Delete some to add more." };
    }
    const rows = await sql.query<Row & { deleted: unknown }>(`select ${COLUMNS}, deleted_at is not null as deleted from notebook_notes where id = $1 and user_id = $2`, [data.id, context.userId]);
    const there = rows[0];
    if (!there || yes(there.deleted)) {
      // Deleted somewhere else: the phone's words are kept as a new note (unless the phone deleted it too).
      if (data.deleted || (!data.title && !data.body.trim())) return { ok: true as const, gone: true };
      const made = await insert(sql, context.userId, words);
      return made ? { ok: true as const, note: made, revived: true } : { ok: false as const, error: "The notebook is full (100 notes). Delete some to add more." };
    }
    const sameWords = there.title === data.title && there.body === data.body;
    const changedElsewhere = Number(there.ver) > data.base;
    if (data.deleted) {
      // Changed on another device after this phone last saw it: keep it (the newer words win over a delete).
      if (changedElsewhere && !sameWords) return { ok: true as const, note: shape(there), keptNewer: true };
      await sql.query("update notebook_notes set deleted_at = now() where id = $1 and user_id = $2", [data.id, context.userId]);
      return { ok: true as const, gone: true };
    }
    if (changedElsewhere && !sameWords) {
      // Changed in two places: keep both.
      const copyTitle = `${(data.title || "Untitled").slice(0, 34)} (copy from this phone)`;
      const made = await insert(sql, context.userId, { ...words, title: copyTitle, pinned: false });
      if (!made) return { ok: false as const, error: "This note was changed on another device too, and the notebook is full, so this phone's copy couldn't be added. Delete a note to make room." };
      return { ok: true as const, note: shape(there), copy: made };
    }
    const done = await sql.query<Row>(
      `update notebook_notes set title = $3, subtitle = $4, phaneroo = $5, kind = $6, body = $7, pinned = $8,
         updated_at = case when title = $3 and body = $7 and subtitle = $4 and phaneroo = $5 and kind = $6 then updated_at else now() end
       where id = $1 and user_id = $2 returning ${COLUMNS}`,
      [data.id, context.userId, data.title, data.subtitle, data.phaneroo, data.kind, data.body, data.pinned],
    );
    return { ok: true as const, note: done[0] ? shape(done[0]) : shape(there) };
  });
