import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { touchProfile } from "@/lib/porch/api";
import type { Seed } from "@/lib/porch/model";

function clip(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function asRecord(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object") return {};
  return input as Record<string, unknown>;
}

function parseSeed(input: unknown): Seed {
  const raw = asRecord(input);
  return {
    displayName: typeof raw.displayName === "string" ? clip(raw.displayName, 80) : "",
    email: typeof raw.email === "string" ? clip(raw.email, 200) : null,
    imageUrl: typeof raw.imageUrl === "string" ? clip(raw.imageUrl, 500) : null,
  };
}


export async function ensureCallRing(sql: Sql) {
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

export const incomingCall = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parseSeed(input))
  .handler(async ({ context, data: seed }) => {
    const sql = await getSql();
    await touchProfile(sql, context.userId, seed);
    const call = await lookupRing(sql, context.userId);
    return { call };
  });

export const dismissCall = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input);
    return { ...parseSeed(raw), answered: raw.answered === true };
  })
  .handler(async ({ context, data: seed }) => {
    const sql = await getSql();
    await touchProfile(sql, context.userId, seed);
    await ensureCallRing(sql);
    await sql`delete from call_rings where callee_id = ${context.userId}`;
    if (!seed.answered) {
      await sql`
        update call_log set status = 'declined', ended_at = now()
        where id = (
          select id from call_log
          where callee_id = ${context.userId} and status = 'calling'
          order by started_at desc
          limit 1
        )
      `;
    } else {
      await sql`
        update call_log set status = 'answered'
        where id = (
          select id from call_log
          where callee_id = ${context.userId} and status = 'calling'
          order by started_at desc
          limit 1
        )
      `;
    }
    return { ok: true as const };
  });


