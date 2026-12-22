import { createServerFn } from "@tanstack/react-start";
import { shown } from "@/lib/porch/on-hold";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { noteAttempt } from "@/lib/porch/guard.server";
import { porchTables } from "@/lib/porch/porch-foundation";
import { capitalWords } from "@/lib/porch/capitals";
import { setupDone } from "@/lib/setup-state";

export const OFFICES = [
  { key: "pastor", name: "Office of the Pastor" },
  { key: "hoo", name: "Office of the H.O.O" },
  { key: "administrator", name: "Office of the Administrator" },
  { key: "hof", name: "Office of the H.O.F" },
  { key: "communications", name: "Head of Communications Office" },
  { key: "missions", name: "Head of Missions and outreach" },
  { key: "centre", name: "Centre Coordination Office" },
  { key: "pastoral", name: "Office of Pastoral Support" },
] as const;




export type OfficeKey = string;

/**
 * What an office can offer (Stage 4b). Each office chooses some of these.
 * Phaneroo's Office of the Pastor offers all six; its other offices offer "Contact the office".
 */
export const OFFICE_ACTIONS = [
  { key: "thanks", name: "Share a testimony", hint: "Thank God with the office" },
  { key: "chat", name: "Send a message", hint: "A private conversation with the office" },
  // 12 Dec 2026 (Part B): "Request a letter or document" (office-desk.ts).
  { key: "letter", name: "Request a letter or document", hint: "For example a recommendation or membership letter" },
  { key: "appoint", name: "Book an appointment", hint: "Ask for a time to meet" },
  { key: "calendar", name: "Weekly programme", hint: "Services and meetings this week" },
  { key: "account", name: "Accountability", hint: "Report back on an assignment" },
  { key: "official", name: "Official", hint: "Messages from this office to office holders" },
] as const;
export type OfficeAction = (typeof OFFICE_ACTIONS)[number]["key"];
const ACTION_KEYS = new Set<string>(OFFICE_ACTIONS.map((action) => action.key));

/** An action's name for one office ("Contact the pastor" for the Office of the Pastor). */
export function actionName(action: string, officeKey: string, officeName: string) {
  if (action === "chat") {
    if (officeKey === "pastor" || /pastor/i.test(officeName)) return "Contact the pastor";
    return "Contact the office";
  }
  return OFFICE_ACTIONS.find((item) => item.key === action)?.name ?? "Office";
}

/** A request's status, in words: Sent, Confirmed, Answered. */
export function statusName(status: string) {
  return status === "received" ? "Confirmed" : status === "answered" ? "Answered" : "Sent";
}

