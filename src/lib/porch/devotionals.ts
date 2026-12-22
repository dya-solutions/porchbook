// 12 Dec 2026 (JT): a church's own devotionals, one per day. Admins write them ahead of time (they
// appear on their day) and edit or delete past ones; members read today's and "Previous days".
// Each devotional: date, title, scripture verse and its reference, message, prayer (optional).
// It is shown when the church's devotional (Manage → Settings → Devotional) is "Our own"; writing
// the first one sets that up. Phaneroo's daily devotional and website devotionals are unchanged.
import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { noteAttempt } from "@/lib/porch/guard.server";
import { setupDone } from "@/lib/setup-state";

export type Devotional = { id: number; day: string; title: string; verse: string; reference: string; message: string; prayer: string };
export type DevotionalCard = { id: number; day: string; title: string };

const rec = (input: unknown): Record<string, unknown> => (input && typeof input === "object" ? (input as Record<string, unknown>) : {});
const yes = (value: unknown) => value === true || value === "t" || value === "true" || value === 1 || value === "1";
const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\r/g, "").trim().slice(0, max) : "");

/** The phone's own date ("2026-12-12"), kept within a day of the server's, so nobody reads days ahead. */
function todayOf(value: unknown): string {
  const server = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const asked = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : iso(server);
  const low = iso(new Date(server.getTime() - 36 * 3600 * 1000));
  const high = iso(new Date(server.getTime() + 36 * 3600 * 1000));
  return asked < low ? low : asked > high ? high : asked;
}
const dayOf = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : "");

let ready = false;
export async function ensure(sql: Sql) {
  if (setupDone()) return; // 22 Dec 2026: already done at this update (setup-all.server.ts)
  if (ready) return;
  // Read's own set-up adds porch_settings.devotion_source (and the rest of Read's tables). Without it,
  // a brand-new church's first devotional failed when nobody had opened Read yet.
  const { readTablesReady } = await import("@/lib/porch/read");
  await readTablesReady(sql as never);
  const { asOwner } = await import("@/lib/db");
  await asOwner(async () => {
    await sql.query(`create table if not exists church_devotionals (
      id serial primary key,
      porch_id integer not null references porches(id),
      day date not null,
      title text not null default '',
      verse text not null default '',
      reference text not null default '',
      message text not null default '',
      prayer text not null default '',
      author_id text not null default '',
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )`);
    await sql.query("create unique index if not exists church_devotionals_day on church_devotionals (porch_id, day)");
    const { lockTable } = await import("@/lib/porch/porch-foundation");
    await lockTable(sql, "church_devotionals");
  });
  ready = true;
}

async function who(sql: Sql, userId: string) {
  const rows = await sql.query<{ porch: number | null; admin: unknown }>("select my_porch($1) as porch, is_porch_admin($1) as admin", [userId]);
  return { porch: Number(rows[0]?.porch ?? 0), admin: yes(rows[0]?.admin) };
}

async function sourceOf(sql: Sql, porch: number): Promise<string> {
  const rows = await sql.query<{ source: string }>("select devotion_source as source from porch_settings where porch_id = $1", [porch]).catch(() => []);
  const source = rows[0]?.source ?? "none";
  if (source === "phaneroo") return porch === 1 ? "phaneroo" : "none";
  return source === "own" || source === "link" ? source : "none";
}

/** The one devotional the church typed before (Porch settings, "Our own") becomes a dated one, once. */
async function bringOldOne(sql: Sql, porch: number, today: string, userId: string) {
  const count = await sql.query<{ n: number }>("select count(*)::int as n from church_devotionals where porch_id = $1", [porch]);
  if (Number(count[0]?.n ?? 0) > 0) return;
  const old = await sql.query<{ body: string }>("select body from read_docs where key = 'devotion' and porch_id = $1", [porch]).catch(() => []);
  const body = (old[0]?.body ?? "").trim();
  if (!body) return;
  const [title, ...rest] = body.split("\n");
  await sql.query(
    "insert into church_devotionals (porch_id, day, title, message, author_id) values ($1, $2, $3, $4, $5) on conflict do nothing",
    [porch, today, title.trim().slice(0, 120) || "Devotional", rest.join("\n").trim().slice(0, 8000), userId],
  );
}

const COLUMNS = "id, to_char(day, 'YYYY-MM-DD') as day, title, verse, reference, message, prayer";
type Row = { id: number; day: string; title: string; verse: string; reference: string; message: string; prayer: string };
const shape = (row: Row): Devotional => ({ id: Number(row.id), day: row.day, title: row.title, verse: row.verse, reference: row.reference, message: row.message, prayer: row.prayer });

