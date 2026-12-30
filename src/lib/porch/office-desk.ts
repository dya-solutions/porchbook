import { capitalWords } from "@/lib/porch/capitals";
// 12 Dec 2026 (JT, Part B): Offices, one clear experience (OFFICES.md).
//
//   Members (the front desk): each office's name, description, team and up to five plain actions:
//     Send a message · Book an appointment · Share a testimony · Request a letter or document ·
//     Weekly programme (read only). Every request shows one status: Sent → Seen → Confirmed/Answered.
//   The office team (only them): Head, Deputy, Secretary, Member (names can be changed per office).
//     One shared requests inbox (New / Assigned to me / Done) with assignment and internal notes
//     the member never sees; one private documents folder (office_pdfs, counted in the church's
//     storage); a private team chat.
//   Admins (Manage → Offices): create offices from a template, edit, reorder, remove, and see each
//     office's team and open requests at a glance. A Lead admin may set an office's team, but people
//     outside a team never see its inbox, notes, documents or team chat.
//
// Built on the existing tables: offices, office_threads, office_messages, office_calendar and
// office_pdfs. New: office_team, office_team_chat and office_doc_comments.
import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { noteAttempt } from "@/lib/porch/guard.server";
import { setupDone } from "@/lib/setup-state";

export type Position = "head" | "deputy" | "secretary" | "member";
export const POSITIONS: Position[] = ["head", "deputy", "secretary", "member"];
export const POSITION_NAMES: Record<Position, string> = { head: "Head", deputy: "Deputy", secretary: "Secretary", member: "Member" };
export const POSITION_DOES: Record<Position, string> = {
  head: "Manages the team, settings, actions and documents; answers and assigns requests",
  deputy: "Answers and assigns requests; uploads documents",
  secretary: "Answers requests; uploads documents",
  member: "Sees requests, documents and team chat; answers only requests assigned to them",
};

/** What a member can do with an office (the office chooses which it offers). */
export const DESK_ACTIONS = [
  { key: "chat", name: "Send a message", hint: "A private conversation with the office" },
  { key: "appoint", name: "Book an appointment", hint: "Pick a day and time; the office confirms or suggests another" },
  { key: "thanks", name: "Share a testimony", hint: "Thank God with the office" },
  { key: "letter", name: "Request a letter or document", hint: "For example a recommendation or membership letter" },
  { key: "calendar", name: "Weekly programme", hint: "What the office runs each week" },
] as const;
const ACTIONS = new Set<string>(DESK_ACTIONS.map((a) => a.key));
// 24 Dec 2026: "market" holds Porch Market reports for the office the church chose (market.ts). It is
// never an action a member picks on the office's page; a report starts it, and the member can follow up.
const REQUEST_ROOMS = ["chat", "appoint", "thanks", "letter", "market"];
export const deskActionName = (room: string) => (room === "market" ? "Market report" : DESK_ACTIONS.find((a) => a.key === room)?.name ?? "Message");

export const TEMPLATES = [
  { key: "pastor", name: "Pastor's office", description: "Talk to the pastor, book a meeting or share a testimony", actions: ["chat", "appoint", "thanks", "letter", "calendar"] },
  { key: "prayer", name: "Prayer", description: "Prayer requests and testimonies", actions: ["chat", "thanks", "calendar"] },
  { key: "welcome", name: "Welcome", description: "New here? We'd love to help you settle in", actions: ["chat", "appoint", "letter", "calendar"] },
  { key: "counselling", name: "Counselling", description: "Private, confidential counselling", actions: ["chat", "appoint"] },
  { key: "finance", name: "Finance", description: "Giving, receipts and finance questions", actions: ["chat", "letter"] },
  { key: "custom", name: "", description: "", actions: ["chat"] },
] as const;

export type DeskStatus = "sent" | "seen" | "confirmed" | "answered";
export const STATUS_NAMES: Record<DeskStatus, string> = { sent: "Sent", seen: "Seen", confirmed: "Confirmed", answered: "Answered" };
function statusOf(status: string | null, seenAt: unknown): DeskStatus {
  if (status === "received") return "confirmed";
  if (status === "answered") return "answered";
  return seenAt ? "seen" : "sent";
}

// ---- appointment times (13 Dec 2026) --------------------------------------------------------------
// A time is chosen with the phone's date and time picker and kept as "YYYY-MM-DDTHH:MM" (the church's
// own clock, no time zone). Older requests kept free text; those are shown as they were written.
const WHEN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
export function isApptTime(value: string) {
  const m = WHEN.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])));
  return d.getUTCMonth() === Number(m[2]) - 1 && Number(m[4]) < 24 && Number(m[5]) < 60;
}
/** "Fri 18 Dec, 3:00 PM" (or the old free text as it was). */
export function apptTime(value: string) {
  const m = WHEN.exec(value || "");
  if (!m) return value || "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()];
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[2]) - 1];
  const hour = Number(m[4]);
  const clock = `${hour % 12 === 0 ? 12 : hour % 12}:${m[5]} ${hour < 12 ? "AM" : "PM"}`;
  return `${day} ${Number(m[3])} ${month}, ${clock}`;
}
/** Not in the past (a day's grace either way for time zones). */
function soonEnough(value: string) {
  const m = WHEN.exec(value);
  if (!m) return false;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])) > Date.now() - 36 * 3600 * 1000;
}
/** What a request is called once it's been sent. */
export function requestTitle(room: string) {
  return room === "appoint" ? "Appointment request" : room === "letter" ? "Letter or document request" : room === "thanks" ? "Testimony" : room === "market" ? "Market report" : "Message";
}

// ---- small helpers ----------------------------------------------------------------------------
const rec = (input: unknown): Record<string, unknown> => (input && typeof input === "object" ? (input as Record<string, unknown>) : {});
const yes = (value: unknown) => value === true || value === "t" || value === "true" || value === 1 || value === "1";
const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max) : "");
const keyOf = (value: unknown) => (typeof value === "string" && /^[a-z0-9][a-z0-9-]{1,40}$/.test(value) ? value : "");
const idOf = (value: unknown) => (typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value) ? value : "");
const positionOf = (value: unknown): Position | "" => (POSITIONS.includes(value as Position) ? (value as Position) : "");
const iso = "to_char(%s at time zone 'utc', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"')";
const at = (column: string) => iso.replace("%s", column);
const words = (value: string) => value.replace(/\s+/g, " ").trim();

