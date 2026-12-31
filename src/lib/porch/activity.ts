// 31 Dec 2026 (JT): the platform dashboard (Platform, owners only) and a small version for a church's
// Lead admin (Manage → Overview, their own church only). Numbers only: never anyone's messages, posts,
// names of members or other private content. The numbers come from activity.server.ts.
//
// - countUse: a phone says a Tour door or Read was opened (once a day per phone; noteUse below).
// - platformDashboard: growth, activity, the sign-up funnel, every porch, what gets used, free limits.
// - churchNumbers: the same kind of numbers for the Lead admin's own church, nothing else.
import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { phoneGet, phoneSet } from "@/lib/data/phone";
import { reportProblem } from "@/lib/data/problems";
import { USE_KEYS, type UseKey } from "@/lib/porch/activity-keys";

const DAYS = 30;
const WEEKS = 12;

export type Point = { day: string; n: number };
export type Use = { key: string; n: number };
export type Limit = {
  key: string;
  name: string;
  used: number;
  of: number;
  unit: string;
  known: boolean;
  note: string;
};
export type PorchNumbers = {
  id: number;
  name: string;
  kind: string;
  status: string;
  members: number;
  activeWeek: number;
  posts: number;
  lastActive: string;
  lead: string;
  admins: number;
};
export type Active = {
  today: number;
  week: number;
  month: number;
  cameBack: number;
  eligible: number;
  days: Point[];
};
export type Funnel = { created: number; confirmed: number; joined: number; posted: number };
export type UseTotals = {
  doors: Use[];
  posts: number;
  reactions: number;
  comments: number;
  messages: number;
  calls: number;
  callMinutes: number;
  market: number;
};

export type PlatformDashboard =
  | { ok: false; error: string }
  | {
      ok: true;
      today: string;
      totals: { accounts: number; churches: number; ministries: number; waiting: number };
      signups: { days: Point[]; weeks: Point[] };
      active: Active;
      funnel: { all: Funnel; recent: Funnel };
      porches: PorchNumbers[];
      use: UseTotals;
      limits: Limit[];
    };

export type ChurchNumbers =
  | { ok: false; error: string }
  | {
      ok: true;
      today: string;
      name: string;
      members: number;
      active: Active;
      joined: Point[];
      use: UseTotals;
    };

/* ---------------- On the phone ---------------- */

/** A Tour door or Read was opened: counted at most once a day per phone (numbers only). */
export function noteUse(what: UseKey) {
  const day = new Date().toISOString().slice(0, 10);
  const name = `use-counted:${what}`;
  if (phoneGet<string>(name) === day) return;
  phoneSet(name, day);
  void countUse({ data: { what } }).catch((error) => reportProblem("activity:use", error));
}

export const countUse = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const what =
      input && typeof input === "object"
        ? String((input as Record<string, unknown>).what ?? "")
        : "";
    return { what: (USE_KEYS as readonly string[]).includes(what) ? what : "" };
  })
  .handler(async ({ context, data }) => {
    if (!data.what) return { ok: false as const };
    const sql = await getSql();
    const { markUse } = await import("@/lib/porch/activity.server");
    return { ok: await markUse(sql, context.userId, data.what) };
  });

/* ---------------- Shared counting (server) ---------------- */

const num = (value: unknown) => Number(value ?? 0) || 0;

function lastDays(today: string, count: number, dayBefore: (day: string, days: number) => string) {
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) out.push(dayBefore(today, i));
  return out;
}

/**
 * Every number per day since `from`, for one church (porchId) or all of them (null): the stored days,
 * plus today's numbers that are counted from the database on the spot.
 */