/** Read → Today's devotional (the church's own): today's (or the latest before it) and previous days. */
export const devotionalToday = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ today: todayOf(rec(input).today) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql);
    const me = await who(sql, context.userId);
    if (!me.porch) return { ok: false as const, error: "Join a church first." };
    const source = await sourceOf(sql, me.porch);
    if (source === "own") await bringOldOne(sql, me.porch, data.today, context.userId);
    const shown = await sql.query<Row>(`select ${COLUMNS} from church_devotionals where porch_id = $1 and day <= $2::date order by day desc limit 1`, [me.porch, data.today]);
    const previous = await sql.query<{ id: number; day: string; title: string }>(
      "select id, to_char(day, 'YYYY-MM-DD') as day, title from church_devotionals where porch_id = $1 and day <= $2::date order by day desc limit 91",
      [me.porch, data.today],
    );
    const ahead = me.admin ? await sql.query<{ n: number }>("select count(*)::int as n from church_devotionals where porch_id = $1 and day > $2::date", [me.porch, data.today]) : [];
    return {
      ok: true as const,
      source,
      canWrite: me.admin,
      today: data.today,
      devotional: shown[0] ? shape(shown[0]) : null,
      previous: previous.filter((row) => Number(row.id) !== Number(shown[0]?.id)).slice(0, 90).map((row) => ({ id: Number(row.id), day: row.day, title: row.title })) satisfies DevotionalCard[],
      waiting: Number(ahead[0]?.n ?? 0),
    };
  });

/** One devotional (members: only today's and earlier days). */
export const openDevotional = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: Math.trunc(Number(rec(input).id) || 0), today: todayOf(rec(input).today) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql);
    const me = await who(sql, context.userId);
    const rows = await sql.query<Row>(`select ${COLUMNS} from church_devotionals where porch_id = $1 and id = $2 and ($3 or day <= $4::date)`, [me.porch, data.id, me.admin, data.today]);
    if (!rows[0]) return { ok: false as const, error: "That devotional isn't here." };
    return { ok: true as const, devotional: shape(rows[0]) };
  });

/** Manage → Settings → Devotional: every devotional, future ones first (admins). */
export const listDevotionals = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ today: todayOf(rec(input).today) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql);
    const me = await who(sql, context.userId);
    if (!me.admin) return { ok: false as const, error: "Only an admin writes the devotionals." };
    const source = await sourceOf(sql, me.porch);
    if (source === "own") await bringOldOne(sql, me.porch, data.today, context.userId);
    const rows = await sql.query<Row>(`select ${COLUMNS} from church_devotionals where porch_id = $1 order by day desc limit 400`, [me.porch]);
    return { ok: true as const, source, today: data.today, devotionals: rows.map(shape) };
  });

/** Write or edit one (admins). The first one written makes "Our own" the church's devotional. */
export const saveDevotional = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = rec(input);
    return {
      id: Math.trunc(Number(raw.id) || 0),
      day: dayOf(raw.day),
      title: text(raw.title, 120).replace(/\n/g, " "),
      verse: text(raw.verse, 1500),
      reference: text(raw.reference, 80).replace(/\n/g, " "),
      message: text(raw.message, 8000),
      prayer: text(raw.prayer, 2000),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql);
    const me = await who(sql, context.userId);
    if (!me.admin) {
      noteAttempt(context.userId, "devotional", "Tried to write a devotional without being an admin.");
      return { ok: false as const, error: "Only an admin writes the devotionals." };
    }
    if (!data.day) return { ok: false as const, error: "Choose the day it is for." };
    if (!data.title) return { ok: false as const, error: "Give it a title." };
    if (!data.message) return { ok: false as const, error: "Write the message." };
    const taken = await sql.query<{ id: number }>("select id from church_devotionals where porch_id = $1 and day = $2::date and id <> $3", [me.porch, data.day, data.id]);
    if (taken.length) return { ok: false as const, error: "There's already a devotional on that day. Edit that one, or choose another day." };
    let id = data.id;
    if (id) {
      const done = await sql.query<{ id: number }>(
        "update church_devotionals set day = $3::date, title = $4, verse = $5, reference = $6, message = $7, prayer = $8, updated_at = now() where porch_id = $1 and id = $2 returning id",
        [me.porch, id, data.day, data.title, data.verse, data.reference, data.message, data.prayer],
      );
      if (!done.length) return { ok: false as const, error: "That devotional isn't here." };
    } else {
      const made = await sql.query<{ id: number }>(
        "insert into church_devotionals (porch_id, day, title, verse, reference, message, prayer, author_id) values ($1, $2::date, $3, $4, $5, $6, $7, $8) returning id",
        [me.porch, data.day, data.title, data.verse, data.reference, data.message, data.prayer, context.userId],
      );
      id = Number(made[0]?.id ?? 0);
    }
    // Writing one makes the church's devotional its own (it replaces a link chosen before).
    if ((await sourceOf(sql, me.porch)) !== "own") {
      await sql.query(
        `insert into porch_settings (porch_id, devotion_source, updated_at) values ($1, 'own', now())
         on conflict (porch_id) do update set devotion_source = 'own', updated_at = now()`,
        [me.porch],
      );
    }
    return { ok: true as const, id };
  });

export const deleteDevotional = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: Math.trunc(Number(rec(input).id) || 0) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql);
    const me = await who(sql, context.userId);
    if (!me.admin) {
      noteAttempt(context.userId, "devotional", "Tried to delete a devotional without being an admin.");
      return { ok: false as const, error: "Only an admin can delete a devotional." };
    }
    const gone = await sql.query("delete from church_devotionals where porch_id = $1 and id = $2 returning id", [me.porch, data.id]);
    return gone.length ? { ok: true as const } : { ok: false as const, error: "That devotional isn't here." };
  });