// ---- set-up -----------------------------------------------------------------------------------
let ready = false;
export async function ensure(sql: Sql, userId: string) {
  if (setupDone()) return; // 22 Dec 2026: already done at this update (setup-all.server.ts)
  if (ready) return;
  const { officesReady } = await import("@/lib/porch/offices");
  await officesReady(sql, userId);
  const { asOwner } = await import("@/lib/db");
  await asOwner(async () => {
    await sql.query("alter table offices add column if not exists positions jsonb not null default '{}'::jsonb");
    await sql.query("alter table offices add column if not exists template text not null default ''");
    await sql.query("alter table office_threads add column if not exists subject text not null default ''");
    await sql.query("alter table office_threads add column if not exists pref_time text not null default ''");
    await sql.query("alter table office_threads add column if not exists offer_time text not null default ''");
    await sql.query("alter table office_threads add column if not exists assigned_to text");
    await sql.query("alter table office_threads add column if not exists seen_at timestamptz");
    await sql.query("alter table office_threads add column if not exists created_at timestamptz not null default now()");
    await sql.query("alter table office_messages add column if not exists internal boolean not null default false");
    await sql.query(`create table if not exists office_team (
      porch_id integer not null references porches(id),
      office_key text not null,
      user_id text not null,
      position text not null default 'member',
      added_at timestamptz not null default now(),
      primary key (porch_id, office_key, user_id)
    )`);
    await sql.query(`create table if not exists office_team_chat (
      id serial primary key,
      porch_id integer not null references porches(id),
      office_key text not null,
      author_id text not null,
      body text not null,
      created_at timestamptz not null default now()
    )`);
    await sql.query("create index if not exists office_team_chat_office on office_team_chat (porch_id, office_key, created_at)");
    await sql.query(`create table if not exists office_doc_comments (
      id serial primary key,
      porch_id integer not null references porches(id),
      office_key text not null,
      part text not null,
      author_id text not null,
      body text not null,
      created_at timestamptz not null default now()
    )`);
    // Office documents: the existing office book PDFs table, now for PDF, Word and pictures.
    await sql.query(`create table if not exists office_pdfs (office_key text not null, part text not null, pdf text not null, primary key (office_key, part))`);
    for (const column of ["hoo_pdf text", "hoo_edited boolean not null default false", "book text not null default ''", "hoo_book text not null default ''"]) {
      await sql.query(`alter table office_pdfs add column if not exists ${column}`);
    }
    await sql.query("alter table office_pdfs add column if not exists name text not null default ''");
    await sql.query("alter table office_pdfs add column if not exists mime text not null default 'application/pdf'");
    await sql.query("alter table office_pdfs add column if not exists uploaded_by text");
    await sql.query("alter table office_pdfs add column if not exists uploaded_at timestamptz not null default now()");
    await sql.query("alter table office_pdfs add column if not exists byte_size bigint");
    const { porchTables } = await import("@/lib/porch/porch-foundation");
    // 13 Dec 2026: the Church leaders chat (every office Head and the Lead admins), one per church.
    await sql.query(`create table if not exists church_leaders_chat (
      id serial primary key,
      porch_id integer not null references porches(id),
      author_id text not null,
      body text not null,
      created_at timestamptz not null default now()
    )`);
    await sql.query("create index if not exists church_leaders_chat_porch on church_leaders_chat (porch_id, created_at)");
    await porchTables(sql, { own: ["office_team", "office_team_chat", "office_doc_comments", "church_leaders_chat"], key: [["office_pdfs", "office_key, part"]] });
    // Each office's head (chosen before teams existed) is on its team as Head; one Head per office.
    await sql.query(`insert into office_team (porch_id, office_key, user_id, position)
      select porch_id, key, head_user_id, 'head' from offices where head_user_id is not null and removed_at is null
      on conflict (porch_id, office_key, user_id) do update set position = 'head' where office_team.position <> 'head'`);
    await sql.query(`update office_team t set position = 'deputy' from offices o
      where o.porch_id = t.porch_id and o.key = t.office_key and t.position = 'head' and o.head_user_id is not null and o.head_user_id <> t.user_id`);
  });
  ready = true;
}

type Office = { key: string; name: string; description: string; actions: string[]; headUserId: string | null; positions: Partial<Record<Position, string>> };

function parseActions(value: unknown): string[] {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.replace(/[{}"]/g, "").split(",") : [];
  return [...new Set(list.map((item) => String(item).trim()).filter((item) => ACTIONS.has(item)))];
}

/** An office's head chosen the old way (offices.head_user_id) is its team's Head; one Head per office. */
async function syncHeads(sql: Sql, porch: number) {
  await sql.query(
    `insert into office_team (porch_id, office_key, user_id, position)
     select porch_id, key, head_user_id, 'head' from offices where porch_id = $1 and head_user_id is not null and removed_at is null
     on conflict (porch_id, office_key, user_id) do update set position = 'head' where office_team.position <> 'head'`,
    [porch],
  );
  await sql.query(
    `update office_team t set position = 'deputy' from offices o
     where o.porch_id = $1 and t.porch_id = $1 and o.key = t.office_key and t.position = 'head' and o.head_user_id is not null and o.head_user_id <> t.user_id`,
    [porch],
  );
}

/** Who is asking, about which office, and what they may do there. */
async function access(sql: Sql, userId: string, key: string) {
  const me = await sql.query<{ porch: number | null; admin: unknown; lead: unknown }>(
    "select my_porch($1) as porch, is_porch_admin($1) as admin, has_admin_level($1, array['lead']) as lead",
    [userId],
  );
  const porch = Number(me[0]?.porch ?? 0);
  if (porch) await syncHeads(sql, porch);
  const rows = key
    ? await sql.query<{ key: string; name: string; description: string; actions: unknown; head_user_id: string | null; positions: unknown }>(
        "select key, name, description, actions, head_user_id, positions from offices where porch_id = $1 and key = $2 and removed_at is null",
        [porch, key],
      )
    : [];
  const row = rows[0];
  const office: Office | null = row
    ? { key: row.key, name: row.name, description: row.description ?? "", actions: parseActions(row.actions), headUserId: row.head_user_id, positions: (row.positions && typeof row.positions === "object" ? row.positions : {}) as Office["positions"] }
    : null;
  const team = office ? await sql.query<{ position: string }>("select position from office_team where porch_id = $1 and office_key = $2 and user_id = $3", [porch, key, userId]) : [];
  const position = positionOf(team[0]?.position);
  const isAdmin = yes(me[0]?.admin);
  const isLead = yes(me[0]?.lead);
  return {
    porch,
    office,
    position,
    isAdmin,
    isLead,
    can: {
      team: Boolean(position),
      manageTeam: position === "head" || isLead,
      settings: position === "head",
      answer: position === "head" || position === "deputy" || position === "secretary",
      assign: position === "head" || position === "deputy",
      upload: position === "head" || position === "deputy" || position === "secretary",
    },
  };
}

function positionName(office: Office, position: Position) {
  return text(office.positions[position], 30) || POSITION_NAMES[position];
}

async function teamOf(sql: Sql, porch: number, office: Office) {
  const rows = await sql.query<{ user_id: string; position: string; name: string | null; image: string | null }>(
    `select t.user_id, t.position, p.display_name as name, p.image_url as image from office_team t
     join profiles p on p.user_id = t.user_id
     where t.porch_id = $1 and t.office_key = $2 and in_porch(t.user_id, $1)
     order by array_position(array['head','deputy','secretary','member'], t.position), lower(p.display_name)`,
    [porch, office.key],
  );
  return rows.map((row) => {
    const position = positionOf(row.position) || "member";
    return { userId: row.user_id, name: row.name?.trim() || "A member", image: row.image ?? null, position, positionName: positionName(office, position) };
  });
}

async function tell(sql: Sql, ids: string[], title: string, body: string, url: string) {
  const people = [...new Set(ids.filter(Boolean))];
  if (!people.length) return;
  try {
    const { notifyPeople } = await import("@/lib/porch/push.server");
    await notifyPeople(sql, people, title.slice(0, 80), body.slice(0, 140), url);
  } catch {
    /* alerts are a bonus: the request is saved either way */
  }
}

const refuse = (userId: string, what: string) => {
  noteAttempt(userId, "office-desk", what);
  return { ok: false as const, error: "That's only for this office's team." };
};

// ---- the front desk (members) -------------------------------------------------------------------
export type DeskCard = { key: string; name: string; description: string; headName: string | null; headImage: string | null; headId: string | null; myPosition: string; openCount: number | null };

/** The Offices tab: every office, with its head; the person's own position on a team, if any. */
export const deskHome = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, "");
    const rows = await sql.query<{ key: string; name: string; description: string; head_id: string | null; head_name: string | null; head_image: string | null; position: string | null; positions: unknown }>(
      `select o.key, o.name, o.description, h.user_id as head_id, p.display_name as head_name, p.image_url as head_image, mine.position, o.positions
       from offices o
       left join lateral (select user_id from office_team where porch_id = o.porch_id and office_key = o.key and position = 'head' and in_porch(user_id, o.porch_id) limit 1) h on true
       left join profiles p on p.user_id = h.user_id
       left join office_team mine on mine.porch_id = o.porch_id and mine.office_key = o.key and mine.user_id = $2
       where o.porch_id = $1 and o.removed_at is null
       order by o.sort, o.name`,
      [me.porch, context.userId],
    );
    const counts = await sql.query<{ office_key: string; n: number }>(
      `select t.office_key, count(*)::int as n from office_threads t
       join office_team mine on mine.porch_id = t.porch_id and mine.office_key = t.office_key and mine.user_id = $2
       where t.porch_id = $1 and t.room = any($3) and coalesce(t.status, 'open') = 'open' group by t.office_key`,
      [me.porch, context.userId, REQUEST_ROOMS],
    );
    const open = new Map(counts.map((c) => [c.office_key, Number(c.n)]));
    const offices: DeskCard[] = rows.map((row) => {
      const position = positionOf(row.position);
      const names = (row.positions && typeof row.positions === "object" ? row.positions : {}) as Record<string, string>;
      return {
        key: row.key,
        name: row.name,
        description: row.description ?? "",
        headId: row.head_id,
        headName: row.head_name?.trim() || null,
        headImage: row.head_image,
        myPosition: position ? text(names[position], 30) || POSITION_NAMES[position] : "",
        openCount: position ? open.get(row.key) ?? 0 : null,
      };
    });
    return { ok: true as const, offices, isAdmin: me.isAdmin };
  });

