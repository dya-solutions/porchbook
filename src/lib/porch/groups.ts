import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { noteAttempt } from "@/lib/porch/guard.server";
import { touchProfile } from "@/lib/porch/api";
import type { Seed } from "@/lib/porch/model";
import { setupDone } from "@/lib/setup-state";


export type GroupMember = {
  userId: string;
  displayName: string;
  imageUrl: string | null;
  role: string;
  owner: boolean;
};

export type GroupNote = {
  id: number;
  authorId: string;
  authorName: string;
  authorImage: string | null;
  body: string;
  createdAt: string;
};

export type GroupPage = {
  id: number;
  name: string;
  owner: boolean;
  members: GroupMember[];
  others: GroupMember[];
  notes: GroupNote[];
};




function clip(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function asRecord(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object") return {};
  return input as Record<string, unknown>;
}

function num(value: unknown): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : 0;
}

function parseId(value: unknown): number | null {
  const n = num(value);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function yes(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "t" || value === "true";
}

function parseSeed(input: unknown): Seed {
  const raw = asRecord(input);
  const nested = asRecord(raw.seed);
  const source = nested.displayName || nested.email ? nested : raw;
  const emailRaw = typeof source.email === "string" ? source.email.trim().slice(0, 200) : "";
  return {
    displayName: typeof source.displayName === "string" ? clip(source.displayName, 60) : "",
    email: emailRaw.includes("@") ? emailRaw : null,
    imageUrl: null,
  };
}

export async function ensureGroups(sql: Sql) {
  if (setupDone()) return; // 22 Dec 2026: already done at this update (setup-all.server.ts)
  await sql`alter table groups add column if not exists purpose text not null default ''`;
  await sql`alter table groups add column if not exists category text not null default 'Bible Study'`;
  await sql`alter table groups add column if not exists privacy text not null default 'public'`;
  await sql`alter table groups add column if not exists join_mode text not null default 'open'`;
  await sql`alter table groups add column if not exists post_mode text not null default 'members'`;
  await sql`alter table groups add column if not exists rules text not null default ''`;
  await sql`alter table groups add column if not exists where_at text not null default ''`;
  await sql`alter table groups add column if not exists cover_url text not null default ''`;
  await sql`alter table group_members add column if not exists member_role text not null default 'member'`;
  await sql`alter table group_members add column if not exists status text not null default 'active'`;
  await sql`alter table group_notes add column if not exists kind text not null default 'discussion'`;
  await sql`alter table group_notes add column if not exists scripture text not null default ''`;
  await sql`alter table group_notes add column if not exists verse_text text not null default ''`;
  await sql`alter table group_notes add column if not exists pinned boolean not null default false`;
  await sql`alter table group_notes add column if not exists hidden boolean not null default false`;
  await sql`alter table group_notes add column if not exists locked boolean not null default false`;
  await sql`alter table group_notes add column if not exists answered boolean not null default false`;
  await sql`alter table group_notes add column if not exists helpful boolean not null default false`;
  await sql`alter table group_notes add column if not exists parent_id integer`;
  await sql`alter table group_notes add column if not exists event_when text not null default ''`;
  await sql`alter table group_notes add column if not exists event_place text not null default ''`;
  await sql`
    create table if not exists group_marks (
      note_id integer not null references group_notes (id) on delete cascade,
      user_id text not null,
      kind text not null,
      primary key (note_id, user_id, kind)
    )
  `;
  await sql`
    create table if not exists group_follows (
      group_id integer not null references groups (id) on delete cascade,
      user_id text not null references profiles (user_id) on delete cascade,
      primary key (group_id, user_id)
    )
  `;
  await sql`
    create table if not exists group_studies (
      id serial primary key,
      group_id integer not null references groups (id) on delete cascade,
      title text not null,
      detail text not null default '',
      passage text not null default '',
      days integer not null default 1,
      start_on date,
      created_at timestamptz not null default now()
    )
  `;
  await sql`
    create table if not exists group_study_done (
      study_id integer not null references group_studies (id) on delete cascade,
      user_id text not null,
      day_no integer not null,
      primary key (study_id, user_id, day_no)
    )
  `;
  await sql`
    create table if not exists group_reports (
      note_id integer not null references group_notes (id) on delete cascade,
      user_id text not null,
      created_at timestamptz not null default now(),
      primary key (note_id, user_id)
    )
  `;
}

async function membership(sql: Sql, groupId: number, userId: string) {
  await ensureGroups(sql);
  const rows = await sql<{ id: number; name: string; owner_id: string }>`
    select g.id, g.name, g.owner_id
    from groups g
    join group_members m on m.group_id = g.id and m.user_id = ${userId} and coalesce(m.status, 'active') = 'active'
    where g.id = ${groupId} and g.porch_id = my_porch(${userId})
  `;
  return rows[0] ?? null;
}




export const getGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input);
    return { id: parseId(raw.id), seed: parseSeed(raw) };
  })
  .handler(async ({ context, data }): Promise<GroupPage | null> => {
    if (!data.id) return null;
    const sql = await getSql();
    await touchProfile(sql, context.userId, data.seed);
    const group = await membership(sql, data.id, context.userId);
    if (!group) return null;
    const members = await sql<{
      user_id: string;
      display_name: string;
      image_url: string | null;
      role: string;
    }>`
      select p.user_id, p.display_name, p.image_url, p.role
      from group_members m
      join profiles p on p.user_id = m.user_id
      where m.group_id = ${data.id}
      order by lower(p.display_name)
    `;
    const others =
      group.owner_id === context.userId
        ? await sql<{
            user_id: string;
            display_name: string;
            image_url: string | null;
            role: string;
          }>`
            select p.user_id, p.display_name, p.image_url, p.role
            from profiles p
            where p.user_id <> ${context.userId}
              and same_porch(p.user_id, ${context.userId})
              and p.user_id not in (select user_id from group_members where group_id = ${data.id})
            order by lower(p.display_name)
          `
        : [];
    const notes = await sql<{
      id: number;
      author_id: string;
      author_name: string;
      author_image: string | null;
      body: string;
      created_at: string;
    }>`
      select n.id, n.author_id, p.display_name as author_name, p.image_url as author_image, n.body,
             to_char(n.created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at
      from group_notes n
      join profiles p on p.user_id = n.author_id
      where n.group_id = ${data.id}
      order by n.created_at desc
      limit 80
    `;
    const mapMember = (row: { user_id: string; display_name: string; image_url: string | null; role: string }) => ({
      userId: row.user_id,
      displayName: row.display_name,
      imageUrl: row.image_url,
      role: row.role ?? "",
      owner: row.user_id === group.owner_id,
    });
    return {
      id: num(group.id),
      name: group.name,
      owner: group.owner_id === context.userId,
      members: members.map(mapMember),
      others: others.map(mapMember),
      notes: notes.reverse().map((row) => ({
        id: num(row.id),
        authorId: row.author_id,
        authorName: row.author_name,
        authorImage: row.author_image,
        body: row.body,
        createdAt: row.created_at,
      })),
    };
  });