function parseActions(value: unknown): OfficeAction[] {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.replace(/[{}"]/g, "").split(",") : [];
  return [...new Set(list.map((item) => String(item).trim()).filter((item) => ACTION_KEYS.has(item)))] as OfficeAction[];
}


export type PrayerStatus = "open" | "received" | "answered";




function clip(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function asRecord(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object") return {};
  return input as Record<string, unknown>;
}

function boolish(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "t" || value === "true";
}


function parseStatus(value: string | null | undefined): PrayerStatus {
  if (value === "received" || value === "answered") return value;
  return "open";
}

function parseKey(value: unknown): OfficeKey | null {
  return typeof value === "string" && /^[a-z0-9][a-z0-9-]{1,40}$/.test(value) ? value : null;
}



// Set-up (tables, seeds, one-off tidying) runs as the database owner: it works across churches
// on purpose and never answers a person. The database lock applies to everything else.
/** 12 Dec 2026: the new offices (office-desk.ts) build on these tables. */
export async function officesReady(sql: Sql, userId: string) {
  await ensureOffices(sql, userId);
}

export async function ensureOffices(sql: Sql, userId: string) {
  if (setupDone()) return; // 22 Dec 2026: already done at this update (setup-all.server.ts)
  const { asOwner } = await import("@/lib/db");
  return asOwner(() => setUpOffices(sql, userId));
}
async function setUpOffices(sql: Sql, userId: string) {
  // Each church porch has its own offices (Stage 3b). The office's short key ("pastor") is only
  // unique within a church, so the old links that assumed one set of offices are removed.
  await sql`alter table office_threads drop constraint if exists office_threads_office_key_fkey`;
  await sql`alter table office_calendar drop constraint if exists office_calendar_office_key_fkey`;
  await porchTables(sql, { key: [["offices", "key"]] });
  await sql`alter table offices add column if not exists description text not null default ''`;
  await sql`alter table offices add column if not exists actions text[] not null default '{}'`;
  await sql`alter table offices add column if not exists removed_at timestamptz`;
  // Phaneroo (porch 1) has its 8 offices (seeded first, so the one-time step below finds them).
  // Other churches create their own (Stage 4b).
  // Existing offices are never overwritten, so renames and removals stay.
  // 10 Dec 2026: Phaneroo is retired on the live site, so this only runs where porch 1 exists (tests).
  for (const [index, office] of OFFICES.entries()) {
    await sql`
      insert into offices (porch_id, key, name, sort)
      select 1, ${office.key}, ${office.name}, ${index + 1} where exists (select 1 from porches where id = 1)
      on conflict (porch_id, key) do nothing
    `;
  }
  await sql`alter table office_threads add column if not exists status text not null default 'open'`;
  await sql`alter table office_threads add column if not exists room text not null default 'note'`;
  await sql`alter table office_threads drop constraint if exists office_threads_office_key_member_id_key`;
  await sql`
    update office_threads
    set office_key = 'pastor', room = 'thanks'
    where office_key = 'prayer'
  `;
  await sql`
    update office_threads
    set room = 'appoint'
    where office_key = 'pastor' and room = 'note'
  `;
  await sql`
    create table if not exists porch_flags (
      key text primary key
    )
  `;
  const moved = await sql<{ key: string }>`select key from porch_flags where key = 'appoint_to_chat'`;
  if (!moved.length) {
    await sql`
      update office_threads
      set room = 'chat'
      where office_key = 'pastor' and room = 'appoint'
    `;
    await sql`insert into porch_flags (key) values ('appoint_to_chat') on conflict (key) do nothing`;
  }
  await porchTables(sql, { tag: [["office_threads", "member_id"]], child: [["office_messages", "thread_id", "office_threads"]] });
  await sql`drop index if exists office_threads_member_room`;
  await sql`
    create unique index if not exists office_threads_porch_member_room
    on office_threads (porch_id, office_key, member_id, room)
  `;
  await sql`alter table office_messages add column if not exists official boolean not null default false`;
  // A closed door: the person's messages are held (they see "Not sent") until the head opens it.
  await sql`alter table office_messages add column if not exists held boolean not null default false`;
  // 12 Dec 2026: an office team's internal note on a request (office-desk.ts): never shown to the member.
  await sql`alter table office_messages add column if not exists internal boolean not null default false`;
  await sql`
    create table if not exists office_doors (
      office_key text not null,
      member_id text not null,
      closed_at timestamptz not null default now(),
      primary key (office_key, member_id)
    )
  `;
  await sql`
    create table if not exists office_calendar (
      office_key text primary key,
      body text not null default '',
      updated_at timestamptz not null default now()
    )
  `;
  await porchTables(sql, { key: [["office_doors", "office_key, member_id"], ["office_calendar", "office_key"]] });
  // Once: Phaneroo's offices get their actions and short descriptions, and their single
  // conversation ("note") becomes "Contact the office" (Stage 4b).
  const first = await sql<{ step: string }>`insert into porch_steps (step) values ('offices-actions-v1') on conflict do nothing returning step`;
  if (first.length) {
    await sql`update offices set actions = '{thanks,chat,appoint,calendar,account,official}' where key = 'pastor' and cardinality(actions) = 0`;
    await sql`update offices set actions = '{chat}' where key <> 'pastor' and cardinality(actions) = 0`;
    for (const [key, text] of Object.entries(PHANEROO_DESCRIPTIONS)) {
      await sql`update offices set description = ${text} where porch_id = 1 and key = ${key} and description = ''`;
    }
    await sql`update office_threads set room = 'chat' where room = 'note' and office_key <> 'pastor'`;
  }
  // The old "Prayer Requests" office (from the first database setup) was merged into the Office of
  // the Pastor's "Thank God with me" long ago. It used to be filtered out; now it is marked removed.
  const merged = await sql<{ step: string }>`insert into porch_steps (step) values ('offices-prayer-merged-v1') on conflict do nothing returning step`;
  if (merged.length) await sql`update offices set removed_at = now() where key = 'prayer' and removed_at is null`;
  // Office announcements (Stage 4b): one at a time per office, shown pinned at the top of My porch.
  await sql`
    create table if not exists office_announcements (
      id serial primary key,
      porch_id integer not null references porches(id),
      office_key text not null,
      author_id text not null,
      body text not null,
      created_at timestamptz not null default now(),
      removed_at timestamptz
    )
  `;
  // The database lock (row-level security) for the announcements table made here.
  const { lockTable } = await import("@/lib/porch/porch-foundation");
  await lockTable(sql, "office_announcements");
}

/** Phaneroo's offices, described as in design-reference/Offices.dc.html. */
const PHANEROO_DESCRIPTIONS: Record<string, string> = {
  pastor: "Prayer, appointments, contact the pastor",
  administrator: "Church records and general requests",
  communications: "Announcements and media",
  missions: "Outreach teams and reports",
  pastoral: "Care, visits and counselling",
  centre: "Your centre and its leaders",
};



async function founderFlag(sql: Sql, userId: string): Promise<boolean> {
  const me = await sql.query<{ is_founder: boolean }>(
    "select is_porch_admin($1) as is_founder",
    [userId],
  );
  return boolish(me[0]?.is_founder);
}













// ---------------------------------------------------------------------------------------------
// Stage 4b: each church makes its own offices. Only the porch's admins create, rename or remove
// them, choose the head (setOfficeHead) and choose what each office offers.

function parseActionList(value: unknown): OfficeAction[] {
  return parseActions(Array.isArray(value) ? value : []);
}

function parseOfficeForm(input: unknown) {
  const raw = asRecord(input);
  return {
    key: parseKey(raw.key),
    name: typeof raw.name === "string" ? capitalWords(clip(raw.name.trim(), 60)) : "",
    description: typeof raw.description === "string" ? clip(raw.description.trim(), 120) : "",
    actions: parseActionList(raw.actions),
  };
}



export const updateOffice = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseOfficeForm)
  .handler(async ({ context, data }) => {
    if (!data.key) return { ok: false as const, error: "That office is not here." };
    if (!data.name) return { ok: false as const, error: "Give the office a name." };
    if (!data.actions.length) return { ok: false as const, error: "Choose at least one thing the office offers." };
    const sql = await getSql();
    await ensureOffices(sql, context.userId);
    if (!(await founderFlag(sql, context.userId))) {
      noteAttempt(context.userId, "office-edit", "Tried to change an office.");
      return { ok: false as const, error: "Only an admin can change an office." };
    }
    const updated = await sql<{ key: string }>`
      update offices set name = ${data.name}, description = ${data.description}, actions = ${data.actions}
      where key = ${data.key} and porch_id = my_porch(${context.userId}) and removed_at is null
      returning key
    `;
    if (!updated.length) return { ok: false as const, error: "That office is not here." };
    return { ok: true as const };
  });

/** Removing keeps the office's old conversations in the database; it just stops showing. */
export const removeOffice = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: parseKey(asRecord(input).key) }))
  .handler(async ({ context, data }) => {
    if (!data.key) return { ok: false as const, error: "That office is not here." };
    const sql = await getSql();
    await ensureOffices(sql, context.userId);
    if (!(await founderFlag(sql, context.userId))) {
      noteAttempt(context.userId, "office-remove", "Tried to remove an office.");
      return { ok: false as const, error: "Only an admin can remove an office." };
    }
    const removed = await sql<{ key: string }>`
      update offices set removed_at = now()
      where key = ${data.key} and porch_id = my_porch(${context.userId}) and removed_at is null
      returning key
    `;
    if (!removed.length) return { ok: false as const, error: "That office is not here." };
    await sql`update office_announcements set removed_at = now() where office_key = ${data.key} and porch_id = my_porch(${context.userId}) and removed_at is null`;
    return { ok: true as const };
  });