/** One office's page: what everyone sees, plus the team's tools for the team. */
export const deskOffice = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: keyOf(rec(input).key) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office) return { ok: false as const, error: "That office isn't in your church." };
    const team = await teamOf(sql, me.porch, me.office);
    const programme = me.office.actions.includes("calendar")
      ? (await sql.query<{ body: string }>("select body from office_calendar where porch_id = $1 and office_key = $2", [me.porch, data.key]))[0]?.body ?? ""
      : "";
    const mine = await sql.query<{ id: number; room: string; status: string | null; seen_at: unknown; subject: string; last_body: string | null; last_at: string | null }>(
      `select t.id, t.room, t.status, t.seen_at, t.subject, last.body as last_body, ${at("last.created_at")} as last_at
       from office_threads t
       left join lateral (select body, created_at from office_messages where thread_id = t.id and not internal order by created_at desc, id desc limit 1) last on true
       where t.porch_id = $1 and t.office_key = $2 and t.member_id = $3 and t.room = any($4)
       order by last.created_at desc nulls last`,
      [me.porch, data.key, context.userId, REQUEST_ROOMS],
    );
    return {
      ok: true as const,
      office: { key: me.office.key, name: me.office.name, description: me.office.description, actions: DESK_ACTIONS.filter((a) => me.office?.actions.includes(a.key)).map((a) => a.key) },
      team: team.map((t) => ({ userId: t.userId, name: t.name, image: t.image, position: t.position, positionName: t.positionName })),
      positionNames: Object.fromEntries(POSITIONS.map((p) => [p, positionName(me.office as Office, p)])) as Record<Position, string>,
      programme,
      myPosition: me.position,
      can: me.can,
      isLead: me.isLead,
      myRequests: mine.map((row) => ({ id: Number(row.id), room: row.room, roomName: deskActionName(row.room), subject: row.subject, status: statusOf(row.status, row.seen_at), lastBody: row.last_body ?? "", lastAt: row.last_at ?? "" })),
    };
  });

/** A member writes to an office (a new request, or more on their own one). */
export const deskSend = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = rec(input);
    return {
      key: keyOf(raw.key),
      room: REQUEST_ROOMS.includes(String(raw.room)) ? String(raw.room) : "",
      body: text(raw.body, 2000),
      subject: words(text(raw.subject, 120)),
      prefTime: words(text(raw.prefTime, 80)),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office) return { ok: false as const, error: "That office isn't in your church." };
    const followUp = data.room === "market" && (await sql.query("select 1 from office_threads where porch_id = $1 and office_key = $2 and member_id = $3 and room = 'market'", [me.porch, data.key, context.userId])).length > 0;
    if (!data.room || (!me.office.actions.includes(data.room) && !followUp)) return { ok: false as const, error: "This office doesn't offer that." };
    if (data.room === "appoint" && !isApptTime(data.prefTime)) return { ok: false as const, error: "Choose a preferred day and time." };
    if (data.room === "appoint" && !soonEnough(data.prefTime)) return { ok: false as const, error: "Choose a day and time that hasn't passed." };
    if ((data.room === "appoint" || data.room === "letter") && !data.subject && !data.body) return { ok: false as const, error: "Say what it's about." };
    if (!data.body && !data.subject) return { ok: false as const, error: "Write your message first." };
    const team = await teamOf(sql, me.porch, me.office);
    if (!team.length) return { ok: false as const, error: "This office has no team yet, so nobody would read it. Please try again later." };
    const body =
      data.room === "appoint"
        ? [`Appointment request: ${apptTime(data.prefTime)}`, data.subject ? `Reason: ${data.subject}` : "", data.body].filter(Boolean).join("\n")
        : data.room === "letter"
          ? [`Letter or document requested: ${data.subject || "(see message)"}`, data.body].filter(Boolean).join("\n")
          : data.body || data.subject;
    const existing = await sql.query<{ id: number; status: string | null; assigned_to: string | null }>(
      "select id, status, assigned_to from office_threads where porch_id = $1 and office_key = $2 and member_id = $3 and room = $4",
      [me.porch, data.key, context.userId, data.room],
    );
    let threadId: number;
    let fresh = false;
    if (existing[0]) {
      threadId = Number(existing[0].id);
      const isNew = data.room === "appoint" || data.room === "letter" || existing[0].status !== "open";
      // A new appointment or letter (or writing again after an answer) starts the request again: Sent.
      if (isNew) {
        fresh = true;
        await sql.query(
          `update office_threads set status = 'open', seen_at = null, assigned_to = null, offer_time = '',
             subject = case when $2 <> '' then $2 else subject end, pref_time = case when $3 <> '' then $3 else pref_time end where id = $1`,
          [threadId, data.subject, data.prefTime],
        );
      }
    } else {
      const made = await sql.query<{ id: number }>(
        "insert into office_threads (porch_id, office_key, member_id, room, status, subject, pref_time) values ($1, $2, $3, $4, 'open', $5, $6) returning id",
        [me.porch, data.key, context.userId, data.room, data.subject, data.prefTime],
      );
      threadId = Number(made[0].id);
      fresh = true;
    }
    await sql.query("insert into office_messages (thread_id, author_id, body) values ($1, $2, $3)", [threadId, context.userId, body.slice(0, 2000)]);
    const who = (await sql.query<{ name: string | null }>("select display_name as name from profiles where user_id = $1", [context.userId]))[0]?.name?.trim() || "A member";
    const assigned = existing[0]?.assigned_to && !fresh ? [existing[0].assigned_to] : null;
    await tell(sql, (assigned ?? team.map((t) => t.userId)).filter((id) => id !== context.userId), me.office.name, `${fresh ? "New" : "More on a"} ${deskActionName(data.room).toLowerCase()} from ${who}`, `/offices/${data.key}?request=${threadId}`);
    return { ok: true as const, id: threadId };
  });

/**
 * 24 Dec 2026: a Porch Market report lands in the chosen office's requests inbox as a "Market report"
 * from the person who reported it (one conversation per person, opened again by each new report), and
 * the office's team is told. Returns the request's id.
 */