async function numbersSince(sql: Sql, from: string, porchId: number | null) {
  const activity = await import("@/lib/porch/activity.server");
  const today = activity.utcDay();
  await activity.rollUp(sql);
  const stored = await sql.query<{ day: string; what: string; n: number | string }>(
    `select day::text as day, what, sum(n) as n from activity_days
      where day >= $1::date and ($2::int is null or porch_id = $2) group by 1, 2`,
    [from, porchId],
  );
  const live = (await activity.countFromDatabase(sql, today, activity.dayBefore(today, -1))).filter(
    (row) => porchId === null || row.porch === porchId,
  );
  const byWhat = new Map<string, Map<string, number>>();
  const add = (what: string, day: string, n: number) => {
    const days = byWhat.get(what) ?? new Map<string, number>();
    days.set(day, (days.get(day) ?? 0) + n);
    byWhat.set(what, days);
  };
  for (const row of stored) add(row.what, String(row.day).slice(0, 10), num(row.n));
  for (const row of live) add(row.what, row.day, row.n);
  const series = (what: string, days: string[]): Point[] =>
    days.map((day) => ({ day, n: byWhat.get(what)?.get(day) ?? 0 }));
  const total = (what: string) =>
    [...(byWhat.get(what)?.values() ?? [])].reduce((sum, n) => sum + n, 0);
  return { today, series, total, dayBefore: activity.dayBefore };
}

function useTotals(total: (what: string) => number): UseTotals {
  return {
    doors: USE_KEYS.map((key) => ({ key, n: total(key) })),
    posts: total("posts"),
    reactions: total("reactions"),
    comments: total("comments"),
    messages: total("messages"),
    calls: total("calls"),
    callMinutes: total("call_minutes"),
    market: total("market_posts"),
  };
}

/* ---------------- The platform dashboard ---------------- */