export const addGroupNote = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input);
    return {
      groupId: parseId(raw.groupId),
      body: typeof raw.body === "string" ? clip(raw.body, 800) : "",
      seed: parseSeed(raw),
    };
  })
  .handler(async ({ context, data }) => {
    if (!data.groupId || !data.body) return { ok: false as const, error: "Write something first." };
    const sql = await getSql();
    await touchProfile(sql, context.userId, data.seed);
    const group = await membership(sql, data.groupId, context.userId);
    if (!group) {
      noteAttempt(context.userId, "group-note", "Tried to write in a group they are not in.");
      return { ok: false as const, error: "That group isn't yours." };
    }
    await sql`
      insert into group_notes (group_id, author_id, body)
      values (${data.groupId}, ${context.userId}, ${data.body})
    `;
    const members = await sql<{ user_id: string }>`
      select user_id from group_members where group_id = ${data.groupId} and user_id <> ${context.userId}
    `;
    const people = await sql<{ display_name: string }>`
      select display_name from profiles where user_id = ${context.userId}
    `;
    const name = people[0]?.display_name?.trim() || "Someone";
    const { notifyPeople } = await import("@/lib/porch/push.server");
    await notifyPeople(
      sql,
      members.map((member) => member.user_id),
      group.name,
      `${name} wrote in ${group.name}`,
      `/groups/${data.groupId}`,
    );
    return { ok: true as const };
  });



