export async function fileMarketReport(sql: Sql, porch: number, officeKey: string, memberId: string, subject: string, body: string): Promise<number> {
  await ensure(sql, memberId);
  const existing = await sql.query<{ id: number }>("select id from office_threads where porch_id = $1 and office_key = $2 and member_id = $3 and room = 'market'", [porch, officeKey, memberId]);
  let threadId: number;
  if (existing[0]) {
    threadId = Number(existing[0].id);
    await sql.query("update office_threads set status = 'open', seen_at = null, assigned_to = null, subject = $2 where id = $1", [threadId, subject]);
  } else {
    const made = await sql.query<{ id: number }>(
      "insert into office_threads (porch_id, office_key, member_id, room, status, subject, pref_time) values ($1, $2, $3, 'market', 'open', $4, '') returning id",
      [porch, officeKey, memberId, subject],
    );
    threadId = Number(made[0].id);
  }
  await sql.query("insert into office_messages (thread_id, author_id, body) values ($1, $2, $3)", [threadId, memberId, body.slice(0, 2000)]);
  const offices = await sql.query<{ key: string; name: string; description: string; actions: unknown; head_user_id: string | null; positions: unknown }>(
    "select key, name, description, actions, head_user_id, positions from offices where porch_id = $1 and key = $2 and removed_at is null",
    [porch, officeKey],
  );
  const row = offices[0];
  if (row) {
    await syncHeads(sql, porch);
    const office: Office = { key: row.key, name: row.name, description: row.description ?? "", actions: parseActions(row.actions), headUserId: row.head_user_id, positions: (row.positions && typeof row.positions === "object" ? row.positions : {}) as Office["positions"] };
    const team = await teamOf(sql, porch, office);
    await tell(sql, team.map((t) => t.userId).filter((id) => id !== memberId), office.name, "New Market report", `/offices/${officeKey}?request=${threadId}`);
  }
  return threadId;
}

type MessageRow = { id: number; author_id: string; author_name: string | null; body: string; internal: unknown; created_at: string };
async function messagesOf(sql: Sql, threadId: number, withInternal: boolean) {
  const rows = await sql.query<MessageRow>(
    `select m.id, m.author_id, p.display_name as author_name, m.body, m.internal, ${at("m.created_at")} as created_at
     from office_messages m left join profiles p on p.user_id = m.author_id
     where m.thread_id = $1 ${withInternal ? "" : "and not m.internal"} order by m.created_at, m.id`,
    [threadId],
  );
  return rows.map((row) => ({ id: Number(row.id), authorId: row.author_id, authorName: row.author_name?.trim() || "A member", body: row.body, internal: yes(row.internal), at: row.created_at }));
}

/** A member's own request in one office (never the office's internal notes). */
export const deskMine = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: keyOf(rec(input).key), id: Math.trunc(Number(rec(input).id) || 0) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office) return { ok: false as const, error: "That office isn't in your church." };
    const rows = await sql.query<{ id: number; room: string; status: string | null; seen_at: unknown; subject: string; pref_time: string; offer_time: string }>(
      "select id, room, status, seen_at, subject, pref_time, offer_time from office_threads where porch_id = $1 and office_key = $2 and member_id = $3 and id = $4",
      [me.porch, data.key, context.userId, data.id],
    );
    const row = rows[0];
    if (!row) return { ok: false as const, error: "That request isn't yours." };
    const messages = await messagesOf(sql, Number(row.id), false);
    return {
      ok: true as const,
      request: { id: Number(row.id), room: row.room, roomName: deskActionName(row.room), subject: row.subject, prefTime: row.pref_time, offerTime: row.offer_time, status: statusOf(row.status, row.seen_at) },
      officeName: me.office.name,
      messages: messages.map((m) => ({ id: m.id, authorName: m.authorName, body: m.body, at: m.at, mine: m.authorId === context.userId })),
    };
  });

/** A member accepts the time the office suggested: the appointment is Confirmed. */
export const deskAcceptTime = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: keyOf(rec(input).key), id: Math.trunc(Number(rec(input).id) || 0) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office) return { ok: false as const, error: "That office isn't in your church." };
    const done = await sql.query<{ id: number; offer_time: string; assigned_to: string | null }>(
      `update office_threads t set status = 'received', pref_time = t.offer_time, offer_time = ''
       from (select id, offer_time as was from office_threads where porch_id = $1 and office_key = $2 and member_id = $3 and id = $4 and room = 'appoint' and offer_time <> '' and coalesce(status, 'open') <> 'received') old
       where t.id = old.id and t.offer_time <> '' and coalesce(t.status, 'open') <> 'received'
       returning t.id, old.was as offer_time, t.assigned_to`,
      [me.porch, data.key, context.userId, data.id],
    );
    if (!done[0]) return { ok: false as const, error: "There's no suggested time to accept." };
    await sql.query("insert into office_messages (thread_id, author_id, body) values ($1, $2, $3)", [data.id, context.userId, `That time works for me. Confirmed: ${apptTime(done[0].offer_time)}`]);
    const team = await teamOf(sql, me.porch, me.office);
    await tell(sql, done[0].assigned_to ? [done[0].assigned_to] : team.filter((t) => t.position !== "member").map((t) => t.userId), me.office.name, `An appointment is confirmed: ${apptTime(done[0].offer_time)}`, `/offices/${data.key}?request=${data.id}`);
    return { ok: true as const };
  });

/** The member answers a suggested time with another one: back to the office (Sent). */
export const deskCounterTime = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: keyOf(rec(input).key), id: Math.trunc(Number(rec(input).id) || 0), time: text(rec(input).time, 20), body: text(rec(input).body, 2000) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office) return { ok: false as const, error: "That office isn't in your church." };
    if (!isApptTime(data.time)) return { ok: false as const, error: "Choose a day and time." };
    if (!soonEnough(data.time)) return { ok: false as const, error: "Choose a day and time that hasn't passed." };
    const done = await sql.query<{ id: number; assigned_to: string | null }>(
      `update office_threads set pref_time = $5, offer_time = '', status = 'open', seen_at = null
       where porch_id = $1 and office_key = $2 and member_id = $3 and id = $4 and room = 'appoint' and coalesce(status, 'open') <> 'received'
       returning id, assigned_to`,
      [me.porch, data.key, context.userId, data.id, data.time],
    );
    if (!done[0]) return { ok: false as const, error: "This appointment is already confirmed." };
    await sql.query("insert into office_messages (thread_id, author_id, body) values ($1, $2, $3)", [data.id, context.userId, [`Could we meet another time? I suggest: ${apptTime(data.time)}`, data.body].filter(Boolean).join("\n")]);
    const team = await teamOf(sql, me.porch, me.office);
    await tell(sql, done[0].assigned_to ? [done[0].assigned_to] : team.map((t) => t.userId), me.office.name, `Another time suggested: ${apptTime(data.time)}`, `/offices/${data.key}?request=${data.id}`);
    return { ok: true as const };
  });

// ---- the office team ------------------------------------------------------------------------------
export type InboxFilter = "new" | "mine" | "open" | "done";

/** The office's shared requests inbox (the team only). */
export const deskInbox = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const filter = String(rec(input).filter);
    return { key: keyOf(rec(input).key), filter: (["new", "mine", "open", "done"].includes(filter) ? filter : "new") as InboxFilter };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office || !me.can.team) return refuse(context.userId, "Tried to open an office's requests inbox without being on its team.");
    const rows = await sql.query<{ id: number; room: string; status: string | null; seen_at: unknown; subject: string; pref_time: string; member_id: string; member_name: string | null; assigned_to: string | null; assigned_name: string | null; last_body: string | null; last_at: string | null; last_internal: unknown }>(
      `select t.id, t.room, t.status, t.seen_at, t.subject, t.pref_time, t.member_id, pm.display_name as member_name, t.assigned_to, pa.display_name as assigned_name,
              last.body as last_body, ${at("last.created_at")} as last_at, last.internal as last_internal
       from office_threads t
       join profiles pm on pm.user_id = t.member_id
       left join profiles pa on pa.user_id = t.assigned_to
       left join lateral (select body, created_at, internal from office_messages where thread_id = t.id order by created_at desc, id desc limit 1) last on true
       where t.porch_id = $1 and t.office_key = $2 and t.room = any($3)
       order by last.created_at desc nulls last limit 200`,
      [me.porch, data.key, REQUEST_ROOMS],
    );
    const all = rows.map((row) => ({
      id: Number(row.id),
      room: row.room,
      roomName: deskActionName(row.room),
      subject: row.subject,
      prefTime: row.pref_time,
      memberId: row.member_id,
      memberName: row.member_name?.trim() || "A member",
      assignedTo: row.assigned_to,
      assignedName: row.assigned_name?.trim() || null,
      status: statusOf(row.status, row.seen_at),
      lastBody: yes(row.last_internal) ? `Note: ${row.last_body ?? ""}` : row.last_body ?? "",
      lastAt: row.last_at ?? "",
    }));
    const done = (r: (typeof all)[number]) => r.status === "confirmed" || r.status === "answered";
    const pick = {
      new: all.filter((r) => !done(r) && !r.assignedTo),
      mine: all.filter((r) => !done(r) && r.assignedTo === context.userId),
      open: all.filter((r) => !done(r)),
      done: all.filter(done),
    };
    return { ok: true as const, requests: pick[data.filter], counts: { new: pick.new.length, mine: pick.mine.length, open: pick.open.length, done: pick.done.length } };
  });