export const platformDashboard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<PlatformDashboard> => {
    const sql = await getSql();
    const { isPlatformOwner } = await import("@/lib/porch/platform");
    if (!(await isPlatformOwner(sql, context.userId)))
      return { ok: false, error: "Only the platform owner sees this." };
    const { asOwner } = await import("@/lib/db");
    return asOwner(async () => {
      const activity = await import("@/lib/porch/activity.server");
      const today = activity.utcDay();
      const from = activity.dayBefore(today, WEEKS * 7 - 1);
      const n = await numbersSince(sql, from, null);
      const days = lastDays(today, DAYS, n.dayBefore);
      const totals = (
        await sql.query<{
          accounts: number;
          churches: number;
          ministries: number;
          waiting: number;
        }>(
          `select (select count(*)::int from "user") as accounts,
                  (select count(*)::int from porches where kind = 'church' and status <> 'declined') as churches,
                  (select count(*)::int from porches where kind = 'ministry' and status <> 'declined') as ministries,
                  (select count(*)::int from porches where status = 'waiting') as waiting`,
        )
      )[0];
      // Sign-ups per week: the last 12 weeks, each ending on the day shown.
      const weeks: Point[] = [];
      const allDays = lastDays(today, WEEKS * 7, n.dayBefore);
      const signupDays = n.series("signups", allDays);
      for (let w = 0; w < WEEKS; w += 1) {
        const chunk = signupDays.slice(w * 7, w * 7 + 7);
        weeks.push({ day: chunk[chunk.length - 1].day, n: chunk.reduce((sum, p) => sum + p.n, 0) });
      }
      const people = (
        await sql.query<{ today: number; week: number; month: number }>(
          `select count(*) filter (where last_day >= $1::date)::int as today,
                  count(*) filter (where last_day >= $1::date - 6)::int as week,
                  count(*) filter (where last_day >= $1::date - 29)::int as month
             from activity_people`,
          [today],
        )
      )[0];
      const back = (
        await sql.query<{ back: number; eligible: number }>(
          `select count(*) filter (where a.last_day >= $1::date - 6)::int as back, count(*)::int as eligible
             from "user" u left join activity_people a on a.user_id = u.id
            where u."createdAt" < ($1::date - 7)::timestamptz`,
          [today],
        )
      )[0];
      const funnelFor = async (since: string | null): Promise<Funnel> => {
        const row = (
          await sql.query<{ created: number; confirmed: number; joined: number; posted: number }>(
            `select count(*)::int as created,
                    count(*) filter (where p.email_verified_at is not null or u."emailVerified")::int as confirmed,
                    count(*) filter (where exists (select 1 from porch_members m join porches c on c.id = m.porch_id and c.kind = 'church' where m.user_id = u.id))::int as joined,
                    count(*) filter (where exists (select 1 from posts x where x.author_id = u.id))::int as posted
               from "user" u left join profiles p on p.user_id = u.id
              where ($1::timestamptz is null or u."createdAt" >= $1::timestamptz)`,
            [since],
          )
        )[0];
        return {
          created: num(row?.created),
          confirmed: num(row?.confirmed),
          joined: num(row?.joined),
          posted: num(row?.posted),
        };
      };
      const porchRows = await sql.query<{
        id: number;
        name: string;
        kind: string;
        status: string;
        members: number;
        active_week: number;
        posts: number;
        last_active: string | null;
        lead: string | null;
        admins: number;
      }>(
        `select p.id, p.name, p.kind, p.status,
                case when p.kind = 'church' then (select count(*)::int from porch_members m where m.porch_id = p.id)
                     else (select count(*)::int from porch_follows f where f.porch_id = p.id) end as members,
                case when p.kind = 'church' then
                       (select count(*)::int from porch_members m join activity_people a on a.user_id = m.user_id where m.porch_id = p.id and a.last_day >= $1::date - 6)
                     else (select count(*)::int from porch_admins m join activity_people a on a.user_id = m.user_id where m.porch_id = p.id and a.last_day >= $1::date - 6) end as active_week,
                ((select count(*) from posts x where x.porch_id = p.id) + (select count(*) from public_posts x where x.porch_id = p.id))::int as posts,
                greatest((select max(d.day) from activity_days d where d.porch_id = p.id and d.n > 0),
                         (select max(x.created_at at time zone 'utc')::date from posts x where x.porch_id = p.id),
                         (select max(x.created_at at time zone 'utc')::date from public_posts x where x.porch_id = p.id))::text as last_active,
                (select string_agg(coalesce(nullif(pr.display_name, ''), pr.username, 'Someone'), ', ' order by a.user_id)
                   from porch_admins a join profiles pr on pr.user_id = a.user_id where a.porch_id = p.id and a.level = 'lead') as lead,
                (select count(*)::int from porch_admins a where a.porch_id = p.id) as admins
           from porches p
          where p.status <> 'declined'
          order by members desc, p.name`,
        [today],
      );
      const emailsToday = (
        await sql.query<{ n: number | string }>(
          "select coalesce(sum(n), 0) as n from activity_days where what = 'emails' and day = $1::date",
          [today],
        )
      )[0];
      const dbBytes = (
        await sql.query<{ bytes: number | string }>(
          "select pg_database_size(current_database()) as bytes",
        )
      )[0];
      const { relayGbThisMonth } = await import("@/lib/porch/line-server.server");
      const relay = await relayGbThisMonth(sql);
      const r2 = await r2Usage();
      const GB = 1024 * 1024 * 1024;
      const limits: Limit[] = [
        {
          key: "emails",
          name: "Brevo emails today",
          used: num(emailsToday?.n),
          of: 300,
          unit: "emails",
          known: true,
          note: "Brevo's free plan sends 300 a day. Days start at midnight UTC.",
        },
        {
          key: "database",
          name: "Database size",
          used: num(dbBytes?.bytes) / (1024 * 1024),
          of: 512,
          unit: "MB",
          known: true,
          note: "Neon's free plan keeps up to 0.5 GB.",
        },
        {
          key: "r2",
          name: "Cloudflare R2 storage",
          used: r2.bytes / GB,
          of: 10,
          unit: "GB",
          known: r2.known,
          note: r2.known ? "R2's free plan keeps 10 GB." : r2.note,
        },
        {
          key: "relay",
          name: "Call relay this month",
          used: relay,
          of: 1000,
          unit: "GB",
          known: true,
          note: "Cloudflare relays calls free up to 1,000 GB a month. This is the most it could be (as if every call went through the relay); at 800 GB calls stop using the relay.",
        },
      ];
      return {
        ok: true,
        today,
        totals: {
          accounts: num(totals?.accounts),
          churches: num(totals?.churches),
          ministries: num(totals?.ministries),
          waiting: num(totals?.waiting),
        },
        signups: { days: n.series("signups", days), weeks },
        active: {
          today: num(people?.today),
          week: num(people?.week),
          month: num(people?.month),
          cameBack: num(back?.back),
          eligible: num(back?.eligible),
          days: n.series("active", days),
        },
        funnel: {
          all: await funnelFor(null),
          recent: await funnelFor(`${n.dayBefore(today, DAYS - 1)}T00:00:00Z`),
        },
        porches: porchRows.map((row) => ({
          id: row.id,
          name: row.name,
          kind: row.kind,
          status: row.status,
          members: num(row.members),
          activeWeek: num(row.active_week),
          posts: num(row.posts),
          lastActive: row.last_active ?? "",
          lead: row.lead ?? "",
          admins: num(row.admins),
        })),
        use: useTotals((what) => n.series(what, days).reduce((sum, p) => sum + p.n, 0)),
        limits,
      };
    });
  });

