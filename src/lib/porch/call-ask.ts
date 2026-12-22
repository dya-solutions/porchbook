// The old call rings (call_rings / call_log, before Stage 8). Nothing rings this way any more; the
// tables are kept, and /api/ring still tidies them when a call alert is dismissed. R7 removed the
// on-screen check that asked about them every 2.5 seconds (it kept the database awake).
import type { Sql } from "@/lib/db";
import { setupDone } from "@/lib/setup-state";

export async function ensureCallRing(sql: Sql) {
  if (setupDone()) return; // 22 Dec 2026: already done at this update (setup-all.server.ts)
  await sql`
    create table if not exists call_rings (
      callee_id text primary key,
      caller_id text not null,
      caller_name text not null,
      created_at timestamptz not null default now()
    )
  `;
  await sql`alter table call_rings add column if not exists kind text not null default 'voice'`;
  await sql`
    create table if not exists call_log (
      id serial primary key,
      caller_id text not null,
      callee_id text not null,
      kind text not null,
      status text not null,
      started_at timestamptz not null default now(),
      ended_at timestamptz
    )
  `;
}









export async function lookupRing(sql: Sql, userId: string) {
  await ensureCallRing(sql);
  await sql`
    update call_log set status = 'missed', ended_at = now()
    where status = 'calling' and started_at < now() - interval '90 seconds'
  `;
  await sql`delete from call_rings where created_at < now() - interval '90 seconds'`;
  const rows = await sql<{ caller_id: string; caller_name: string; kind: string | null; created_at: Date | string; image_url: string | null }>`
    select r.caller_id, r.caller_name, r.kind, r.created_at, p.image_url
    from call_rings r
    left join profiles p on p.user_id = r.caller_id
    where r.callee_id = ${userId}
  `;
  const ring = rows[0];
  if (!ring) return null;
  const at = ring.created_at instanceof Date ? ring.created_at.toISOString() : String(ring.created_at);
  return { userId: ring.caller_id, name: ring.caller_name, imageUrl: ring.image_url, at, video: ring.kind === "video" };
}