export const groupsOnPassage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input);
    return { scripture: typeof raw.scripture === "string" ? clip(raw.scripture, 40) : "" };
  })
  .handler(async ({ context, data }) => {
    if (!data.scripture) return { groups: [] as { id: number; name: string; members: number; posts: number }[] };
    const sql = await getSql();
    await ensureGroups(sql);
    const like = `${data.scripture}%`;
    const rows = await sql<{ id: number; name: string; members: string; posts: string }>`
      select g.id, g.name,
             (select count(*)::text from group_members m where m.group_id = g.id and coalesce(m.status, 'active') = 'active') as members,
             (select count(*)::text from group_notes n where n.group_id = g.id and n.scripture ilike ${like} and n.hidden = false) as posts
      from groups g
      where g.kind = 'personal' and g.privacy = 'public' and g.porch_id = my_porch(${context.userId})
        and exists (select 1 from group_notes n where n.group_id = g.id and n.scripture ilike ${like} and n.hidden = false)
      order by posts desc
      limit 8
    `;
    return {
      groups: rows.map((row) => ({ id: num(row.id), name: row.name, members: Number(row.members) || 0, posts: Number(row.posts) || 0 })),
      you: context.userId,
    };
  });

// ---- Leaders' groups (Oct 2026): only Leaders (and an admin) start a group; the leader adds the people
// under him; a member can leave or be removed. Nothing else happens inside a group for now; older notes and
// studies stay stored but are no longer shown.

export async function ensureLeaders(sql: Sql) {
  if (setupDone()) return; // 22 Dec 2026: already done at this update (setup-all.server.ts)
  await ensureGroups(sql);
  await sql`alter table profiles add column if not exists is_leader boolean not null default false`;
  await sql`create table if not exists porch_once (key text primary key, done_at timestamptz not null default now())`;
  // Once: everyone who had already opened a group becomes a Leader.
  const first = await sql<{ key: string }>`insert into porch_once (key) values ('leaders-from-groups') on conflict do nothing returning key`;
  if (first.length) {
    await sql`update profiles set is_leader = true where user_id in (select owner_id from groups where kind = 'personal')`;
  }
}

async function leaderFlags(sql: Sql, userId: string) {
  const rows = await sql<{ is_founder: unknown; is_leader: unknown }>`select is_porch_admin(user_id) as is_founder, is_leader from profiles where user_id = ${userId}`;
  const founder = yes(rows[0]?.is_founder);
  return { founder, leader: founder || yes(rows[0]?.is_leader) };
}

export type PlainGroup = { id: number; name: string; purpose: string; ownerId: string; ownerName: string; members: number };
export type PlainMember = { userId: string; displayName: string; imageUrl: string | null; leader: boolean };

/**
 * The groups you lead or are in (a Lead admin sees all of their church's), and whether you may start one.
 * `chat: true` (the Chat list, 18 Dec 2026): only the groups you lead or are in, for everyone, the
 * platform owner and Lead admins included: Chat never lists a group you can't open.
 */
export const myGroups = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ ...parseSeed(input), chat: asRecord(input).chat === true }))
  .handler(async ({ context, data: seed }) => {
    const sql = await getSql();
    await touchProfile(sql, context.userId, seed);
    await ensureLeaders(sql);
    const me = await leaderFlags(sql, context.userId);
    const rows = await sql.query<{ id: number; name: string; purpose: string | null; owner_id: string; owner_name: string; members: string }>(
      `select g.id, g.name, g.purpose, g.owner_id, p.display_name as owner_name,
              (select count(*)::text from group_members m where m.group_id = g.id and coalesce(m.status, 'active') = 'active') as members
       from groups g
       join profiles p on p.user_id = g.owner_id
       where g.kind = 'personal'
         and g.porch_id = my_porch($1)
         and ($2::boolean or g.owner_id = $1 or exists (
           select 1 from group_members m where m.group_id = g.id and m.user_id = $1 and coalesce(m.status, 'active') = 'active'))
       order by g.created_at desc`,
      [context.userId, me.founder && !seed.chat],
    );
    const groups: PlainGroup[] = rows.map((row) => ({
      id: num(row.id),
      name: row.name,
      purpose: row.purpose ?? "",
      ownerId: row.owner_id,
      ownerName: row.owner_name,
      members: Number(row.members) || 0,
    }));
    return { groups, canStart: me.leader, founder: me.founder };
  });

