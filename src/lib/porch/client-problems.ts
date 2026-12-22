// R1 (16 Dec 2026, REBUILD-PLAN.md rule 3): the problem log. Failures on people's phones (a screen that
// crashed, data that wouldn't load) are written here so they can be found and fixed, instead of being
// swallowed. Only the place, the error words and the page are kept: no posts, messages or details.
// The platform owner reads them (clientProblems).

import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { setupDone } from "@/lib/setup-state";

type Sql = Awaited<ReturnType<typeof getSql>>;

let ready: Promise<void> | null = null;
export function ensure(sql: Sql) {
  if (setupDone()) return Promise.resolve(); // 22 Dec 2026: already done at this update (setup-all.server.ts)
  ready ??= (async () => {
    await sql.query(`create table if not exists client_problems (
      id bigserial primary key,
      user_id text not null,
      place text not null,
      message text not null,
      path text not null default '',
      at timestamptz not null default now()
    )`);
    await sql.query("create index if not exists client_problems_at on client_problems (at desc)");
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

export const logClientProblems = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const list = Array.isArray((input as { problems?: unknown })?.problems) ? ((input as { problems: unknown[] }).problems) : [];
    return {
      problems: list.slice(0, 5).map((item) => {
        const row = (item ?? {}) as Record<string, unknown>;
        return { where: text(row.where, 120), message: text(row.message, 500), path: text(row.path, 200) };
      }),
    };
  })
  .handler(async ({ context, data }) => {
    if (!data.problems.length) return { ok: true as const };
    const sql = await getSql();
    await ensure(sql);
    // At most 200 a day from one person, so a phone stuck in a loop can't fill the log.
    const today = await sql.query<{ n: number }>("select count(*)::int as n from client_problems where user_id = $1 and at > now() - interval '1 day'", [context.userId]);
    if ((today[0]?.n ?? 0) >= 200) return { ok: true as const };
    for (const p of data.problems) {
      await sql.query("insert into client_problems (user_id, place, message, path) values ($1, $2, $3, $4)", [context.userId, p.where, p.message, p.path]);
    }
    // Keep 30 days.
    await sql.query("delete from client_problems where at < now() - interval '30 days'");
    return { ok: true as const };
  });

/** The platform owner's view of the latest problems (anyone else gets nothing). */
export const clientProblems = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await ensure(sql);
    const owner = await sql.query<{ owner: unknown }>("select is_platform_owner($1) as owner", [context.userId]);
    if (owner[0]?.owner !== true && owner[0]?.owner !== "t") return { ok: false as const, error: "Only the platform owner sees the problem log." };
    const rows = await sql.query<{ place: string; message: string; path: string; at: string; people: number; times: number }>(
      `select place, message, max(path) as path, max(at)::text as at, count(distinct user_id)::int as people, count(*)::int as times
         from client_problems where at > now() - interval '7 days'
        group by place, message order by max(at) desc limit 100`,
    );
    return { ok: true as const, problems: rows };
  });
