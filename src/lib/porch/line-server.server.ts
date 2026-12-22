/**
 * Stage 8 (8 Dec 2026): Porchbook's own call line. It replaces the original creator's call server.
 *
 * Phones swap the few messages a call needs (ring, accept, the connection details, hang up) through
 * our own site (/api/line-relay) and our own database. Nothing about a call goes to anyone else,
 * except that phones on strict networks pass the (encrypted) call itself through Cloudflare's relay,
 * which can't listen in. Rules (agreed with JT):
 * - calls only between members of the same church, or between admins of the same ministry;
 * - "Do not disturb" refuses rings;
 * - a short call history (line_calls);
 * - phones stay off the line until they make or answer a call, so the free limits are kept.
 */
import { getSql, type Sql } from "@/lib/db";
import { setupDone } from "@/lib/setup-state";

/** A ring keeps waiting for the person to open Porchbook this long. */
export const RING_SECONDS = 60;
/** Relay allowance we let ourselves use each month (Cloudflare's free allowance is 1,000 GB). */
const RELAY_GB_CAP = 800;

type Message = Record<string, unknown>;

let ready: Promise<void> | null = null;
export function ensureLine(sql: Sql) {
  if (setupDone()) return Promise.resolve(); // 22 Dec 2026: already done at this update (setup-all.server.ts)
  ready ??= (async () => {
    await sql.query(
      `create table if not exists line_seats (
         session text primary key,
         user_id text not null,
         last_seen timestamptz not null default now(),
         replaced boolean not null default false,
         presence_sent text not null default ''
       )`,
    );
    await sql.query("create index if not exists line_seats_user_idx on line_seats (user_id)");
    await sql.query(
      `create table if not exists line_mail (
         id bigserial primary key,
         user_id text not null,
         body jsonb not null,
         created_at timestamptz not null default now()
       )`,
    );
    await sql.query("create index if not exists line_mail_user_idx on line_mail (user_id, id)");
    await sql.query(
      `create table if not exists line_calls (
         call_id text primary key,
         caller_id text not null,
         callee_id text not null,
         video boolean not null default false,
         status text not null default 'ringing',
         started_at timestamptz not null default now(),
         answered_at timestamptz,
         ended_at timestamptz
       )`,
    );
    await sql.query("create index if not exists line_calls_caller_idx on line_calls (caller_id, started_at desc)");
    await sql.query("create index if not exists line_calls_callee_idx on line_calls (callee_id, started_at desc)");
    // "Do not disturb" for calls (presence.ts adds it too).
    await sql.query("alter table presence add column if not exists quiet boolean not null default false").catch(() => undefined);
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

const yes = (value: unknown) => value === true || value === "t" || value === "true" || value === 1;

/** May these two call each other? Same church, or both admins of the same ministry. */
export async function mayCall(sql: Sql, a: string, b: string): Promise<boolean> {
  if (!a || !b || a === b) return false;
  const rows = await sql.query<{ ok: unknown }>(
    `select (same_porch($1, $2) or exists (
              select 1 from porch_admins x
                join porch_admins y on y.porch_id = x.porch_id
                join porches p on p.id = x.porch_id and p.kind = 'ministry'
               where x.user_id = $1 and y.user_id = $2)) as ok`,
    [a, b],
  );
  return yes(rows[0]?.ok);
}

/** The people this person may call who have Porchbook open now (from "On the porch now"). */
async function presenceFor(sql: Sql, userId: string) {
  const rows = await sql
    .query<{ id: string; name: string }>(
      `select p.user_id as id, coalesce(pr.display_name, 'Someone') as name
         from presence p join profiles pr on pr.user_id = p.user_id
        where p.status <> 'hidden' and p.last_beat > now() - interval '75 seconds' and p.user_id <> $1
          and in_porch(pr.user_id, my_porch($1))
        order by pr.display_name
        limit 60`,
      [userId],
    )
    .catch(() => []);
  return rows;
}

async function nameOf(sql: Sql, userId: string) {
  const rows = await sql.query<{ name: string }>("select coalesce(display_name, 'Someone') as name from profiles where user_id = $1", [userId]);
  return rows[0]?.name ?? "Someone";
}

/** Relay use this month, worst case (both phones relayed): voice 0.75 MB a minute, video 15 MB. */
async function relayGbThisMonth(sql: Sql): Promise<number> {
  const rows = await sql
    .query<{ gb: number | string | null }>(
      `select coalesce(sum(extract(epoch from (coalesce(ended_at, least(now(), answered_at + interval '3 hours')) - answered_at)) / 60
                 * case when video then 15 else 0.75 end), 0) / 1024 as gb
         from line_calls
        where answered_at is not null and answered_at >= date_trunc('month', now())`,
    )
    .catch(() => []);
  return Number(rows[0]?.gb ?? 0) || 0;
}

const STUN = { urls: ["stun:stun.cloudflare.com:3478"] };

/**
 * The connection helpers for one call: Cloudflare's free STUN, plus Cloudflare's relay (TURN) with a
 * short-lived password made here. The relay key stays on our server (Vercel settings
 * CLOUDFLARE_TURN_KEY_ID and CLOUDFLARE_TURN_KEY_API_TOKEN); phones only get a password that expires.
 */
export async function iceServersFor(sql: Sql): Promise<{ iceServers: unknown[]; relay: boolean }> {
  const keyId = (process.env.CLOUDFLARE_TURN_KEY_ID || "").trim();
  const token = (process.env.CLOUDFLARE_TURN_KEY_API_TOKEN || "").trim();
  if (!keyId || !token) return { iceServers: [STUN], relay: false };
  if ((await relayGbThisMonth(sql)) > RELAY_GB_CAP) return { iceServers: [STUN], relay: false };
  try {
    const response = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ ttl: 3 * 60 * 60 }),
    });
    if (!response.ok) return { iceServers: [STUN], relay: false };
    const data = (await response.json()) as { iceServers?: unknown };
    const list = (Array.isArray(data.iceServers) ? data.iceServers : data.iceServers ? [data.iceServers] : []) as { urls?: string | string[] }[];
    // Cloudflare's advice: browsers stall on port 53, so leave those addresses out.
    const clean = list
      .map((server) => ({ ...server, urls: (Array.isArray(server.urls) ? server.urls : [server.urls ?? ""]).filter((u) => u && !/:53(\?|$)/.test(u)) }))
      .filter((server) => server.urls.length);
    return clean.length ? { iceServers: clean, relay: true } : { iceServers: [STUN], relay: false };
  } catch {
    return { iceServers: [STUN], relay: false };
  }
}