/** A leader starts a group. */
export const startGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input);
    return {
      name: typeof raw.name === "string" ? clip(raw.name, 40) : "",
      purpose: typeof raw.purpose === "string" ? clip(raw.purpose, 280) : "",
      seed: parseSeed(raw),
    };
  })
  .handler(async ({ context, data }) => {
    if (!data.name) return { ok: false as const, error: "Name the group." };
    if (!data.purpose) return { ok: false as const, error: "Write a brief purpose." };
    const sql = await getSql();
    await touchProfile(sql, context.userId, data.seed);
    await ensureLeaders(sql);
    if (!(await leaderFlags(sql, context.userId)).leader) {
      noteAttempt(context.userId, "group-start", "Tried to start a group without being a leader.");
      return { ok: false as const, error: "Only leaders can start a group." };
    }
    const rows = await sql<{ id: number }>`
      insert into groups (name, owner_id, purpose, privacy, join_mode, post_mode)
      values (${data.name}, ${context.userId}, ${data.purpose}, 'private', 'approval', 'admin')
      returning id
    `;
    const id = num(rows[0]?.id);
    await sql`insert into group_members (group_id, user_id, member_role, status) values (${id}, ${context.userId}, 'owner', 'active')`;
    return { ok: true as const, id };
  });

/** Inside a group: its leader and members. */
export const openPlainGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input);
    return { id: parseId(raw.id), seed: parseSeed(raw) };
  })
  .handler(async ({ context, data }) => {
    if (!data.id) return { ok: false as const, error: "That group is not here." };
    const sql = await getSql();
    await touchProfile(sql, context.userId, data.seed);
    await ensureLeaders(sql);
    const me = await leaderFlags(sql, context.userId);
    const groups = await sql<{ id: number; name: string; purpose: string | null; owner_id: string; owner_name: string }>`
      select g.id, g.name, g.purpose, g.owner_id, p.display_name as owner_name
      from groups g join profiles p on p.user_id = g.owner_id
      where g.id = ${data.id} and g.kind = 'personal' and g.porch_id = my_porch(${context.userId})
    `;
    const group = groups[0];
    if (!group) return { ok: false as const, error: "That group is not here." };
    const rows = await sql<{ user_id: string; display_name: string; image_url: string | null }>`
      select p.user_id, p.display_name, p.image_url
      from group_members m join profiles p on p.user_id = m.user_id
      where m.group_id = ${data.id} and coalesce(m.status, 'active') = 'active'
      order by (m.user_id = ${group.owner_id}) desc, lower(p.display_name)
    `;
    const isMember = rows.some((row) => row.user_id === context.userId);
    if (!isMember && !me.founder) {
      noteAttempt(context.userId, "group-open", "Tried to open a group they are not in.");
      return { ok: false as const, error: "Your leader adds you to a group." };
    }
    const members: PlainMember[] = rows.map((row) => ({
      userId: row.user_id,
      displayName: row.display_name,
      imageUrl: row.image_url,
      leader: row.user_id === group.owner_id,
    }));
    return {
      ok: true as const,
      group: { id: num(group.id), name: group.name, purpose: group.purpose ?? "", ownerId: group.owner_id, ownerName: group.owner_name },
      members,
      canManage: group.owner_id === context.userId || me.founder,
      isMember,
    };
  });