/** One request, for the team (with internal notes). Opening it marks it Seen. */
export const deskRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: keyOf(rec(input).key), id: Math.trunc(Number(rec(input).id) || 0) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office || !me.can.team) return refuse(context.userId, "Tried to open an office request without being on its team.");
    const rows = await sql.query<{ id: number; room: string; status: string | null; seen_at: unknown; subject: string; pref_time: string; offer_time: string; member_id: string; member_name: string | null; member_image: string | null; assigned_to: string | null }>(
      `select t.id, t.room, t.status, t.seen_at, t.subject, t.pref_time, t.offer_time, t.member_id, p.display_name as member_name, p.image_url as member_image, t.assigned_to
       from office_threads t join profiles p on p.user_id = t.member_id
       where t.porch_id = $1 and t.office_key = $2 and t.id = $3 and t.room = any($4)`,
      [me.porch, data.key, data.id, REQUEST_ROOMS],
    );
    const row = rows[0];
    if (!row) return { ok: false as const, error: "That request isn't in this office." };
    if (!row.seen_at) await sql.query("update office_threads set seen_at = now() where id = $1 and seen_at is null", [data.id]);
    const team = await teamOf(sql, me.porch, me.office);
    const assignedHere = row.assigned_to === context.userId;
    return {
      ok: true as const,
      request: {
        id: Number(row.id),
        room: row.room,
        roomName: deskActionName(row.room),
        subject: row.subject,
        prefTime: row.pref_time,
        offerTime: row.offer_time,
        memberId: row.member_id,
        memberName: row.member_name?.trim() || "A member",
        memberImage: row.member_image,
        assignedTo: row.assigned_to,
        status: statusOf(row.status, row.seen_at || true),
      },
      messages: await messagesOf(sql, Number(row.id), true),
      team: team.map((t) => ({ userId: t.userId, name: t.name, positionName: t.positionName })),
      can: { answer: me.can.answer || assignedHere, assign: me.can.assign },
    };
  });

/**
 * The team answers: a reply (the member sees it: Answered), an internal note (the member never sees
 * it), Confirm (an appointment at the asked time, or a letter: Confirmed), or Suggest another time.
 */
export const deskAnswer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = rec(input);
    const how = String(raw.how);
    return {
      key: keyOf(raw.key),
      id: Math.trunc(Number(raw.id) || 0),
      body: text(raw.body, 2000),
      how: (["reply", "note", "confirm", "suggest"].includes(how) ? how : "reply") as "reply" | "note" | "confirm" | "suggest",
      time: text(raw.time, 20),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office || !me.can.team) return refuse(context.userId, "Tried to answer an office request without being on its team.");
    const rows = await sql.query<{ id: number; room: string; member_id: string; assigned_to: string | null; pref_time: string; offer_time: string; status: string | null }>(
      "select id, room, member_id, assigned_to, pref_time, offer_time, status from office_threads where porch_id = $1 and office_key = $2 and id = $3 and room = any($4)",
      [me.porch, data.key, data.id, REQUEST_ROOMS],
    );
    const row = rows[0];
    if (!row) return { ok: false as const, error: "That request isn't in this office." };
    if (!me.can.answer && row.assigned_to !== context.userId) {
      noteAttempt(context.userId, "office-desk", "A team member tried to answer a request not assigned to them.");
      return { ok: false as const, error: "Only the head, deputy or secretary (or the person it's assigned to) answers requests." };
    }
    if (data.how === "note") {
      if (!data.body) return { ok: false as const, error: "Write the note first." };
      await sql.query("insert into office_messages (thread_id, author_id, body, internal) values ($1, $2, $3, true)", [data.id, context.userId, data.body]);
      return { ok: true as const };
    }
    let body = data.body;
    // Messages and testimonies are Answered by a reply. Appointments and letters keep their status on a
    // plain reply: they move only when confirmed (or, for an appointment, when a time is agreed).
    const keepsStatus = row.room === "appoint" || row.room === "letter";
    let status = keepsStatus ? row.status || "open" : "answered";
    const confirmed = row.status === "received";
    if (data.how === "confirm") {
      if (!keepsStatus) return { ok: false as const, error: "Only appointments and letters are confirmed." };
      if (confirmed) return { ok: false as const, error: "This is already confirmed." };
      // 13 Dec 2026 (JT): once the office suggests another time, only that time remains: the member answers it.
      if (row.room === "appoint" && row.offer_time) return { ok: false as const, error: `You suggested ${apptTime(row.offer_time)}. Wait for the member to answer it.` };
      status = "received";
      // One statement decides it, so a confirm and a suggestion can never both happen.
      const won = await sql.query("update office_threads set status = 'received', seen_at = coalesce(seen_at, now()) where id = $1 and coalesce(status, 'open') <> 'received' and (room <> 'appoint' or offer_time = '') returning id", [data.id]);
      if (!won.length) return { ok: false as const, error: "This changed a moment ago. Open it again." };
      body = [row.room === "appoint" ? `Confirmed: ${apptTime(row.pref_time) || "the time you asked for"}` : "Confirmed: your letter or document is being prepared.", data.body].filter(Boolean).join("\n");
    } else if (data.how === "suggest") {
      if (row.room !== "appoint") return { ok: false as const, error: "Only appointments get a suggested time." };
      if (confirmed) return { ok: false as const, error: "This appointment is already confirmed." };
      if (!isApptTime(data.time)) return { ok: false as const, error: "Choose the day and time you suggest." };
      if (!soonEnough(data.time)) return { ok: false as const, error: "Choose a day and time that hasn't passed." };
      body = [`Could we meet another time? Suggested: ${apptTime(data.time)}`, data.body].filter(Boolean).join("\n");
      const won = await sql.query("update office_threads set offer_time = $2 where id = $1 and coalesce(status, 'open') <> 'received' returning id", [data.id, data.time]);
      if (!won.length) return { ok: false as const, error: "This appointment is already confirmed." };
    } else if (!body) {
      return { ok: false as const, error: "Write your reply first." };
    }
    await sql.query("insert into office_messages (thread_id, author_id, body) values ($1, $2, $3)", [data.id, context.userId, body.slice(0, 2000)]);
    await sql.query("update office_threads set status = $2, seen_at = coalesce(seen_at, now()) where id = $1", [data.id, status]);
    await tell(sql, [row.member_id], me.office.name, status === "received" ? (row.room === "appoint" ? `Confirmed: ${apptTime(row.pref_time)}` : "Your request is confirmed") : data.how === "suggest" ? `Another time suggested: ${apptTime(data.time)}` : `${me.office.name} answered you`, `/offices/${data.key}?mine=${data.id}`);
    return { ok: true as const };
  });