export type OfficeChat = {
  officeKey: string;
  officeName: string;
  room: string;
  roomName: string;
  memberId: string;
  /** Who the conversation is with: the office (for a member) or the member (for the head). */
  title: string;
  lastBody: string;
  lastAt: string;
  status: PrayerStatus;
  /** True when the other side wrote last (the conversation is waiting for you). */
  waiting: boolean;
  asHead: boolean;
  /** 12 Dec 2026 (Part B): an office team's private chat (marked "Team"). */
  team?: boolean;
  /** Where the row opens (the new offices). */
  href?: string;
  /** Sent, Seen, Confirmed or Answered (the new offices). */
  deskStatus?: "sent" | "seen" | "confirmed" | "answered" | "";
};

/** Office conversations for the Chat list (Stage 4c): your own, and those sent to offices you head. */
export const myOfficeChats = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    // 12 Dec 2026 (Part B): my own requests and my office team chats (office-desk.ts).
    if (!shown("oldOffices")) {
      const sql = await getSql();
      const { deskChats } = await import("@/lib/porch/office-desk");
      return (await deskChats(sql, context.userId)).map((chat) => ({ ...chat, status: (chat.status === "confirmed" ? "received" : chat.status === "answered" ? "answered" : "open") as PrayerStatus, deskStatus: chat.status }));
    }
    const sql = await getSql();
    await ensureOffices(sql, context.userId);
    const rows = await sql.query<{
      office_key: string;
      office_name: string;
      room: string;
      member_id: string;
      member_name: string;
      head_user_id: string | null;
      status: string | null;
      last_body: string | null;
      last_author: string | null;
      last_at: string | null;
    }>(
      `select t.office_key, o.name as office_name, t.room, t.member_id, p.display_name as member_name, o.head_user_id, t.status,
              last.body as last_body, last.author_id as last_author,
              to_char(last.created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as last_at
       from office_threads t
       join offices o on o.key = t.office_key and o.porch_id = t.porch_id and o.removed_at is null
       join profiles p on p.user_id = t.member_id
       join lateral (
         select body, author_id, created_at from office_messages
         where thread_id = t.id and (not held or author_id = $1)
         order by created_at desc, id desc limit 1
       ) last on true
       where t.porch_id = my_porch($1) and (t.member_id = $1 or o.head_user_id = $1)
       order by last.created_at desc
       limit 40`,
      [context.userId],
    );
    return rows.map((row): OfficeChat => {
      const asHead = row.head_user_id === context.userId && row.member_id !== context.userId;
      return {
        officeKey: row.office_key,
        officeName: row.office_name,
        room: row.room,
        roomName: actionName(row.room, row.office_key, row.office_name),
        memberId: row.member_id,
        title: asHead ? row.member_name : row.office_name,
        lastBody: row.last_body ?? "",
        lastAt: row.last_at ?? "",
        status: parseStatus(row.status),
        waiting: Boolean(row.last_author) && row.last_author !== context.userId,
        asHead,
      };
    });
  });