/** The leader (or an admin) adds someone to the group. */
export const addToGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input);
    return { groupId: parseId(raw.groupId), userId: typeof raw.userId === "string" ? raw.userId : "" };
  })
  .handler(async ({ context, data }) => {
    if (!data.groupId || !data.userId) return { ok: false as const, error: "Pick someone." };
    const sql = await getSql();
    await ensureLeaders(sql);
    const me = await leaderFlags(sql, context.userId);
    const group = await sql<{ owner_id: string }>`select owner_id from groups where id = ${data.groupId} and kind = 'personal' and porch_id = my_porch(${context.userId})`;
    if (!group[0] || (group[0].owner_id !== context.userId && !me.founder)) {
      noteAttempt(context.userId, "group-add", "Tried to add someone to a group they don't lead.");
      return { ok: false as const, error: "Only the group's leader can add people." };
    }
    const found = await sql<{ user_id: string }>`select user_id from profiles where user_id = ${data.userId} and same_porch(user_id, ${context.userId})`;
    if (!found.length) return { ok: false as const, error: "That person hasn't joined Porchbook." };
    await sql`
      insert into group_members (group_id, user_id, member_role, status) values (${data.groupId}, ${data.userId}, 'member', 'active')
      on conflict (group_id, user_id) do update set status = 'active'
    `;
    return { ok: true as const };
  });

/** Leave a group yourself, or (the leader or an admin) remove someone. The leader stays with the group. */
export const removeFromGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input);
    return { groupId: parseId(raw.groupId), userId: typeof raw.userId === "string" ? raw.userId : "" };
  })
  .handler(async ({ context, data }) => {
    if (!data.groupId) return { ok: false as const, error: "Missing group." };
    const target = data.userId || context.userId;
    const sql = await getSql();
    await ensureLeaders(sql);
    const me = await leaderFlags(sql, context.userId);
    const group = await sql<{ owner_id: string }>`select owner_id from groups where id = ${data.groupId} and kind = 'personal' and porch_id = my_porch(${context.userId})`;
    if (!group[0]) return { ok: false as const, error: "That group is not here." };
    if (target === group[0].owner_id) return { ok: false as const, error: "The leader stays with the group." };
    if (target !== context.userId && group[0].owner_id !== context.userId && !me.founder) {
      noteAttempt(context.userId, "group-remove", "Tried to remove someone from a group they don't lead.");
      return { ok: false as const, error: "Only the group's leader can remove people." };
    }
    await sql`delete from group_members where group_id = ${data.groupId} and user_id = ${target}`;
    await sql`delete from call_peers where group_id = ${data.groupId} and user_id = ${target}`;
    return { ok: true as const };
  });

/** The admin: who are the Leaders, and marking or unmarking one. */
export const listLeaders = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await ensureLeaders(sql);
    const me = await leaderFlags(sql, context.userId);
    if (!me.founder) return { ok: false as const, leaderIds: [] as string[] };
    const rows = await sql<{ user_id: string }>`select user_id from profiles where is_leader = true and in_porch(user_id, my_porch(${context.userId}))`;
    return { ok: true as const, leaderIds: rows.map((row) => row.user_id) };
  });

export const setLeader = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input);
    return { userId: typeof raw.userId === "string" ? raw.userId : "", on: raw.on === true };
  })
  .handler(async ({ context, data }) => {
    if (!data.userId) return { ok: false as const, error: "Pick someone." };
    const sql = await getSql();
    await ensureLeaders(sql);
    if (!(await leaderFlags(sql, context.userId)).founder) {
      noteAttempt(context.userId, "set-leader", "Tried to mark a leader.");
      return { ok: false as const, error: "Only an admin can mark leaders." };
    }
    await sql`update profiles set is_leader = ${data.on} where user_id = ${data.userId} and same_porch(user_id, ${context.userId})`;
    return { ok: true as const };
  });

// ---- Accountability: a leader accounts for what happens in their group. Only that group's
// leader and an admin (developer) see it; members never do.

export type GroupAccount = { id: number; happenedOn: string; attended: number | null; body: string; needs: string; authorId: string; authorName: string; createdAt: string };

