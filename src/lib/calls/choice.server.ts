// R7 (18 Dec 2026): which calls every phone uses, "current" (the calls in use since Stage 8) or "new"
// (R7's rebuilt calls). Set by a platform owner on the Platform page; "current" until they choose.
// Phones learn it with their message check (no extra requests), so switching back reaches every
// open Porchbook within about a minute. Kept in a small table made at runtime.
import type { Sql } from "@/lib/db";
import { setupDone } from "@/lib/setup-state";

export type CallsEngine = "current" | "new";

let ready: Promise<void> | null = null;
export function ensure(sql: Sql) {
  if (setupDone()) return Promise.resolve(); // 22 Dec 2026: already done at this update (setup-all.server.ts)
  ready ??= sql
    .query(
      `create table if not exists platform_flags (
         name text primary key,
         value text not null,
         set_by text,
         set_at timestamptz not null default now()
       )`,
    )
    .then(() => undefined)
    .catch((error) => {
      ready = null;
      throw error;
    });
  return ready;
}

// Read at most once a minute per server (the message check asks every 10 seconds).
let known: { engine: CallsEngine; at: number } | null = null;

export async function callsEngine(sql: Sql): Promise<CallsEngine> {
  if (known && Date.now() - known.at < 60_000) return known.engine;
  await ensure(sql);
  const rows = await sql.query<{ value: string }>("select value from platform_flags where name = 'calls-engine'");
  const engine: CallsEngine = rows[0]?.value === "new" ? "new" : "current";
  known = { engine, at: Date.now() };
  return engine;
}

export async function setCallsEngine(sql: Sql, engine: CallsEngine, by: string) {
  await ensure(sql);
  await sql.query(
    `insert into platform_flags (name, value, set_by) values ('calls-engine', $1, $2)
     on conflict (name) do update set value = excluded.value, set_by = excluded.set_by, set_at = now()`,
    [engine, by],
  );
  known = { engine, at: Date.now() };
}