/** The head or deputy hands a request to someone on the team ("Grace is handling this"). */
export const deskAssign = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: keyOf(rec(input).key), id: Math.trunc(Number(rec(input).id) || 0), to: idOf(rec(input).to) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office || !me.can.assign) return refuse(context.userId, "Tried to assign an office request without being its head or deputy.");
    if (data.to) {
      const onTeam = await sql.query("select 1 from office_team where porch_id = $1 and office_key = $2 and user_id = $3", [me.porch, data.key, data.to]);
      if (!onTeam.length) return { ok: false as const, error: "Assign it to someone on this office's team." };
    }
    const done = await sql.query("update office_threads set assigned_to = $4, seen_at = coalesce(seen_at, now()) where porch_id = $1 and office_key = $2 and id = $3 and room = any($5) returning id", [me.porch, data.key, data.id, data.to || null, REQUEST_ROOMS]);
    if (!done.length) return { ok: false as const, error: "That request isn't in this office." };
    if (data.to && data.to !== context.userId) await tell(sql, [data.to], me.office.name, "A request was assigned to you", `/offices/${data.key}?request=${data.id}`);
    return { ok: true as const };
  });

/** Add someone to the team, change their position, or take them off (the head or a Lead admin). */
export const deskSetTeam = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: keyOf(rec(input).key), userId: idOf(rec(input).userId), position: positionOf(rec(input).position), remove: yes(rec(input).remove) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office || !me.can.manageTeam) {
      noteAttempt(context.userId, "office-desk", "Tried to change an office team without being its head or a Lead admin.");
      return { ok: false as const, error: "Only the office's head or a Lead admin changes the team." };
    }
    if (!data.userId) return { ok: false as const, error: "Choose a person." };
    const member = await sql.query("select 1 where in_porch($1, $2)", [data.userId, me.porch]);
    if (!member.length) return { ok: false as const, error: "That person isn't in your church." };
    const now = await sql.query<{ position: string }>("select position from office_team where porch_id = $1 and office_key = $2 and user_id = $3", [me.porch, data.key, data.userId]);
    const wasHead = now[0]?.position === "head";
    if (data.remove) {
      if (wasHead && !me.isLead) return { ok: false as const, error: "Make someone else the head first (or ask a Lead admin)." };
      await sql.query("delete from office_team where porch_id = $1 and office_key = $2 and user_id = $3", [me.porch, data.key, data.userId]);
      if (wasHead) await sql.query("update offices set head_user_id = null where porch_id = $1 and key = $2", [me.porch, data.key]);
      await sql.query("update office_threads set assigned_to = null where porch_id = $1 and office_key = $2 and assigned_to = $3 and coalesce(status, 'open') = 'open'", [me.porch, data.key, data.userId]);
      return { ok: true as const };
    }
    if (!data.position) return { ok: false as const, error: "Choose a position." };
    if (wasHead && data.position !== "head") return { ok: false as const, error: "Make someone else the head first: an office always keeps its head." };
    if (data.position === "head") {
      // One head: the old head becomes Deputy.
      await sql.query("update office_team set position = 'deputy' where porch_id = $1 and office_key = $2 and position = 'head' and user_id <> $3", [me.porch, data.key, data.userId]);
      await sql.query("update offices set head_user_id = $3 where porch_id = $1 and key = $2", [me.porch, data.key, data.userId]);
    }
    await sql.query(
      `insert into office_team (porch_id, office_key, user_id, position) values ($1, $2, $3, $4)
       on conflict (porch_id, office_key, user_id) do update set position = excluded.position`,
      [me.porch, data.key, data.userId, data.position],
    );
    if (!now.length && data.userId !== context.userId) await tell(sql, [data.userId], me.office.name, `You're on the ${me.office.name} team`, `/offices/${data.key}`);
    return { ok: true as const };
  });

/** Church members to choose from when adding to a team (the head or a Lead admin). */
export const deskPeople = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: keyOf(rec(input).key) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.can.manageTeam && !me.isAdmin) return { ok: false as const, error: "Only the office's head or a Lead admin changes the team." };
    const rows = await sql.query<{ user_id: string; name: string | null }>("select user_id, display_name as name from profiles where in_porch(user_id, $1) order by lower(display_name) limit 2000", [me.porch]);
    return { ok: true as const, people: rows.map((r) => ({ userId: r.user_id, name: r.name?.trim() || "A member" })) };
  });

/** The head's settings: position names, the weekly programme, what the office offers, its description. */
export const deskSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = rec(input);
    const names = rec(raw.positionNames);
    return {
      key: keyOf(raw.key),
      positionNames: Object.fromEntries(POSITIONS.map((p) => [p, words(text(names[p], 30))]).filter(([, v]) => v)) as Partial<Record<Position, string>>,
      programme: typeof raw.programme === "string" ? text(raw.programme, 3000) : null,
      actions: Array.isArray(raw.actions) ? parseActions(raw.actions) : null,
      description: typeof raw.description === "string" ? words(text(raw.description, 120)) : null,
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office || !me.can.settings) return refuse(context.userId, "Tried to change an office's settings without being its head.");
    if (data.actions && !data.actions.length) return { ok: false as const, error: "Keep at least one thing the office offers." };
    await sql.query("update offices set positions = $3::jsonb where porch_id = $1 and key = $2", [me.porch, data.key, JSON.stringify(data.positionNames)]);
    if (data.actions) await sql.query("update offices set actions = $3 where porch_id = $1 and key = $2", [me.porch, data.key, data.actions]);
    if (data.description !== null) await sql.query("update offices set description = $3 where porch_id = $1 and key = $2", [me.porch, data.key, data.description]);
    if (data.programme !== null) {
      await sql.query(
        `insert into office_calendar (porch_id, office_key, body, updated_at) values ($1, $2, $3, now())
         on conflict (porch_id, office_key) do update set body = excluded.body, updated_at = now()`,
        [me.porch, data.key, data.programme],
      );
    }
    return { ok: true as const };
  });

// ---- office documents ------------------------------------------------------------------------------
/** `href`: R3 (private files): the link to open it, signed for the person asking and short-lived. */
export type OfficeDoc = { part: string; name: string; mime: string; size: number; by: string; at: string; comments: number; mine: boolean; href: string };

/** The office's private documents folder (the team only). */
export const deskDocs = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: keyOf(rec(input).key) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office || !me.can.team) return refuse(context.userId, "Tried to open an office's documents without being on its team.");
    const rows = await sql.query<{ part: string; name: string; mime: string; byte_size: string | null; uploaded_by: string | null; by_name: string | null; at: string; comments: number }>(
      `select d.part, d.name, d.mime, d.byte_size::text, d.uploaded_by, p.display_name as by_name, ${at("d.uploaded_at")} as at,
              (select count(*)::int from office_doc_comments c where c.porch_id = d.porch_id and c.office_key = d.office_key and c.part = d.part) as comments
       from office_pdfs d left join profiles p on p.user_id = d.uploaded_by
       where d.porch_id = $1 and d.office_key = $2 and d.pdf <> '' order by d.uploaded_at desc`,
      [me.porch, data.key],
    );
    const { fileLink } = await import("@/lib/porch/file-links.server");
    return {
      ok: true as const,
      canUpload: me.can.upload,
      canDeleteAll: me.position === "head",
      docs: rows.map((row): OfficeDoc => ({ part: row.part, name: row.name || row.part, mime: row.mime, size: Number(row.byte_size ?? 0), by: row.by_name?.trim() || "", at: row.at, comments: Number(row.comments), mine: row.uploaded_by === context.userId, href: fileLink("/api/office-doc", { key: data.key, part: row.part }, "office-doc", `${data.key}/${row.part}`, context.userId) })),
    };
  });

export const deskDocDelete = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: keyOf(rec(input).key), part: text(rec(input).part, 120) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office || !me.can.team) return refuse(context.userId, "Tried to delete an office document without being on its team.");
    const rows = await sql.query<{ pdf: string; hoo_pdf: string | null; uploaded_by: string | null }>("select pdf, hoo_pdf, uploaded_by from office_pdfs where porch_id = $1 and office_key = $2 and part = $3", [me.porch, data.key, data.part]);
    const row = rows[0];
    if (!row) return { ok: false as const, error: "That document isn't here." };
    if (me.position !== "head" && !(me.can.upload && row.uploaded_by === context.userId)) return { ok: false as const, error: "Only the head (or whoever uploaded it) deletes a document." };
    await sql.query("delete from office_pdfs where porch_id = $1 and office_key = $2 and part = $3", [me.porch, data.key, data.part]);
    await sql.query("delete from office_doc_comments where porch_id = $1 and office_key = $2 and part = $3", [me.porch, data.key, data.part]);
    const { deleteStored } = await import("@/lib/porch/stored-file.server");
    await deleteStored(row.pdf).catch(() => undefined);
    if (row.hoo_pdf && row.hoo_pdf !== row.pdf) await deleteStored(row.hoo_pdf).catch(() => undefined);
    return { ok: true as const };
  });

