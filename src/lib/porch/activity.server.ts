// 31 Dec 2026 (JT): daily activity counting, numbers only. Per day (UTC) and per church:
// - counted as it happens: active people (once a day each), Tour doors opened, Read opened, emails sent;
// - counted from what's already in the database, once a day after the day ends ("rolled up"):
//   new accounts, confirmed emails, people joining a church, posts, first posts, reactions, comments,
//   messages (how many, never what they say), calls and call minutes, Market posts.
// Today's rolled-up numbers are counted on the spot. Nothing here keeps any words, pictures or names:
// activity_days holds numbers; activity_people holds, per account, only the first, last and previous
// day it was used (for "active this week" and "how many come back").
// No outside analytics: nothing leaves Porchbook.
import type { Sql } from "@/lib/db";
import { setupDone } from "@/lib/setup-state";
import { USE_KEYS } from "@/lib/porch/activity-keys";

export const utcDay = (at = new Date()) => at.toISOString().slice(0, 10);
export const dayBefore = (day: string, days: number) =>
  utcDay(new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000));

let ready: Promise<void> | null = null;
export function ensureActivity(sql: Sql) {
  if (setupDone()) return Promise.resolve(); // already done at this update (setup-all.server.ts)
  ready ??= (async () => {
    await sql.query(`create table if not exists activity_days (
      day date not null,
      porch_id integer not null default 0,
      what text not null,
      n bigint not null default 0,
      primary key (day, porch_id, what)
    )`);
    await sql.query(
      "create index if not exists activity_days_porch on activity_days (porch_id, day)",
    );
    await sql.query(`create table if not exists activity_people (
      user_id text primary key,
      first_day date not null,
      last_day date not null,
      prev_day date
    )`);
    await sql.query(
      "create index if not exists activity_people_last on activity_people (last_day)",
    );
    await sql.query(
      "create table if not exists activity_rollup (id integer primary key default 1, done_through date)",
    );
    // One church's numbers are church-private: the app's limited account only sees its own church's rows.
    const { lockTable } = await import("@/lib/porch/porch-foundation");
    await lockTable(sql, "activity_days");
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

async function owner<T>(fn: () => Promise<T>): Promise<T> {
  const { asOwner } = await import("@/lib/db");
  return asOwner(fn);
}

/** Add to one number (runs as the database owner: it may be any church's row). */
export async function bump(sql: Sql, porchId: number, what: string, n = 1, day = utcDay()) {
  if (!n) return;
  await owner(() =>
    sql.query(
      `insert into activity_days (day, porch_id, what, n) values ($1::date, $2, $3, $4)
       on conflict (day, porch_id, what) do update set n = activity_days.n + excluded.n`,
      [day, porchId || 0, what, n],
    ),
  );
}

async function churchOf(sql: Sql, userId: string): Promise<number> {
  const rows = await owner(() =>
    sql.query<{ porch: number | null }>("select church_of($1) as porch", [userId]),
  );
  return Number(rows[0]?.porch ?? 0) || 0;
}

// Each server copy remembers who it has already counted today, so the message check (every 10 s)
// asks the database at most once a day per person.
const countedToday = new Map<string, string>();

/** This person used Porchbook today: counted once a day (and "came back" when they'd been before). */
export async function markActive(sql: Sql, userId: string) {
  const day = utcDay();
  if (!userId || countedToday.get(userId) === day) return;
  await ensureActivity(sql);
  const rows = await owner(() =>
    sql.query<{ prev: string | null }>(
      `insert into activity_people (user_id, first_day, last_day) values ($1, $2::date, $2::date)
       on conflict (user_id) do update set prev_day = activity_people.last_day, last_day = excluded.last_day
         where activity_people.last_day < excluded.last_day
       returning prev_day::text as prev`,
      [userId, day],
    ),
  );
  if (countedToday.size > 20_000) countedToday.clear();
  countedToday.set(userId, day);
  if (!rows.length) return; // already counted today (by another server copy)
  const porch = await churchOf(sql, userId);
  await bump(sql, porch, "active", 1, day);
  if (rows[0].prev) await bump(sql, porch, "returning", 1, day);
}

/** A Tour door or Read was opened (the phone sends each at most once a day). */
export async function markUse(sql: Sql, userId: string, what: string) {
  if (!(USE_KEYS as readonly string[]).includes(what)) return false;
  await ensureActivity(sql);
  await bump(sql, await churchOf(sql, userId), what);
  return true;
}

/** One email went out through Brevo (the free plan allows 300 a day). Never stops the email. */
export async function countEmail() {
  try {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await ensureActivity(sql);
    await bump(sql, 0, "emails");
  } catch (error) {
    console.error(
      "[activity] couldn't count an email:",
      error instanceof Error ? error.message : String(error),
    );
  }
}

/**
 * The numbers that come from what's already in the database, for days from..to (to not included):
 * [what, SQL giving (day, porch, n)]. Public posts, their reactions and comments count for the porch
 * that posted. Messages are only counted.
 */
const FROM_DATABASE: [string, string][] = [
  [
    "signups",
    `select ("createdAt" at time zone 'utc')::date as day, coalesce(church_of(id), 0) as porch, count(*) as n from "user" where "createdAt" >= $1 and "createdAt" < $2 group by 1, 2`,
  ],
  [
    "confirmed",
    `select (email_verified_at at time zone 'utc')::date, coalesce(church_of(user_id), 0), count(*) from profiles where email_verified_at >= $1 and email_verified_at < $2 group by 1, 2`,
  ],
  [
    "joined",
    `select (m.joined_at at time zone 'utc')::date, m.porch_id, count(*) from porch_members m join porches c on c.id = m.porch_id and c.kind = 'church' where m.joined_at >= $1 and m.joined_at < $2 group by 1, 2`,
  ],
  [
    "posts",
    `select day, porch, sum(n) from (
     select (created_at at time zone 'utc')::date as day, coalesce(porch_id, 0) as porch, count(*) as n from posts where created_at >= $1 and created_at < $2 group by 1, 2
     union all
     select (created_at at time zone 'utc')::date, porch_id, count(*) from public_posts where created_at >= $1 and created_at < $2 group by 1, 2) x group by 1, 2`,
  ],
  [
    "first_posts",
    `select (first at time zone 'utc')::date, coalesce(church_of(author_id), 0), count(*)
     from (select author_id, min(created_at) as first from posts group by author_id) f where first >= $1 and first < $2 group by 1, 2`,
  ],
  [
    "reactions",
    `select day, porch, sum(n) from (
     select (created_at at time zone 'utc')::date as day, coalesce(porch_id, 0) as porch, count(*) as n from reactions where created_at >= $1 and created_at < $2 group by 1, 2
     union all
     select (r.created_at at time zone 'utc')::date, p.porch_id, count(*) from public_reactions r join public_posts p on p.id = r.post_id where r.created_at >= $1 and r.created_at < $2 group by 1, 2) x group by 1, 2`,
  ],
  [
    "comments",
    `select day, porch, sum(n) from (
     select (created_at at time zone 'utc')::date as day, coalesce(porch_id, 0) as porch, count(*) as n from comments where created_at >= $1 and created_at < $2 group by 1, 2
     union all
     select (k.created_at at time zone 'utc')::date, p.porch_id, count(*) from public_comments k join public_posts p on p.id = k.post_id where k.created_at >= $1 and k.created_at < $2 group by 1, 2) x group by 1, 2`,
  ],
  [
    "messages",
    `select (created_at at time zone 'utc')::date, coalesce(porch_id, 0), count(*) from messages where created_at >= $1 and created_at < $2 group by 1, 2`,
  ],
  [
    "calls",
    `select (answered_at at time zone 'utc')::date, coalesce(church_of(caller_id), 0), count(*) from line_calls where answered_at >= $1 and answered_at < $2 group by 1, 2`,
  ],
  [
    "call_minutes",
    `select (answered_at at time zone 'utc')::date, coalesce(church_of(caller_id), 0),
     round(sum(extract(epoch from (coalesce(ended_at, least(now(), answered_at + interval '3 hours')) - answered_at)) / 60))
     from line_calls where answered_at >= $1 and answered_at < $2 group by 1, 2`,
  ],
  [
    "market_posts",
    `select (created_at at time zone 'utc')::date, porch_id, count(*) from market_posts where created_at >= $1 and created_at < $2 group by 1, 2`,
  ],
];
export const ROLLED_UP = FROM_DATABASE.map(([what]) => what);

export type DayRow = { day: string; porch: number; what: string; n: number };

/** Count the database's own numbers for [from, to). Runs as the owner (every church). */
export async function countFromDatabase(sql: Sql, from: string, to: string): Promise<DayRow[]> {
  return owner(async () => {
    const out: DayRow[] = [];
    for (const [what, query] of FROM_DATABASE) {
      const rows = await sql.query<{
        day: string;
        porch: number | null;
        n: number | string | null;
      }>(`select q.day::text as day, q.porch, q.n from (${query}) as q(day, porch, n)`, [
        `${from}T00:00:00Z`,
        `${to}T00:00:00Z`,
      ]);
      for (const row of rows) {
        const count = Number(row.n ?? 0);
        if (!count) continue;
        out.push({
          day: String(row.day).slice(0, 10),
          porch: Number(row.porch ?? 0) || 0,
          what,
          n: count,
        });
      }
    }
    return out;
  });
}

/** Store the database's numbers for every finished day not stored yet (the first time: all of them). */
export async function rollUp(sql: Sql) {
  await ensureActivity(sql);
  const today = utcDay();
  await owner(async () => {
    const state = await sql.query<{ done: string | null }>(
      "select done_through::text as done from activity_rollup where id = 1",
    );
    const done = state[0]?.done ?? null;
    if (done && done >= dayBefore(today, 1)) return;
    const from = done ? dayBefore(done, -1) : "2000-01-01";
    // One row per day, church and number (a church with no number is counted as 0, so two can meet).
    const merged = new Map<string, DayRow>();
    for (const row of await countFromDatabase(sql, from, today)) {
      const key = `${row.day}|${row.porch}|${row.what}`;
      const had = merged.get(key);
      if (had) had.n += row.n;
      else merged.set(key, { ...row });
    }
    const rows = [...merged.values()];
    // All the days in one statement (the first roll-up on a site with a long history has thousands).
    for (let i = 0; i < rows.length; i += 5000) {
      const part = rows.slice(i, i + 5000);
      await sql.query(
        `insert into activity_days (day, porch_id, what, n)
         select d::date, p, w, n from unnest($1::text[], $2::int[], $3::text[], $4::bigint[]) as t(d, p, w, n)
         on conflict (day, porch_id, what) do update set n = excluded.n`,
        [part.map((r) => r.day), part.map((r) => r.porch), part.map((r) => r.what), part.map((r) => r.n)],
      );
    }
    await sql.query(
      `insert into activity_rollup (id, done_through) values (1, $1::date)
       on conflict (id) do update set done_through = greatest(activity_rollup.done_through, excluded.done_through)`,
      [dayBefore(today, 1)],
    );
  });
}