export async function ensureAccounts(sql: Sql) {
  if (setupDone()) return; // 22 Dec 2026: already done at this update (setup-all.server.ts)
  await sql`create table if not exists group_accounts (
    id bigserial primary key, group_id bigint not null, author_id text not null, happened_on date not null,
    attended integer, body text not null, needs text not null default '', created_at timestamptz not null default now()
  )`;
}

/** The group's leader, or an admin: the only ones who see and write its accounts. */
async function accountGate(sql: Sql, userId: string, groupId: number | null) {
  if (!groupId) return null;
  const rows = await sql<{ owner_id: string }>`select owner_id from groups where id = ${groupId} and kind = 'personal' and porch_id = my_porch(${userId})`;
  if (!rows[0]) return null;
  const me = await leaderFlags(sql, userId);
  return rows[0].owner_id === userId || me.founder ? { founder: me.founder } : null;
}

export const listGroupAccounts = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ groupId: parseId(asRecord(input).groupId) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensureAccounts(sql);
    const gate = await accountGate(sql, context.userId, data.groupId);
    if (!gate) return { ok: false as const, error: "Only the group's leader can see its accountability." };
    const rows = await sql<{ id: number; happened_on: string; attended: number | null; body: string; needs: string; author_id: string; author_name: string | null; created_at: string }>`
      select a.id, to_char(a.happened_on, 'YYYY-MM-DD') as happened_on, a.attended, a.body, a.needs, a.author_id, p.display_name as author_name,
             to_char(a.created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at
      from group_accounts a left join profiles p on p.user_id = a.author_id
      where a.group_id = ${data.groupId}
      order by a.happened_on desc, a.id desc
      limit 200
    `;
    const accounts: GroupAccount[] = rows.map((row) => ({
      id: num(row.id),
      happenedOn: row.happened_on,
      attended: row.attended === null || row.attended === undefined ? null : num(row.attended),
      body: row.body,
      needs: row.needs ?? "",
      authorId: row.author_id,
      authorName: row.author_name ?? "",
      createdAt: row.created_at,
    }));
    return { ok: true as const, accounts, founder: gate.founder };
  });

export const addGroupAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input);
    const day = typeof raw.happenedOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.happenedOn) ? raw.happenedOn : "";
    const attended = raw.attended === null || raw.attended === "" || raw.attended === undefined ? null : Math.max(0, Math.min(100000, Math.round(Number(raw.attended)) || 0));
    return {
      groupId: parseId(raw.groupId),
      happenedOn: day,
      attended,
      body: typeof raw.body === "string" ? clip(raw.body.trim(), 20000) : "",
      needs: typeof raw.needs === "string" ? clip(raw.needs.trim(), 2000) : "",
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensureAccounts(sql);
    const gate = await accountGate(sql, context.userId, data.groupId);
    if (!gate) {
      noteAttempt(context.userId, "group-account", "Tried to write a group's accountability.");
      return { ok: false as const, error: "Only the group's leader can account for it." };
    }
    if (!data.happenedOn) return { ok: false as const, error: "Which day?" };
    if (!data.body) return { ok: false as const, error: "Write the activity." };
    await sql`
      insert into group_accounts (group_id, author_id, happened_on, attended, body, needs)
      values (${data.groupId}, ${context.userId}, ${data.happenedOn}, ${data.attended}, ${data.body}, ${data.needs})
    `;
    return { ok: true as const };
  });

/** Take back an account: its writer, or an admin. */
export const removeGroupAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input);
    return { groupId: parseId(raw.groupId), id: parseId(raw.id) };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensureAccounts(sql);
    const gate = await accountGate(sql, context.userId, data.groupId);
    if (!gate || !data.id) return { ok: false as const, error: "You can't remove that." };
    const gone = gate.founder
      ? await sql`delete from group_accounts where id = ${data.id} and group_id = ${data.groupId} returning id`
      : await sql`delete from group_accounts where id = ${data.id} and group_id = ${data.groupId} and author_id = ${context.userId} returning id`;
    return gone.length ? { ok: true as const } : { ok: false as const, error: "You can't remove that." };
  });
