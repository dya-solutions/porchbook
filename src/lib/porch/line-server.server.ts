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
    // 31 Dec 2026: Porchbook open in more than one place rings in all of them. Each screen keeps its own
    // seat; a message is for every screen of the person (session empty) or one screen (session set);
    // "seen" is how far each screen has read. Once a screen answers, the call talks to that screen only.
    await sql.query("alter table line_mail add column if not exists session text");
    await sql.query("alter table line_seats add column if not exists seen bigint not null default 0");
    await sql.query("alter table line_calls add column if not exists caller_session text");
    await sql.query("alter table line_calls add column if not exists callee_session text");
    // "Do not disturb" for calls (presence.ts adds it too).
    await sql.query("alter table presence add column if not exists quiet boolean not null default false").catch(() => undefined);
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

const yes = (value: unknown) => value === true || value === "t" || value === "true" || value === 1;

/**
 * May these two call each other? Same church, or both admins of the same ministry, or (31 Dec 2026)
 * connections who have both sent a message (video only if neither switched video off).
 */
export async function mayCall(sql: Sql, a: string, b: string, video = false): Promise<boolean> {
  if (!a || !b || a === b) return false;
  const rows = await sql.query<{ ok: unknown }>(
    `select (same_porch($1, $2) or exists (
              select 1 from porch_admins x
                join porch_admins y on y.porch_id = x.porch_id
                join porches p on p.id = x.porch_id and p.kind = 'ministry'
               where x.user_id = $1 and y.user_id = $2)) as ok`,
    [a, b],
  );
  if (yes(rows[0]?.ok)) return true;
  const { ensureConnections } = await import("@/lib/porch/connections.server");
  await ensureConnections(sql);
  const linked = await sql.query<{ ok: unknown }>("select connect_may_call($1, $2, $3) as ok", [a, b, video]);
  return yes(linked[0]?.ok);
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

async function nameOf(sql: Sql, userId: string, viewer = "") {
  // 31 Dec 2026 (Connections): the name the person called sees: "@username" outside their church.
  if (viewer) {
    const { ensureConnections } = await import("@/lib/porch/connections.server");
    await ensureConnections(sql);
    const rows = await sql.query<{ name: string | null }>("select connect_name($1, $2) as name", [viewer, userId]);
    if (rows[0]?.name) return rows[0].name;
  }
  const rows = await sql.query<{ name: string }>("select coalesce(display_name, 'Someone') as name from profiles where user_id = $1", [userId]);
  return rows[0]?.name ?? "Someone";
}

/** Relay use this month, worst case (both phones relayed): voice 0.75 MB a minute, video 15 MB. */
export async function relayGbThisMonth(sql: Sql): Promise<number> {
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

/** A message for one screen of this person (session), or for every screen they have Porchbook open on. */
async function mail(sql: Sql, userId: string, body: Message, session: string | null = null) {
  await sql.query("insert into line_mail (user_id, body, session) values ($1, $2::jsonb, $3)", [userId, JSON.stringify(body), session || null]);
}

/** The call is settled on one screen (answered, declined, or the caller stopped): every other screen stops ringing. */
async function stopRingingElsewhere(sql: Sql, calleeId: string, callerId: string, callId: string, word: "answered" | "declined" | "missed") {
  await sql.query("delete from line_mail where user_id = $1 and body->>'callId' = $2 and body->>'type' = 'ring'", [calleeId, callId]);
  await mail(sql, calleeId, { type: "taken", from: callerId, callId });
  // A phone alert still showing on a locked phone or another computer is replaced by a quiet one.
  const { notifyCallOver } = await import("@/lib/porch/push.server");
  await notifyCallOver(sql, calleeId, callerId, word).catch((error) => console.error("[calls] couldn't replace the call alert:", error instanceof Error ? error.message : String(error)));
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

/** What's waiting for this screen. A ring is only passed on while the call is still ringing. */
async function takeMail(sql: Sql, userId: string, session: string): Promise<Message[]> {
  const seat = await sql.query<{ seen: string | number }>("select seen from line_seats where session = $1", [session]);
  const seen = Number(seat[0]?.seen ?? 0);
  const rows = await sql.query<{ id: string | number; body: Message | string }>(
    `select m.id, m.body from line_mail m
      where m.user_id = $1 and m.id > $3 and (m.session is null or m.session = $2)
        and (m.body->>'type' <> 'ring'
             or exists (select 1 from line_calls c where c.call_id = m.body->>'callId' and c.status = 'ringing'))
      order by m.id`,
    [userId, session, seen],
  );
  if (rows.length) {
    const top = Math.max(...rows.map((row) => Number(row.id)));
    await sql.query("update line_seats set seen = greatest(seen, $2) where session = $1", [session, top]);
    await sql.query("delete from line_mail where session = $1 and id <= $2", [session, top]);
  }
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

/**
 * A screen joins the line (to make or answer a call). 31 Dec 2026: other screens of the same person
 * stay on it, so a call rings on every one of them.
 */
export async function register(userId: string) {
  const sql = await getSql();
  await ensureLine(sql);
  await tidy(sql);
  const session = crypto.randomUUID();
  await sql.query("insert into line_seats (session, user_id) values ($1, $2)", [session, userId]);
  const { iceServers } = await iceServersFor(sql);
  const name = await nameOf(sql, userId);
  const messages: Message[] = [{ type: "registered", userId, name, iceServers }];
  const presence = await presenceMessage(sql, userId, session);
  if (presence) messages.push(presence);
  messages.push(...(await takeMail(sql, userId, session)));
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
  messages.push(...(await takeMail(sql, userId, session)));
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
  const rows = await sql.query<{ status: string; caller_id: string; caller_session: string | null; callee_session: string | null }>(
    `select status, caller_id, caller_session, callee_session from line_calls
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
  const namesFor = new Map<string, string>(); // the name each person called sees (connections: "@username")
  for (const msg of messages) {
    if (!msg || typeof msg !== "object") continue;
    const type = String(msg.type ?? "");
    const to = String(msg.to ?? "").slice(0, 120);
    const callId = String(msg.callId ?? "").slice(0, 80);
    if (!PASS_ON.has(type) || !to || !callId) continue;
    if (!namesFor.has(to)) namesFor.set(to, await nameOf(sql, userId, to).catch(() => fromName));
    const out: Message = { ...msg, from: userId, fromName: namesFor.get(to) ?? fromName };
    delete out.to;
    if (type === "ring") {
      if (!(await mayCall(sql, userId, to, msg.video === true))) {
        const { noteAttempt } = await import("@/lib/porch/guard.server");
        noteAttempt(userId, "call", "Tried to call someone outside their church.");
        await mail(sql, userId, { type: "not-allowed", from: to, callId }, session);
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
          await mail(sql, userId, { type: "dnd", from: to, callId }, session);
          continue;
        }
        await sql.query("insert into line_calls (call_id, caller_id, callee_id, video, caller_session) values ($1, $2, $3, $4, $5)", [callId, userId, to, video, session]);
        // R7 (18 Dec 2026): always send the phone alert, so the ring arrives in a second or two. With
        // Porchbook open, the service worker passes it to the open app (which rings on screen) instead of
        // showing an alert; closed or locked, it shows the alert with Answer and Decline as before.
        const { notifyLineCall } = await import("@/lib/porch/push.server");
        await notifyLineCall(sql, to, userId, video).catch(() => 0);
      }
      await sql.query("delete from line_mail where user_id = $1 and body->>'type' = 'ring' and body->>'from' = $2", [to, userId]);
      // Every screen the person has Porchbook open on rings.
      await mail(sql, to, out);
      continue;
    }
    const call = await callBetween(sql, callId, userId, to);
    if (!call) continue;
    const fromCaller = call.caller_id === userId;
    // Messages go to the other side's screen that has the call (before it's answered, the person
    // called gets them on every screen).
    const toSession = fromCaller ? call.callee_session : call.caller_session;
    if (!fromCaller) {
      if (type === "accept") {
        // The first screen to answer takes the call; any other screen that answered too just stops.
        const won = await sql.query(
          "update line_calls set status = 'answered', answered_at = now(), callee_session = $2 where call_id = $1 and status = 'ringing' returning 1",
          [callId, session],
        );
        if (!won.length) {
          await mail(sql, userId, { type: "taken", lost: true, from: to, callId }, session);
          continue;
        }
        await mail(sql, to, out, call.caller_session);
        await stopRingingElsewhere(sql, userId, to, callId, "answered");
        continue;
      }
      if (type === "decline" || type === "busy" || type === "ringing") {
        // Only while it rings: a screen declining after another screen answered changes nothing.
        if (call.status !== "ringing") continue;
        if (type !== "ringing") {
          await sql.query("update line_calls set status = $2, ended_at = now() where call_id = $1", [callId, type === "decline" ? "declined" : "busy"]);
          await mail(sql, to, out, call.caller_session);
          await stopRingingElsewhere(sql, userId, to, callId, "declined");
          continue;
        }
      } else if (call.callee_session && call.callee_session !== session) {
        // Not the screen that answered.
        continue;
      }
    }
    if (type === "hangup") {
      const after = await sql.query<{ status: string }>(
        `update line_calls set status = case when status = 'ringing' then 'missed' when status = 'answered' then 'ended' else status end,
                ended_at = coalesce(ended_at, now()) where call_id = $1 returning status`,
        [callId],
      );
      // The caller stopped before anyone answered: every screen of the person called stops ringing.
      if (fromCaller && call.status === "ringing" && after[0]?.status === "missed") {
        await sql.query("delete from line_mail where user_id = $1 and body->>'callId' = $2 and body->>'type' = 'ring'", [to, callId]);
        await mail(sql, to, out);
        const { notifyCallOver } = await import("@/lib/porch/push.server");
        await notifyCallOver(sql, to, userId, "missed").catch((error) => console.error("[calls] couldn't replace the call alert:", error instanceof Error ? error.message : String(error)));
        continue;
      }
      // The person called stopped on one screen before answering (no microphone, say): the others stop too.
      if (!fromCaller && call.status === "ringing") await stopRingingElsewhere(sql, userId, to, callId, "missed");
    }
    await mail(sql, to, out, toSession);
  }
  return poll(userId, session);
}

/** Tapped "Decline" on a call alert: tell the caller straight away. */
export async function declineByAlert(userId: string, callerId: string) {
  const sql = await getSql();
  await ensureLine(sql);
  const rows = await sql.query<{ call_id: string; caller_session: string | null }>(
    `update line_calls set status = 'declined', ended_at = now()
      where call_id = (select call_id from line_calls where caller_id = $1 and callee_id = $2 and status = 'ringing' order by started_at desc limit 1)
      returning call_id, caller_session`,
    [callerId, userId],
  );
  if (rows[0]) {
    await mail(sql, callerId, { type: "decline", from: userId, callId: rows[0].call_id }, rows[0].caller_session);
    await stopRingingElsewhere(sql, userId, callerId, rows[0].call_id, "declined");
  }
}

/** Is someone ringing this person? (The app checks this with its unread-messages check.) */
export async function ringingFor(sql: Sql, userId: string): Promise<boolean> {
  try {
    await ensureLine(sql);
    const rows = await sql.query(
      `select 1 from line_mail m join line_calls c on c.call_id = m.body->>'callId' and c.status = 'ringing'
        where m.user_id = $1 and m.body->>'type' = 'ring' and m.created_at > now() - interval '${RING_SECONDS} seconds' limit 1`,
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
  await (await import("@/lib/porch/connections.server")).ensureConnections(sql);
  const rows = await sql.query<{
    call_id: string; caller_id: string; callee_id: string; video: unknown; status: string; at: string; secs: number | string | null; other: string | null;
  }>(
    `select c.call_id, c.caller_id, c.callee_id, c.video, c.status,
            to_char(c.started_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at,
            extract(epoch from (c.ended_at - c.answered_at)) as secs,
            connect_name($1, p.user_id) as other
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