async function mail(sql: Sql, userId: string, body: Message) {
  await sql.query("insert into line_mail (user_id, body) values ($1, $2::jsonb)", [userId, JSON.stringify(body)]);
}

/** Old seats and old mail go (a ring that waited too long is a missed call). */
async function tidy(sql: Sql) {
  await sql.query("delete from line_seats where last_seen < now() - interval '2 minutes'");
  await sql.query(`delete from line_mail where created_at < now() - interval '${RING_SECONDS + 15} seconds'`);
  await sql.query(
    `update line_calls set status = 'missed', ended_at = now()
      where status = 'ringing' and started_at < now() - interval '${RING_SECONDS + 15} seconds'`,
  );
}

async function takeMail(sql: Sql, userId: string): Promise<Message[]> {
  const rows = await sql.query<{ body: Message | string }>(
    "with taken as (delete from line_mail where user_id = $1 returning id, body) select body from taken order by id",
    [userId],
  );
  return rows
    .map((row) => (typeof row.body === "string" ? (JSON.parse(row.body) as Message) : row.body))
    .filter(Boolean);
}

async function presenceMessage(sql: Sql, userId: string, session: string): Promise<Message | null> {
  const online = await presenceFor(sql, userId);
  const stamp = online.map((p) => p.id).join(",");
  const seat = await sql.query<{ presence_sent: string }>("select presence_sent from line_seats where session = $1", [session]);
  if (seat[0] && seat[0].presence_sent === stamp) return null;
  await sql.query("update line_seats set presence_sent = $2 where session = $1", [session, stamp]);
  return { type: "presence", online };
}