/** R2's stored bytes (all files). Not connected, or not reachable just now, says so instead. */
async function r2Usage(): Promise<{ known: boolean; bytes: number; note: string }> {
  const { r2Ready, r2List } = await import("@/lib/porch/r2.server");
  if (!r2Ready()) return { known: false, bytes: 0, note: "R2 isn't connected here." };
  try {
    const list = await r2List();
    return { known: true, bytes: list.reduce((sum, item) => sum + item.size, 0), note: "" };
  } catch (error) {
    console.error(
      "[dashboard] couldn't count R2:",
      error instanceof Error ? error.message : String(error),
    );
    return { known: false, bytes: 0, note: "Couldn't count R2 just now. Refresh to try again." };
  }
}

/* ---------------- A church's own numbers (its Lead admin) ---------------- */

export const churchNumbers = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ChurchNumbers> => {
    const sql = await getSql();
    const { accessOf } = await import("@/lib/porch/manage");
    const access = await accessOf(sql, context.userId);
    // Only a church's Lead admin, managing their own church (not acting as a ministry).
    if (
      !access.ok ||
      !access.porch ||
      access.porch.kind !== "church" ||
      access.level !== "lead" ||
      access.acting
    ) {
      return { ok: false, error: "Only your church's Lead admin sees these numbers." };
    }
    const porchId = access.porch.id;
    const activity = await import("@/lib/porch/activity.server");
    const today = activity.utcDay();
    // Read as this person: the database lock shows them their own church's rows and nothing else.
    const n = await numbersSince(sql, activity.dayBefore(today, DAYS - 1), porchId);
    const days = lastDays(today, DAYS, n.dayBefore);
    const people = (
      await sql.query<{
        members: number;
        today: number;
        week: number;
        month: number;
        back: number;
        eligible: number;
      }>(
        `select count(*)::int as members,
                count(*) filter (where a.last_day >= $2::date)::int as today,
                count(*) filter (where a.last_day >= $2::date - 6)::int as week,
                count(*) filter (where a.last_day >= $2::date - 29)::int as month,
                count(*) filter (where m.joined_at < ($2::date - 7)::timestamptz and a.last_day >= $2::date - 6)::int as back,
                count(*) filter (where m.joined_at < ($2::date - 7)::timestamptz)::int as eligible
           from porch_members m left join activity_people a on a.user_id = m.user_id
          where m.porch_id = $1`,
        [porchId, today],
      )
    )[0];
    return {
      ok: true,
      today,
      name: access.porch.name,
      members: num(people?.members),
      active: {
        today: num(people?.today),
        week: num(people?.week),
        month: num(people?.month),
        cameBack: num(people?.back),
        eligible: num(people?.eligible),
        days: n.series("active", days),
      },
      joined: n.series("joined", days),
      use: useTotals((what) => n.series(what, days).reduce((sum, p) => sum + p.n, 0)),
    };
  });