export const deskComments = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: keyOf(rec(input).key), part: text(rec(input).part, 120), body: text(rec(input).body, 1000) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office || !me.can.team) return refuse(context.userId, "Tried to read or comment on an office document without being on its team.");
    const doc = await sql.query("select 1 from office_pdfs where porch_id = $1 and office_key = $2 and part = $3", [me.porch, data.key, data.part]);
    if (!doc.length) return { ok: false as const, error: "That document isn't here." };
    if (data.body) await sql.query("insert into office_doc_comments (porch_id, office_key, part, author_id, body) values ($1, $2, $3, $4, $5)", [me.porch, data.key, data.part, context.userId, data.body]);
    const rows = await sql.query<{ id: number; name: string | null; body: string; at: string }>(
      `select c.id, p.display_name as name, c.body, ${at("c.created_at")} as at from office_doc_comments c left join profiles p on p.user_id = c.author_id
       where c.porch_id = $1 and c.office_key = $2 and c.part = $3 order by c.created_at, c.id`,
      [me.porch, data.key, data.part],
    );
    return { ok: true as const, comments: rows.map((r) => ({ id: Number(r.id), name: r.name?.trim() || "A member", body: r.body, at: r.at })) };
  });

// ---- team chat ---------------------------------------------------------------------------------------
export const deskTeamChat = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: keyOf(rec(input).key), body: text(rec(input).body, 2000) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, data.key);
    if (!me.office || !me.can.team) return refuse(context.userId, "Tried to open an office's team chat without being on its team.");
    if (data.body) {
      await sql.query("insert into office_team_chat (porch_id, office_key, author_id, body) values ($1, $2, $3, $4)", [me.porch, data.key, context.userId, data.body]);
      const team = await teamOf(sql, me.porch, me.office);
      await tell(sql, team.map((t) => t.userId).filter((id) => id !== context.userId), `${me.office.name} · Team`, data.body.slice(0, 120), `/offices/${data.key}?team=1`);
    }
    const rows = await sql.query<{ id: number; author_id: string; name: string | null; body: string; at: string }>(
      `select * from (select c.id, c.author_id, p.display_name as name, c.body, ${at("c.created_at")} as at, c.created_at from office_team_chat c left join profiles p on p.user_id = c.author_id
       where c.porch_id = $1 and c.office_key = $2 order by c.created_at desc, c.id desc limit 200) x order by created_at, id`,
      [me.porch, data.key],
    );
    return { ok: true as const, officeName: me.office.name, messages: rows.map((r) => ({ id: Number(r.id), mine: r.author_id === context.userId, name: r.name?.trim() || "A member", body: r.body, at: r.at })) };
  });

// ---- Chat → Offices -------------------------------------------------------------------------------
export type DeskChat = {
  officeKey: string;
  officeName: string;
  room: string;
  roomName: string;
  memberId: string;
  title: string;
  lastBody: string;
  lastAt: string;
  status: DeskStatus | "";
  waiting: boolean;
  asHead: boolean;
  team: boolean;
  /** Where the row opens. */
  href: string;
};

/** Chat → Offices: my own requests, plus each office team chat I'm on (marked Team). */
export async function deskChats(sql: Sql, userId: string): Promise<DeskChat[]> {
  await ensure(sql, userId);
  const porchRow = await sql.query<{ porch: number | null }>("select my_porch($1) as porch", [userId]);
  const porch = Number(porchRow[0]?.porch ?? 0);
  const mine = await sql.query<{ id: number; office_key: string; office_name: string; room: string; status: string | null; seen_at: unknown; last_body: string | null; last_author: string | null; last_at: string | null }>(
    `select t.id, t.office_key, o.name as office_name, t.room, t.status, t.seen_at, last.body as last_body, last.author_id as last_author, ${at("last.created_at")} as last_at
     from office_threads t
     join offices o on o.key = t.office_key and o.porch_id = t.porch_id and o.removed_at is null
     join lateral (select body, author_id, created_at from office_messages where thread_id = t.id and not internal and (not held or author_id = $2) order by created_at desc, id desc limit 1) last on true
     where t.porch_id = $1 and t.member_id = $2 and t.room = any($3)
     order by last.created_at desc limit 40`,
    [porch, userId, REQUEST_ROOMS],
  );
  const teams = await sql.query<{ office_key: string; office_name: string; last_body: string | null; last_author: string | null; last_at: string | null }>(
    `select o.key as office_key, o.name as office_name, last.body as last_body, last.author_id as last_author, ${at("last.created_at")} as last_at
     from office_team mine join offices o on o.porch_id = mine.porch_id and o.key = mine.office_key and o.removed_at is null
     left join lateral (select body, author_id, created_at from office_team_chat where porch_id = o.porch_id and office_key = o.key order by created_at desc, id desc limit 1) last on true
     where mine.porch_id = $1 and mine.user_id = $2`,
    [porch, userId],
  );
  const list: DeskChat[] = [
    ...mine.map((row) => ({
      officeKey: row.office_key,
      officeName: row.office_name,
      room: row.room,
      roomName: deskActionName(row.room),
      memberId: userId,
      title: row.office_name,
      lastBody: row.last_body ?? "",
      lastAt: row.last_at ?? "",
      status: statusOf(row.status, row.seen_at),
      waiting: Boolean(row.last_author) && row.last_author !== userId,
      asHead: false,
      team: false,
      href: `/offices/${row.office_key}?mine=${row.id}`,
    })),
    ...teams.map((row) => ({
      officeKey: row.office_key,
      officeName: row.office_name,
      room: "team",
      roomName: "Team",
      memberId: "",
      title: row.office_name,
      lastBody: row.last_body ?? "The office team's private chat",
      lastAt: row.last_at ?? "",
      status: "" as const,
      waiting: Boolean(row.last_author) && row.last_author !== userId,
      asHead: false,
      team: true,
      href: `/offices/${row.office_key}?team=1`,
    })),
  ];
  return list.sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1));
}

// ---- Church leaders: one group chat per church (13 Dec 2026) --------------------------------------
// Every office Head plus the church's Lead admin(s). Nobody is added or removed by hand: who belongs
// is worked out afresh each time from the office teams and the admin list, so someone joins the
// moment they become a head (or Lead admin) and leaves the moment they stop.
export type Leader = { userId: string; name: string; image: string | null; roles: string[] };

/** The church's leaders today: each office's Head and every Lead admin (all still members of it). */
export async function leadersOf(sql: Sql, porch: number): Promise<Leader[]> {
  if (!porch) return [];
  await syncHeads(sql, porch);
  const rows = await sql.query<{ user_id: string; name: string | null; image: string | null; role: string }>(
    `select x.user_id, p.display_name as name, p.image_url as image, x.role from (
       select t.user_id, 'Head, ' || o.name as role, o.sort, o.name as oname from office_team t
         join offices o on o.porch_id = t.porch_id and o.key = t.office_key and o.removed_at is null
         where t.porch_id = $1 and t.position = 'head'
       union all
       select a.user_id, 'Lead admin', -1, '' from porch_admins a where a.porch_id = $1 and a.level = 'lead'
     ) x
     left join profiles p on p.user_id = x.user_id
     where in_porch(x.user_id, $1)
     order by x.sort, x.oname`,
    [porch],
  );
  const byId = new Map<string, Leader>();
  for (const row of rows) {
    const one = byId.get(row.user_id) ?? { userId: row.user_id, name: row.name?.trim() || "A member", image: row.image ?? null, roles: [] };
    if (!one.roles.includes(row.role)) one.roles.push(row.role);
    byId.set(row.user_id, one);
  }
  // Lead admins first, then heads in the offices' order.
  return [...byId.values()].sort((a, b) => Number(b.roles.includes("Lead admin")) - Number(a.roles.includes("Lead admin")));
}