/** A phone joins the line (to make or answer a call). Any older seat of the same person steps aside. */
export async function register(userId: string) {
  const sql = await getSql();
  await ensureLine(sql);
  await tidy(sql);
  await sql.query("update line_seats set replaced = true where user_id = $1", [userId]);
  const session = crypto.randomUUID();
  await sql.query("insert into line_seats (session, user_id) values ($1, $2)", [session, userId]);
  const { iceServers } = await iceServersFor(sql);
  const name = await nameOf(sql, userId);
  const messages: Message[] = [{ type: "registered", userId, name, iceServers }];
  const presence = await presenceMessage(sql, userId, session);
  if (presence) messages.push(presence);
  messages.push(...(await takeMail(sql, userId)));
  return { session, messages };
}

async function seatOf(sql: Sql, userId: string, session: string) {
  const rows = await sql.query<{ replaced: unknown }>("select replaced from line_seats where session = $1 and user_id = $2", [session, userId]);
  return rows[0] ?? null;
}

/** Waiting messages for this phone. */
export async function poll(userId: string, session: string) {
  const sql = await getSql();
  await ensureLine(sql);
  const seat = await seatOf(sql, userId, session);
  if (!seat) return { gone: true, messages: [] };
  if (yes(seat.replaced)) {
    await sql.query("delete from line_seats where session = $1", [session]);
    return { gone: true, messages: [{ type: "replaced" }] };
  }
  await sql.query("update line_seats set last_seen = now() where session = $1", [session]);
  const messages: Message[] = [];
  const presence = await presenceMessage(sql, userId, session);
  if (presence) messages.push(presence);
  messages.push(...(await takeMail(sql, userId)));
  return { messages };
}

export async function leave(userId: string, session: string) {
  const sql = await getSql();
  await ensureLine(sql);
  await sql.query("delete from line_seats where session = $1 and user_id = $2", [session, userId]);
  return { messages: [] };
}

const PASS_ON = new Set(["ring", "ringing", "accept", "decline", "busy", "offer", "answer", "ice", "camera", "hangup"]);

/** Is this call between these two, still going? */
async function callBetween(sql: Sql, callId: string, a: string, b: string) {
  const rows = await sql.query<{ status: string; caller_id: string }>(
    `select status, caller_id from line_calls
      where call_id = $1 and ((caller_id = $2 and callee_id = $3) or (caller_id = $3 and callee_id = $2))`,
    [callId, a, b],
  );
  return rows[0] ?? null;
}

/** Messages a phone sends to the person it's calling. */
export async function send(userId: string, session: string, list: unknown) {
  const sql = await getSql();
  await ensureLine(sql);
  const seat = await seatOf(sql, userId, session);
  if (!seat || yes(seat.replaced)) return poll(userId, session);
  const messages = (Array.isArray(list) ? list : [list]).slice(0, 40) as Message[];
  const fromName = await nameOf(sql, userId);
  for (const msg of messages) {
    if (!msg || typeof msg !== "object") continue;
    const type = String(msg.type ?? "");
    const to = String(msg.to ?? "").slice(0, 120);
    const callId = String(msg.callId ?? "").slice(0, 80);
    if (!PASS_ON.has(type) || !to || !callId) continue;
    const out: Message = { ...msg, from: userId, fromName };
    delete out.to;
    if (type === "ring") {
      if (!(await mayCall(sql, userId, to))) {
        const { noteAttempt } = await import("@/lib/porch/guard.server");
        noteAttempt(userId, "call", "Tried to call someone outside their church.");
        await mail(sql, userId, { type: "not-allowed", from: to, callId });
        continue;
      }
      const video = msg.video === true;
      const already = await sql.query("select 1 from line_calls where call_id = $1", [callId]);
      if (!already.length) {
        const dnd = await sql.query<{ status: string; quiet: unknown }>("select status, quiet from presence where user_id = $1", [to]).catch(() => []);
        if (dnd[0]?.status === "dnd" || yes(dnd[0]?.quiet)) {
          await sql.query(
            "insert into line_calls (call_id, caller_id, callee_id, video, status, ended_at) values ($1, $2, $3, $4, 'dnd', now())",
            [callId, userId, to, video],
          );
          await mail(sql, userId, { type: "dnd", from: to, callId });
          continue;
        }
        await sql.query("insert into line_calls (call_id, caller_id, callee_id, video) values ($1, $2, $3, $4)", [callId, userId, to, video]);
        // R7 (18 Dec 2026): always send the phone alert, so the ring arrives in a second or two. With
        // Porchbook open, the service worker passes it to the open app (which rings on screen) instead of
        // showing an alert; closed or locked, it shows the alert with Answer and Decline as before.
        const { notifyLineCall } = await import("@/lib/porch/push.server");
        await notifyLineCall(sql, to, userId, video).catch(() => 0);
      }
      await sql.query("delete from line_mail where user_id = $1 and body->>'type' = 'ring' and body->>'from' = $2", [to, userId]);
      await mail(sql, to, out);
      continue;
    }
    const call = await callBetween(sql, callId, userId, to);
    if (!call) continue;
    if (type === "accept" && call.status === "ringing") {
      await sql.query("update line_calls set status = 'answered', answered_at = now() where call_id = $1", [callId]);
    } else if ((type === "decline" || type === "busy") && call.status === "ringing") {
      await sql.query("update line_calls set status = $2, ended_at = now() where call_id = $1", [callId, type === "decline" ? "declined" : "busy"]);
      await sql.query("delete from line_mail where user_id = $1 and body->>'callId' = $2", [userId, callId]);
    } else if (type === "hangup") {
      await sql.query(
        `update line_calls set status = case when status = 'ringing' then 'missed' when status = 'answered' then 'ended' else status end,
                ended_at = coalesce(ended_at, now()) where call_id = $1`,
        [callId],
      );
      // A ring that was never picked up: take it back.
      await sql.query("delete from line_mail where user_id = $1 and body->>'callId' = $2 and body->>'type' = 'ring'", [to, callId]);
    }
    await mail(sql, to, out);
  }
  return poll(userId, session);
}

