// 31 Dec 2026 (JT): Connections, contacting Porchbook members outside your own church.
// The rules live here, on the server, so no screen can get around them:
// - Only approved members of a church (a church, not declined), 18 or over, with a username, and not
//   blocked from Connections by Porchbook's owners, can search, send, receive or be found.
// - Someone who leaves their church is paused: their connections stay, but nothing gets through until
//   they join a church again (checked every time, so rejoining brings them straight back).
// - Who may send me requests: everyone in a church, people in churches I follow (the default), or nobody.
// - Names: username and church only, unless the person shares their full name with connections.
// - Church life stays separate: nothing here reads a church's posts, offices, members or Market.
// These tables have no church (porch_id) on purpose: a connection is between two churches. Every
// question about them names both people and is checked here.
import type { Sql } from "@/lib/db";
import { setupDone } from "@/lib/setup-state";

import { WHY_WORDS, type Allow, type Why } from "@/lib/porch/connect-words";
export { NOTE_MAX, MESSAGE_MAX, REQUESTS_PER_DAY, PENDING_MAX, REPORT_REASONS, WHY_WORDS } from "@/lib/porch/connect-words";
export type { Allow, Why, ReportReason } from "@/lib/porch/connect-words";

let ready: Promise<void> | null = null;

/** The tables and the database's own checks (run at each update by setup-all.server.ts). */
export function ensureConnections(sql: Sql): Promise<void> {
  if (setupDone()) return Promise.resolve();
  ready ??= (async () => {
    const steps = [
      `create table if not exists connect_settings (
         user_id text primary key references profiles (user_id) on delete cascade,
         allow text not null default 'followed',
         share_name boolean not null default false,
         video boolean not null default true,
         born_on date,
         hidden boolean not null default false,
         banned boolean not null default false,
         warned_at timestamptz,
         warn_note text not null default '',
         updated_at timestamptz not null default now()
       )`,
      `create table if not exists connect_requests (
         id serial primary key,
         from_id text not null references profiles (user_id) on delete cascade,
         to_id text not null references profiles (user_id) on delete cascade,
         note text not null default '',
         status text not null default 'pending',
         created_at timestamptz not null default now(),
         answered_at timestamptz
       )`,
      `create index if not exists connect_requests_to on connect_requests (to_id, status)`,
      `create index if not exists connect_requests_from on connect_requests (from_id, created_at)`,
      `create table if not exists connections (
         low_id text not null references profiles (user_id) on delete cascade,
         high_id text not null references profiles (user_id) on delete cascade,
         created_at timestamptz not null default now(),
         primary key (low_id, high_id),
         check (low_id < high_id)
       )`,
      `create index if not exists connections_high on connections (high_id)`,
      `create table if not exists connect_blocks (
         blocker_id text not null references profiles (user_id) on delete cascade,
         blocked_id text not null references profiles (user_id) on delete cascade,
         created_at timestamptz not null default now(),
         primary key (blocker_id, blocked_id)
       )`,
      `create index if not exists connect_blocks_blocked on connect_blocks (blocked_id)`,
      `create table if not exists connect_messages (
         id serial primary key,
         low_id text not null references profiles (user_id) on delete cascade,
         high_id text not null references profiles (user_id) on delete cascade,
         author_id text not null references profiles (user_id) on delete cascade,
         body text not null,
         created_at timestamptz not null default now()
       )`,
      `create index if not exists connect_messages_pair on connect_messages (low_id, high_id, id)`,
      `create table if not exists connect_reads (
         user_id text not null references profiles (user_id) on delete cascade,
         other_id text not null references profiles (user_id) on delete cascade,
         read_at timestamptz not null default now(),
         primary key (user_id, other_id)
       )`,
      `create table if not exists connect_reports (
         id serial primary key,
         reporter_id text references profiles (user_id) on delete set null,
         reported_id text not null references profiles (user_id) on delete cascade,
         reason text not null,
         note text not null default '',
         status text not null default 'new',
         created_at timestamptz not null default now(),
         handled_at timestamptz
       )`,
      `create index if not exists connect_reports_status on connect_reports (status, created_at)`,
      // 18 or over, by the date of birth they gave Connections (no date: not yet).
      `create or replace function connect_adult(uid text) returns boolean language sql stable as $$
         select coalesce((select born_on <= (current_date - interval '18 years')::date from connect_settings where user_id = uid), false)
       $$`,
      // May use Connections now: in a church (not declined), not deleted, a username, an adult, not blocked.
      `create or replace function connect_able(uid text) returns boolean language sql stable as $$
         select exists (
           select 1 from profiles p join porches c on c.id = church_of(p.user_id)
            where p.user_id = uid and p.deleted_at is null and c.kind = 'church' and c.status <> 'declined'
              and coalesce(p.username, '') <> ''
         ) and connect_adult(uid) and not coalesce((select banned from connect_settings where user_id = uid), false)
       $$`,
      `create or replace function connected(a text, b text) returns boolean language sql stable as $$
         select exists (select 1 from connections where low_id = least(a, b) and high_id = greatest(a, b))
       $$`,
      `create or replace function connect_blocked(a text, b text) returns boolean language sql stable as $$
         select exists (select 1 from connect_blocks where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a))
       $$`,
      // The name `viewer` sees for `uid`: the full name inside their own church; to a connection the
      // full name only if shared; otherwise "@username".
      `create or replace function connect_name(viewer text, uid text) returns text language sql stable as $$
         select case
           when p.deleted_at is not null then 'A former member'
           when church_of(viewer) is not null and church_of(viewer) = church_of(uid) then coalesce(nullif(p.display_name, ''), 'Someone')
           when connected(viewer, uid) and coalesce(s.share_name, false) and coalesce(p.display_name, '') <> '' then p.display_name
           when coalesce(p.username, '') <> '' then '@' || p.username
           else 'A Porchbook member'
         end
         from profiles p left join connect_settings s on s.user_id = p.user_id where p.user_id = uid
       $$`,
      // Calls between connections: both may use Connections, not blocked, and both have written at least once.
      `create or replace function connect_may_call(a text, b text, video boolean) returns boolean language sql stable as $$
         select connected(a, b) and not connect_blocked(a, b) and connect_able(a) and connect_able(b)
           and exists (select 1 from connect_messages where low_id = least(a, b) and high_id = greatest(a, b) and author_id = a)
           and exists (select 1 from connect_messages where low_id = least(a, b) and high_id = greatest(a, b) and author_id = b)
           and (not video or (coalesce((select s.video from connect_settings s where s.user_id = a), true)
                              and coalesce((select s.video from connect_settings s where s.user_id = b), true)))
       $$`,
      `do $$ declare f text; begin
         foreach f in array array['connect_adult(text)', 'connect_able(text)', 'connected(text,text)', 'connect_blocked(text,text)',
           'connect_name(text,text)', 'connect_may_call(text,text,boolean)'] loop
           execute format('alter function %s security definer set search_path = public', f);
         end loop;
       end $$`,
    ];
    for (const step of steps) await sql.query(step);
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

const yes = (value: unknown) => value === true || value === "t" || value === "true" || value === 1;

export type Standing = {
  why: Why;
  username: string;
  churchId: number;
  church: string;
  allow: Allow;
  shareName: boolean;
  video: boolean;
  bornSet: boolean;
  hidden: boolean;
  warned: string;
};

/** Where someone stands with Connections. */
export async function standing(sql: Sql, userId: string): Promise<Standing> {
  const rows = await sql.query<{
    username: string | null;
    deleted: unknown;
    church_id: number | null;
    church: string | null;
    church_ok: unknown;
    allow: string | null;
    share_name: unknown;
    video: unknown;
    born_on: string | null;
    adult: unknown;
    hidden: unknown;
    banned: unknown;
    warned_at: string | null;
    warn_note: string | null;
  }>(
    `select p.username, p.deleted_at is not null as deleted, c.id as church_id, c.name as church,
            (c.kind = 'church' and c.status <> 'declined') as church_ok,
            s.allow, s.share_name, s.video, s.born_on::text as born_on, connect_adult(p.user_id) as adult,
            s.hidden, s.banned, s.warned_at::text as warned_at, s.warn_note
       from profiles p
       left join porches c on c.id = church_of(p.user_id)
       left join connect_settings s on s.user_id = p.user_id
      where p.user_id = $1`,
    [userId],
  );
  const row = rows[0];
  const allow = (["everyone", "followed", "nobody"].includes(row?.allow ?? "") ? row?.allow : "followed") as Allow;
  const adult = yes(row?.adult);
  const why: Why = !row || yes(row.deleted) || !row.church_id || !yes(row.church_ok)
    ? "no-church"
    : yes(row.banned)
      ? "banned"
      : !row.username
        ? "no-username"
        : !row.born_on
          ? "no-age"
          : !adult
            ? "minor"
            : "";
  return {
    why,
    username: row?.username ?? "",
    churchId: Number(row?.church_id ?? 0),
    church: row?.church ?? "",
    // Anyone under 18 is fixed to Nobody.
    allow: row?.born_on && !adult ? "nobody" : allow,
    shareName: yes(row?.share_name),
    video: row?.video == null ? true : yes(row.video),
    bornSet: Boolean(row?.born_on),
    hidden: yes(row?.hidden),
    warned: row?.warned_at ? row.warn_note || "Please keep to Porchbook's ways in Connections." : "",
  };
}

/** Someone found by username (case doesn't matter). */
export async function byUsername(sql: Sql, username: string): Promise<string | null> {
  const clean = username.replace(/^@/, "").trim().toLowerCase();
  if (!clean) return null;
  const rows = await sql.query<{ user_id: string }>(
    "select user_id from profiles where lower(username) = $1 and deleted_at is null",
    [clean],
  );
  return rows[0]?.user_id ?? null;
}

const pair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);
export { pair };

/** Could `from` send `to` a request right now? "" when yes, else the words to show. */
export async function requestBlocker(sql: Sql, from: string, to: string): Promise<string> {
  if (from === to) return "That's you.";
  const rows = await sql.query<{
    able: unknown;
    same: unknown;
    blocked: unknown;
    linked: unknown;
    allow: string | null;
    adult: unknown;
    hidden: unknown;
    follows: unknown;
  }>(
    `select connect_able($2) as able,
            (church_of($1) = church_of($2)) as same,
            connect_blocked($1, $2) as blocked,
            connected($1, $2) as linked,
            s.allow, connect_adult($2) as adult, s.hidden,
            exists (select 1 from porch_follows f where f.user_id = $2 and f.porch_id = church_of($1)) as follows
       from profiles p left join connect_settings s on s.user_id = p.user_id
      where p.user_id = $2`,
    [from, to],
  );
  const row = rows[0];
  if (!row || yes(row.blocked) || !yes(row.able) || !yes(row.adult) || yes(row.hidden)) return "This person can't be reached in Connections.";
  if (yes(row.same)) return "They're in your church: message them in Chat.";
  if (yes(row.linked)) return "You're already connected.";
  const allow = row.allow ?? "followed";
  if (allow === "nobody") return "This person isn't taking requests.";
  if (allow === "followed" && !yes(row.follows)) return "This person only takes requests from churches they follow.";
  return "";
}