async function leaderAccess(sql: Sql, userId: string) {
  await ensure(sql, userId);
  const rows = await sql.query<{ porch: number | null }>("select my_porch($1) as porch", [userId]);
  const porch = Number(rows[0]?.porch ?? 0);
  const leaders = await leadersOf(sql, porch);
  return { porch, leaders, isLeader: leaders.some((l) => l.userId === userId) };
}

const notLeader = (userId: string) => {
  noteAttempt(userId, "office-desk", "Tried to open the Church leaders chat without being a head of an office or a Lead admin.");
  return { ok: false as const, error: "The Church leaders chat is only for the heads of offices and the Lead admins." };
};

/** Read the Church leaders chat, or write in it (body). Only the church's leaders. */
export const leadersChat = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ body: text(rec(input).body, 2000) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await leaderAccess(sql, context.userId);
    if (!me.isLeader) return notLeader(context.userId);
    if (data.body) {
      await sql.query("insert into church_leaders_chat (porch_id, author_id, body) values ($1, $2, $3)", [me.porch, context.userId, data.body]);
      await tell(sql, me.leaders.map((l) => l.userId).filter((id) => id !== context.userId), "Church leaders", data.body.slice(0, 120), "/leaders");
    }
    const rows = await sql.query<{ id: number; author_id: string; name: string | null; body: string; at: string }>(
      `select * from (select c.id, c.author_id, p.display_name as name, c.body, ${at("c.created_at")} as at, c.created_at from church_leaders_chat c left join profiles p on p.user_id = c.author_id
       where c.porch_id = $1 order by c.created_at desc, c.id desc limit 200) x order by created_at, id`,
      [me.porch],
    );
    return {
      ok: true as const,
      leaders: me.leaders,
      messages: rows.map((r) => ({ id: Number(r.id), mine: r.author_id === context.userId, name: r.name?.trim() || "A member", body: r.body, at: r.at })),
    };
  });

export type LeadersRow = { lastBody: string; lastAt: string; waiting: boolean; count: number };

/** Chat → Groups: the Church leaders row, only for the church's leaders (null for everyone else). */
export const myLeadersChat = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<LeadersRow | null> => {
    const sql = await getSql();
    const me = await leaderAccess(sql, context.userId);
    if (!me.isLeader) return null;
    const last = await sql.query<{ body: string; author_id: string; at: string }>(
      `select body, author_id, ${at("created_at")} as at from church_leaders_chat where porch_id = $1 order by created_at desc, id desc limit 1`,
      [me.porch],
    );
    return {
      lastBody: last[0]?.body ?? "Heads of offices and Lead admins",
      lastAt: last[0]?.at ?? "",
      waiting: Boolean(last[0]) && last[0].author_id !== context.userId,
      count: me.leaders.length,
    };
  });

// ---- Manage → Offices (admins) ------------------------------------------------------------------------
/** Each office's team and open requests at a glance (counts only: the requests stay the team's). */
export const deskAdmin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, "");
    if (!me.isAdmin) return { ok: false as const, error: "Only an admin manages offices." };
    const rows = await sql.query<{ key: string; name: string; description: string; actions: unknown; positions: unknown; open: number }>(
      `select o.key, o.name, o.description, o.actions, o.positions,
              (select count(*)::int from office_threads t where t.porch_id = o.porch_id and t.office_key = o.key and t.room = any($2) and coalesce(t.status, 'open') = 'open') as open
       from offices o where o.porch_id = $1 and o.removed_at is null order by o.sort, o.name`,
      [me.porch, REQUEST_ROOMS],
    );
    const offices = [];
    for (const row of rows) {
      const office: Office = { key: row.key, name: row.name, description: row.description ?? "", actions: parseActions(row.actions), headUserId: null, positions: (row.positions ?? {}) as Office["positions"] };
      offices.push({ key: row.key, name: row.name, description: office.description, actions: office.actions, open: Number(row.open), team: (await teamOf(sql, me.porch, office)).map((t) => ({ userId: t.userId, name: t.name, position: t.position, positionName: t.positionName })) });
    }
    return { ok: true as const, isLead: me.isLead, offices };
  });

/** Create an office from a template (admins). The head chosen here goes on its team as Head. */
export const deskCreate = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = rec(input);
    return {
      template: TEMPLATES.some((t) => t.key === raw.template) ? String(raw.template) : "custom",
      // 13 Dec 2026: office names get capital first letters, as they did before ("St. John's Welcome Desk").
      name: capitalWords(words(text(raw.name, 60))),
      description: words(text(raw.description, 120)),
      actions: parseActions(raw.actions),
      head: idOf(raw.head),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, "");
    if (!me.isAdmin) {
      noteAttempt(context.userId, "office-create", "Tried to create an office.");
      return { ok: false as const, error: "Only an admin creates offices." };
    }
    if (!data.name) return { ok: false as const, error: "Give the office a name." };
    if (!data.actions.length) return { ok: false as const, error: "Choose at least one thing the office offers." };
    if (data.head) {
      const inChurch = await sql.query("select 1 where in_porch($1, $2)", [data.head, me.porch]);
      if (!inChurch.length) return { ok: false as const, error: "The head must be in your church." };
    }
    const base =
      data.name
        .toLowerCase()
        .replace(/^(the )?office of (the )?/, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 30) || "office";
    const used = new Set((await sql.query<{ key: string }>("select key from offices where porch_id = $1", [me.porch])).map((r) => r.key));
    let key = base.length >= 2 ? base : "office";
    for (let n = 2; used.has(key); n += 1) key = `${base}-${n}`;
    await sql.query(
      `insert into offices (porch_id, key, name, description, actions, sort, template, head_user_id)
       values ($1, $2, $3, $4, $5, coalesce((select max(sort) from offices where porch_id = $1), 0) + 1, $6, $7)`,
      [me.porch, key, data.name, data.description, data.actions, data.template, data.head || null],
    );
    if (data.head) {
      await sql.query("insert into office_team (porch_id, office_key, user_id, position) values ($1, $2, $3, 'head') on conflict (porch_id, office_key, user_id) do update set position = 'head'", [me.porch, key, data.head]);
      if (data.head !== context.userId) await tell(sql, [data.head], data.name, `You're the head of ${data.name}`, `/offices/${key}`);
    }
    return { ok: true as const, key };
  });

/** Move an office up or down the list (admins). */
export const deskMove = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: keyOf(rec(input).key), up: yes(rec(input).up) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql, context.userId);
    const me = await access(sql, context.userId, "");
    if (!me.isAdmin) return { ok: false as const, error: "Only an admin manages offices." };
    const rows = await sql.query<{ key: string }>("select key from offices where porch_id = $1 and removed_at is null order by sort, name", [me.porch]);
    const keys = rows.map((r) => r.key);
    const from = keys.indexOf(data.key);
    const to = from + (data.up ? -1 : 1);
    if (from < 0 || to < 0 || to >= keys.length) return { ok: true as const };
    [keys[from], keys[to]] = [keys[to], keys[from]];
    for (const [index, key] of keys.entries()) await sql.query("update offices set sort = $3 where porch_id = $1 and key = $2", [me.porch, key, index + 1]);
    return { ok: true as const };
  });

/** For the documents route: may this person open (or upload to) this office's documents? */
export async function docAccess(sql: Sql, userId: string, key: string) {
  await ensure(sql, userId);
  const me = await access(sql, userId, key);
  return { porch: me.porch, office: me.office, team: me.can.team, upload: me.can.upload };
}
export type { };