/** Tapped "Decline" on a call alert: tell the caller straight away. */
export async function declineByAlert(userId: string, callerId: string) {
  const sql = await getSql();
  await ensureLine(sql);
  const rows = await sql.query<{ call_id: string }>(
    `update line_calls set status = 'declined', ended_at = now()
      where call_id = (select call_id from line_calls where caller_id = $1 and callee_id = $2 and status = 'ringing' order by started_at desc limit 1)
      returning call_id`,
    [callerId, userId],
  );
  if (rows[0]) {
    await mail(sql, callerId, { type: "decline", from: userId, callId: rows[0].call_id });
    await sql.query("delete from line_mail where user_id = $1 and body->>'callId' = $2", [userId, rows[0].call_id]);
  }
}

/** Is someone ringing this person? (The app checks this with its unread-messages check.) */
export async function ringingFor(sql: Sql, userId: string): Promise<boolean> {
  try {
    await ensureLine(sql);
    const rows = await sql.query(
      `select 1 from line_mail where user_id = $1 and body->>'type' = 'ring' and created_at > now() - interval '${RING_SECONDS} seconds' limit 1`,
      [userId],
    );
    return rows.length > 0;
  } catch {
    return false;
  }
}

export type CallRow = { id: string; withId: string; withName: string; outgoing: boolean; video: boolean; status: string; at: string; minutes: number };

/** The person's last calls (theirs only). */
export async function callHistory(userId: string, limit = 15): Promise<CallRow[]> {
  const sql = await getSql();
  await ensureLine(sql);
  const rows = await sql.query<{
    call_id: string; caller_id: string; callee_id: string; video: unknown; status: string; at: string; secs: number | string | null; other: string | null;
  }>(
    `select c.call_id, c.caller_id, c.callee_id, c.video, c.status,
            to_char(c.started_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at,
            extract(epoch from (c.ended_at - c.answered_at)) as secs,
            p.display_name as other
       from line_calls c
       left join profiles p on p.user_id = case when c.caller_id = $1 then c.callee_id else c.caller_id end
      where c.caller_id = $1 or c.callee_id = $1
      order by c.started_at desc
      limit $2`,
    [userId, limit],
  );
  return rows.map((row) => {
    const outgoing = row.caller_id === userId;
    return {
      id: row.call_id,
      withId: outgoing ? row.callee_id : row.caller_id,
      withName: row.other ?? "Someone",
      outgoing,
      video: yes(row.video),
      status: row.status,
      at: row.at,
      minutes: Math.max(0, Math.round(Number(row.secs ?? 0) / 60)),
    };
  });
}
