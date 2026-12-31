// 31 Dec 2026 (JT): Connections, contacting Porchbook members outside your own church (rules in
// connections.server.ts). Every function checks, on the server, that both people may use Connections.
// What one person learns about another: username, church and (if shared) full name. Never their
// phone, city, photo, posts, offices, members, groups or Market.
import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { MESSAGE_MAX, NOTE_MAX, PENDING_MAX, REPORT_REASONS, REQUESTS_PER_DAY, WHY_WORDS, pair, type Allow, type ReportReason, type Why } from "@/lib/porch/connect-words";
import type { Standing } from "@/lib/porch/connections.server";

// The rules themselves are loaded on the server only.
const rules = () => import("@/lib/porch/connections.server");
const ensureConnections = async (sql: Sql) => (await rules()).ensureConnections(sql);
const standing = async (sql: Sql, userId: string) => (await rules()).standing(sql, userId);
const byUsername = async (sql: Sql, username: string) => (await rules()).byUsername(sql, username);
const requestBlocker = async (sql: Sql, from: string, to: string) => (await rules()).requestBlocker(sql, from, to);

const rec = (input: unknown): Record<string, unknown> => (input && typeof input === "object" ? (input as Record<string, unknown>) : {});
const yes = (value: unknown) => value === true || value === "t" || value === "true" || value === 1;
const words = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b-\u001f]/g, "").replace(/\r\n?/g, "\n").trim().slice(0, max) : "";
const name = (value: unknown) => (typeof value === "string" ? value.replace(/^@/, "").trim().slice(0, 40) : "");
const failed = (error: string) => ({ ok: false as const, error });
const ISO = `'YYYY-MM-DD"T"HH24:MI:SS"Z"'`;

async function open() {
  const sql = await getSql();
  await ensureConnections(sql);
  return sql;
}

/** "" when this person may use Connections, else the words to show. */
async function mayUse(sql: Sql, userId: string): Promise<{ me: Standing; why: string }> {
  const me = await standing(sql, userId);
  return { me, why: me.why ? WHY_WORDS[me.why] : "" };
}

// ---------------- Types the screens use ----------------

export type Relation = "none" | "connected" | "sent" | "asked" | "blocked";

export type ConnectionRow = {
  username: string;
  name: string;
  church: string;
  /** false: one of the two can't use Connections now (left their church, …): "Unavailable for now". */
  available: boolean;
  lastBody: string;
  lastAt: string;
  lastMine: boolean;
  unread: number;
};

export type RequestRow = { username: string; name: string; church: string; note: string; at: string };

export type ConnectHome = {
  why: Why;
  whyWords: string;
  username: string;
  church: string;
  settings: { allow: Allow; shareName: boolean; video: boolean; bornSet: boolean; minor: boolean };
  warned: string;
  connections: ConnectionRow[];
  incoming: RequestRow[];
  outgoing: RequestRow[];
  blocked: { username: string; church: string }[];
};

// ---------------- Lists ----------------

async function connectionRows(sql: Sql, userId: string): Promise<ConnectionRow[]> {
  const rows = await sql.query<{
    other: string;
    username: string | null;
    name: string;
    church: string | null;
    available: unknown;
    last_body: string | null;
    last_at: string | null;
    last_author: string | null;
    unread: number;
  }>(
    `select o.other, p.username, connect_name($1, o.other) as name, c.name as church,
            (connect_able($1) and connect_able(o.other)) as available,
            lm.body as last_body, to_char(lm.created_at at time zone 'utc', ${ISO}) as last_at, lm.author_id as last_author,
            (select count(*)::int from connect_messages m
              where m.low_id = least($1, o.other) and m.high_id = greatest($1, o.other) and m.author_id = o.other
                and m.created_at > coalesce((select read_at from connect_reads r where r.user_id = $1 and r.other_id = o.other), '1970-01-01')) as unread
       from (select case when low_id = $1 then high_id else low_id end as other, created_at from connections where low_id = $1 or high_id = $1) o
       join profiles p on p.user_id = o.other
       left join porches c on c.id = church_of(o.other)
       left join lateral (
         select body, created_at, author_id from connect_messages m
          where m.low_id = least($1, o.other) and m.high_id = greatest($1, o.other)
          order by m.id desc limit 1
       ) lm on true
      order by coalesce(lm.created_at, o.created_at) desc`,
    [userId],
  );
  return rows.map((row) => ({
    username: row.username ?? "",
    name: row.name,
    church: yes(row.available) ? (row.church ?? "") : "",
    available: yes(row.available),
    lastBody: yes(row.available) ? (row.last_body ?? "").replace(/\s+/g, " ").slice(0, 80) : "Unavailable for now",
    lastAt: row.last_at ?? "",
    lastMine: row.last_author === userId,
    unread: yes(row.available) ? Number(row.unread ?? 0) : 0,
  }));
}

export const connectHome = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ConnectHome> => {
    const sql = await open();
    const { me, why } = await mayUse(sql, context.userId);
    const base: ConnectHome = {
      why: me.why,
      whyWords: why,
      username: me.username,
      church: me.church,
      settings: { allow: me.allow, shareName: me.shareName, video: me.video, bornSet: me.bornSet, minor: me.why === "minor" },
      warned: me.warned,
      connections: [],
      incoming: [],
      outgoing: [],
      blocked: [],
    };
    const blocked = await sql.query<{ username: string | null; church: string | null }>(
      `select p.username, c.name as church from connect_blocks b join profiles p on p.user_id = b.blocked_id
         left join porches c on c.id = church_of(b.blocked_id)
        where b.blocker_id = $1 order by b.created_at desc`,
      [context.userId],
    );
    base.blocked = blocked.map((row) => ({ username: row.username ?? "", church: row.church ?? "" }));
    // Paused (no church, …): nothing else until they can use Connections again.
    if (me.why) return base;
    base.connections = await connectionRows(sql, context.userId);
    const incoming = await sql.query<{ username: string | null; name: string; church: string | null; note: string; at: string }>(
      `select p.username, connect_name($1, r.from_id) as name, c.name as church, r.note, to_char(r.created_at at time zone 'utc', ${ISO}) as at
         from connect_requests r join profiles p on p.user_id = r.from_id left join porches c on c.id = church_of(r.from_id)
        where r.to_id = $1 and r.status = 'pending' and connect_able(r.from_id) and not connect_blocked($1, r.from_id)
        order by r.created_at desc`,
      [context.userId],
    );
    base.incoming = incoming.map((row) => ({ username: row.username ?? "", name: row.name, church: row.church ?? "", note: row.note, at: row.at }));
    // What I sent and nobody has turned into a connection yet. Declined ones still say "Request sent".
    const outgoing = await sql.query<{ username: string | null; name: string; church: string | null; note: string; at: string }>(
      `select p.username, connect_name($1, r.to_id) as name, c.name as church, r.note, to_char(r.created_at at time zone 'utc', ${ISO}) as at
         from connect_requests r join profiles p on p.user_id = r.to_id left join porches c on c.id = church_of(r.to_id)
        where r.from_id = $1 and r.status in ('pending', 'declined')
        order by r.created_at desc`,
      [context.userId],
    );
    base.outgoing = outgoing.map((row) => ({ username: row.username ?? "", name: row.name, church: row.church ?? "", note: row.note, at: row.at }));
    return base;
  });

/** For the Chat tab's count: unread messages from connections and requests waiting for me. */
export async function connectWaiting(sql: Sql, userId: string): Promise<number> {
  await ensureConnections(sql);
  const rows = await sql.query<{ n: number }>(
    `select case when not connect_able($1) then 0 else
       (select count(*)::int from connect_messages m
          join connections k on k.low_id = m.low_id and k.high_id = m.high_id
         where (m.low_id = $1 or m.high_id = $1) and m.author_id <> $1 and connect_able(m.author_id)
           and m.created_at > coalesce((select read_at from connect_reads r where r.user_id = $1 and r.other_id = m.author_id), '1970-01-01'))
       + (select count(*)::int from connect_requests r
           where r.to_id = $1 and r.status = 'pending' and connect_able(r.from_id) and not connect_blocked($1, r.from_id))
     end as n`,
    [userId],
  );
  return Number(rows[0]?.n ?? 0);
}

// ---------------- Finding people ----------------

export type FoundPerson = { username: string; church: string; relation: Relation; takes: string };

async function relationOf(sql: Sql, me: string, other: string): Promise<Relation> {
  const rows = await sql.query<{ linked: unknown; sent: unknown; asked: unknown; blocked: unknown }>(
    `select connected($1, $2) as linked,
            exists (select 1 from connect_requests where from_id = $1 and to_id = $2 and status in ('pending', 'declined')) as sent,
            exists (select 1 from connect_requests where from_id = $2 and to_id = $1 and status = 'pending') as asked,
            exists (select 1 from connect_blocks where blocker_id = $1 and blocked_id = $2) as blocked`,
    [me, other],
  );
  const row = rows[0];
  if (yes(row?.blocked)) return "blocked";
  if (yes(row?.linked)) return "connected";
  if (yes(row?.asked)) return "asked";
  if (yes(row?.sent)) return "sent";
  return "none";
}

/** Search by username. Only people who may use Connections, outside my church, not blocked either way. */
export const findPeople = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ q: name(rec(input).q).toLowerCase().replace(/[^a-z0-9._-]/g, "") }))
  .handler(async ({ context, data }) => {
    const sql = await open();
    const { why } = await mayUse(sql, context.userId);
    if (why) return { ok: false as const, error: why, people: [] as FoundPerson[] };
    if (data.q.length < 2) return { ok: true as const, people: [] as FoundPerson[] };
    const rows = await sql.query<{ user_id: string; username: string; church: string | null }>(
      `select p.user_id, p.username, c.name as church
         from profiles p
         left join porches c on c.id = church_of(p.user_id)
         left join connect_settings s on s.user_id = p.user_id
        where lower(p.username) like $2 || '%' and p.user_id <> $1
          and connect_able(p.user_id) and not coalesce(s.hidden, false)
          and church_of(p.user_id) is distinct from church_of($1)
          and not connect_blocked($1, p.user_id)
        order by length(p.username), lower(p.username)
        limit 20`,
      [context.userId, data.q],
    );
    const people: FoundPerson[] = [];
    for (const row of rows) {
      const relation = await relationOf(sql, context.userId, row.user_id);
      const takes = relation === "none" ? await requestBlocker(sql, context.userId, row.user_id) : "";
      people.push({ username: row.username, church: row.church ?? "", relation, takes });
    }
    return { ok: true as const, people };
  });

// ---------------- One person (their card, and the conversation once connected) ----------------

export type ConnectMessage = { id: number; mine: boolean; body: string; at: string };

export type PersonCard =
  | { found: false; why: string; whyCode: Why }
  | {
      found: true;
      username: string;
      name: string;
      church: string;
      sameChurch: boolean;
      relation: Relation;
      /** "" when a request can be sent now, else why not. */
      takes: string;
      note: string;
      available: boolean;
      messages: ConnectMessage[];
      canCall: boolean;
      canVideo: boolean;
      callWhy: string;
      userId: string;
    };

export const personCard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ username: name(rec(input).username) }))
  .handler(async ({ context, data }): Promise<PersonCard> => {
    const sql = await open();
    const { me, why } = await mayUse(sql, context.userId);
    if (why) return { found: false, why, whyCode: me.why };
    const other = await byUsername(sql, data.username);
    const nobody: PersonCard = { found: false, why: "Nobody with that username can be reached in Connections.", whyCode: "" };
    if (!other || other === context.userId) return nobody;
    const relation = await relationOf(sql, context.userId, other);
    const info = await sql.query<{ username: string; name: string; church: string | null; same: unknown; able: unknown; hidden: unknown }>(
      `select p.username, connect_name($1, p.user_id) as name, c.name as church, (church_of($1) = church_of(p.user_id)) as same,
              connect_able(p.user_id) as able, coalesce(s.hidden, false) as hidden
         from profiles p left join porches c on c.id = church_of(p.user_id) left join connect_settings s on s.user_id = p.user_id
        where p.user_id = $2`,
      [context.userId, other],
    );
    const row = info[0];
    if (!row) return nobody;
    const blockedThem = relation === "blocked";
    const blockedMe = !blockedThem && yes((await sql.query<{ b: unknown }>("select connect_blocked($1, $2) as b", [context.userId, other]))[0]?.b);
    // Someone who blocked me, or can't use Connections and isn't my connection, isn't found at all.
    if (blockedMe || (!yes(row.able) && relation !== "connected" && !blockedThem)) return nobody;
    const available = yes(row.able);
    const same = yes(row.same);
    const takes = relation === "none" && !same ? await requestBlocker(sql, context.userId, other) : "";
    let messages: ConnectMessage[] = [];
    let canCall = false;
    let canVideo = false;
    let callWhy = "";
    if (relation === "connected" && available) {
      const [low, high] = pair(context.userId, other);
      const rows = await sql.query<{ id: number; author_id: string; body: string; at: string }>(
        `select id, author_id, body, to_char(created_at at time zone 'utc', ${ISO}) as at
           from connect_messages where low_id = $1 and high_id = $2 order by id desc limit 200`,
        [low, high],
      );
      messages = rows.reverse().map((m) => ({ id: Number(m.id), mine: m.author_id === context.userId, body: m.body, at: m.at }));
      await sql.query(
        `insert into connect_reads (user_id, other_id, read_at) values ($1, $2, now())
         on conflict (user_id, other_id) do update set read_at = now()`,
        [context.userId, other],
      );
      const calls = await sql.query<{ voice: unknown; video: unknown }>(
        "select connect_may_call($1, $2, false) as voice, connect_may_call($1, $2, true) as video",
        [context.userId, other],
      );
      canCall = yes(calls[0]?.voice);
      canVideo = yes(calls[0]?.video);
      callWhy = canCall ? (canVideo ? "" : "Video calls are switched off for this connection.") : "Calls open once you've both sent a message.";
    }
    const note =
      relation === "asked"
        ? ((await sql.query<{ note: string }>("select note from connect_requests where from_id = $1 and to_id = $2 and status = 'pending' order by id desc limit 1", [other, context.userId]))[0]?.note ?? "")
        : "";
    return {
      found: true,
      username: row.username,
      name: row.name,
      church: available ? (row.church ?? "") : "",
      sameChurch: same,
      relation,
      takes,
      note,
      available,
      messages,
      canCall,
      canVideo,
      callWhy,
      // Only for the call buttons (calls are by account), and only once connected.
      userId: relation === "connected" && available ? other : "",
    };
  });

// ---------------- Requests ----------------

/** Find the other person, after checking I may use Connections. */
async function counterpart(sql: Sql, userId: string, username: string) {
  const { why } = await mayUse(sql, userId);
  if (why) return { error: why, other: "" };
  const other = await byUsername(sql, username);
  if (!other || other === userId) return { error: "Nobody with that username can be reached in Connections.", other: "" };
  return { error: "", other };
}

export const sendRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ username: name(rec(input).username), note: words(rec(input).note, NOTE_MAX) }))
  .handler(async ({ context, data }) => {
    const sql = await open();
    const { error, other } = await counterpart(sql, context.userId, data.username);
    if (error) return failed(error);
    const relation = await relationOf(sql, context.userId, other);
    if (relation === "sent") return { ok: true as const, said: "Request sent" };
    if (relation === "asked") return failed("They've already asked to connect with you: answer their request.");
    if (relation === "blocked") return failed("You've blocked this person. Unblock them first (Connections → Privacy).");
    const blocker = await requestBlocker(sql, context.userId, other);
    if (blocker) return failed(blocker);
    const counts = await sql.query<{ today: number; waiting: number }>(
      `select (select count(*)::int from connect_requests where from_id = $1 and created_at > now() - interval '1 day') as today,
              (select count(*)::int from connect_requests where from_id = $1 and status = 'pending') as waiting`,
      [context.userId],
    );
    if (Number(counts[0]?.today ?? 0) >= REQUESTS_PER_DAY) return failed(`You can send ${REQUESTS_PER_DAY} requests a day. Try again tomorrow.`);
    if (Number(counts[0]?.waiting ?? 0) >= PENDING_MAX)
      return failed(`You have ${PENDING_MAX} requests waiting for an answer. Wait for an answer, or cancel one.`);
    await sql.query("insert into connect_requests (from_id, to_id, note) values ($1, $2, $3)", [context.userId, other, data.note]);
    const { notifyConnect } = await import("@/lib/porch/push.server");
    await notifyConnect(sql, other, context.userId, "request");
    return { ok: true as const, said: "Request sent" };
  });

export const cancelRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ username: name(rec(input).username) }))
  .handler(async ({ context, data }) => {
    const sql = await open();
    const other = await byUsername(sql, data.username);
    if (!other) return failed("That request isn't here.");
    await sql.query(
      "update connect_requests set status = 'cancelled', answered_at = coalesce(answered_at, now()) where from_id = $1 and to_id = $2 and status in ('pending', 'declined')",
      [context.userId, other],
    );
    return { ok: true as const };
  });

async function blockNow(sql: Sql, me: string, other: string) {
  const [low, high] = pair(me, other);
  await sql.query("insert into connect_blocks (blocker_id, blocked_id) values ($1, $2) on conflict do nothing", [me, other]);
  await sql.query("delete from connections where low_id = $1 and high_id = $2", [low, high]);
  await sql.query("delete from connect_messages where low_id = $1 and high_id = $2", [low, high]);
  await sql.query("delete from connect_reads where (user_id = $1 and other_id = $2) or (user_id = $2 and other_id = $1)", [me, other]);
  await sql.query(
    `update connect_requests set status = 'cancelled', answered_at = coalesce(answered_at, now())
      where ((from_id = $1 and to_id = $2) or (from_id = $2 and to_id = $1)) and status in ('pending', 'declined')`,
    [me, other],
  );
}

export const answerRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = rec(input);
    const answer = raw.answer === "accept" || raw.answer === "decline" || raw.answer === "block" ? raw.answer : "";
    return { username: name(raw.username), answer };
  })
  .handler(async ({ context, data }) => {
    if (!data.answer) return failed("Choose Accept, Decline or Block.");
    const sql = await open();
    const other = await byUsername(sql, data.username);
    if (!other) return failed("That request isn't here.");
    if (data.answer === "block") {
      await blockNow(sql, context.userId, other);
      return { ok: true as const };
    }
    const { why } = await mayUse(sql, context.userId);
    if (why) return failed(why);
    const waiting = await sql.query<{ id: number }>(
      "select id from connect_requests where from_id = $1 and to_id = $2 and status = 'pending' order by id desc limit 1",
      [other, context.userId],
    );
    if (!waiting[0]) return failed("That request isn't here any more.");
    if (data.answer === "decline") {
      // Silent: the sender still sees "Request sent".
      await sql.query("update connect_requests set status = 'declined', answered_at = now() where id = $1", [waiting[0].id]);
      return { ok: true as const };
    }
    const able = await sql.query<{ able: unknown; blocked: unknown }>("select connect_able($1) as able, connect_blocked($1, $2) as blocked", [other, context.userId]);
    if (!yes(able[0]?.able) || yes(able[0]?.blocked)) return failed("This person can't be reached in Connections just now.");
    const [low, high] = pair(context.userId, other);
    await sql.query("insert into connections (low_id, high_id) values ($1, $2) on conflict do nothing", [low, high]);
    await sql.query("update connect_requests set status = 'accepted', answered_at = now() where id = $1", [waiting[0].id]);
    // Any request the other way is answered by this too.
    await sql.query(
      "update connect_requests set status = 'accepted', answered_at = now() where from_id = $1 and to_id = $2 and status in ('pending', 'declined')",
      [context.userId, other],
    );
    const { notifyConnect } = await import("@/lib/porch/push.server");
    await notifyConnect(sql, other, context.userId, "accepted");
    return { ok: true as const };
  });

export const removeConnection = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ username: name(rec(input).username) }))
  .handler(async ({ context, data }) => {
    const sql = await open();
    const other = await byUsername(sql, data.username);
    if (!other) return failed("That connection isn't here.");
    const [low, high] = pair(context.userId, other);
    // Silent: the other person isn't told. The conversation goes with it.
    await sql.query("delete from connections where low_id = $1 and high_id = $2", [low, high]);
    await sql.query("delete from connect_messages where low_id = $1 and high_id = $2", [low, high]);
    await sql.query("delete from connect_reads where (user_id = $1 and other_id = $2) or (user_id = $2 and other_id = $1)", [context.userId, other]);
    return { ok: true as const };
  });

export const blockPerson = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ username: name(rec(input).username) }))
  .handler(async ({ context, data }) => {
    const sql = await open();
    const other = await byUsername(sql, data.username);
    if (!other || other === context.userId) return failed("Nobody with that username is here.");
    await blockNow(sql, context.userId, other);
    return { ok: true as const };
  });

export const unblockPerson = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ username: name(rec(input).username) }))
  .handler(async ({ context, data }) => {
    const sql = await open();
    const other = await byUsername(sql, data.username);
    if (!other) return failed("Nobody with that username is here.");
    await sql.query("delete from connect_blocks where blocker_id = $1 and blocked_id = $2", [context.userId, other]);
    return { ok: true as const };
  });

export const reportPerson = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = rec(input);
    const reason = typeof raw.reason === "string" && raw.reason in REPORT_REASONS ? (raw.reason as ReportReason) : null;
    return { username: name(raw.username), reason, note: words(raw.note, 500), block: raw.block === true };
  })
  .handler(async ({ context, data }) => {
    if (!data.reason) return failed("Choose a reason.");
    const sql = await open();
    const other = await byUsername(sql, data.username);
    if (!other || other === context.userId) return failed("Nobody with that username is here.");
    const today = await sql.query<{ n: number }>(
      "select count(*)::int as n from connect_reports where reporter_id = $1 and created_at > now() - interval '1 day'",
      [context.userId],
    );
    if (Number(today[0]?.n ?? 0) >= 20) return failed("You've sent a lot of reports today. Try again tomorrow.");
    await sql.query("insert into connect_reports (reporter_id, reported_id, reason, note) values ($1, $2, $3, $4)", [context.userId, other, data.reason, data.note]);
    if (data.block) await blockNow(sql, context.userId, other);
    return { ok: true as const };
  });

// ---------------- Messages ----------------

export const sendConnectMessage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ username: name(rec(input).username), body: words(rec(input).body, MESSAGE_MAX) }))
  .handler(async ({ context, data }) => {
    if (!data.body) return failed("Write a message first.");
    const sql = await open();
    const { error, other } = await counterpart(sql, context.userId, data.username);
    if (error) return failed(error);
    const ok = await sql.query<{ ok: unknown }>(
      "select (connected($1, $2) and not connect_blocked($1, $2) and connect_able($2)) as ok",
      [context.userId, other],
    );
    if (!yes(ok[0]?.ok)) return failed("You can only message your connections while they're available.");
    const sentToday = await sql.query<{ n: number }>(
      "select count(*)::int as n from connect_messages where author_id = $1 and created_at > now() - interval '1 minute'",
      [context.userId],
    );
    if (Number(sentToday[0]?.n ?? 0) >= 30) return failed("That's a lot of messages at once. Wait a moment.");
    const [low, high] = pair(context.userId, other);
    await sql.query("insert into connect_messages (low_id, high_id, author_id, body) values ($1, $2, $3, $4)", [low, high, context.userId, data.body]);
    const { notifyConnect } = await import("@/lib/porch/push.server");
    await notifyConnect(sql, other, context.userId, "message");
    return { ok: true as const };
  });

// ---------------- My settings (Your account → Privacy) ----------------

export const saveConnectSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = rec(input);
    const allow = raw.allow === "everyone" || raw.allow === "followed" || raw.allow === "nobody" ? (raw.allow as Allow) : null;
    const bornOn = typeof raw.bornOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.bornOn) ? raw.bornOn : "";
    return {
      allow,
      shareName: typeof raw.shareName === "boolean" ? raw.shareName : null,
      video: typeof raw.video === "boolean" ? raw.video : null,
      bornOn,
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await open();
    const me = await standing(sql, context.userId);
    await sql.query("insert into connect_settings (user_id) values ($1) on conflict do nothing", [context.userId]);
    if (data.bornOn) {
      // Said once; it can't be changed here afterwards (so nobody can make themselves older later).
      if (me.bornSet) return failed("Your date of birth is already saved.");
      const born = new Date(`${data.bornOn}T00:00:00Z`);
      const now = new Date();
      if (Number.isNaN(born.getTime()) || born > now || born.getUTCFullYear() < now.getUTCFullYear() - 120) return failed("Put your real date of birth.");
      await sql.query("update connect_settings set born_on = $2::date, updated_at = now() where user_id = $1", [context.userId, data.bornOn]);
    }
    const after = await standing(sql, context.userId);
    if (data.allow) {
      // Anyone under 18 stays on Nobody.
      const allow = after.bornSet && after.why === "minor" ? "nobody" : data.allow;
      await sql.query("update connect_settings set allow = $2, updated_at = now() where user_id = $1", [context.userId, allow]);
    }
    if (data.shareName !== null) await sql.query("update connect_settings set share_name = $2, updated_at = now() where user_id = $1", [context.userId, data.shareName]);
    if (data.video !== null) await sql.query("update connect_settings set video = $2, updated_at = now() where user_id = $1", [context.userId, data.video]);
    return { ok: true as const };
  });

// ---------------- Reports (Platform, owners only) ----------------

export type ConnectReport = {
  id: number;
  reported: string;
  church: string;
  reason: string;
  note: string;
  reporter: string;
  at: string;
  status: string;
  reportsAgainst: number;
  hidden: boolean;
  banned: boolean;
};

export const connectReports = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await open();
    const { isPlatformOwner } = await import("@/lib/porch/platform");
    if (!(await isPlatformOwner(sql, context.userId))) {
      const { noteAttempt } = await import("@/lib/porch/guard.server");
      noteAttempt(context.userId, "connect-reports", "Tried to open the Connections reports.");
      return { ok: false as const, error: "Only Porchbook's owners see these.", reports: [] as ConnectReport[] };
    }
    const rows = await sql.query<{
      id: number; reported: string | null; church: string | null; reason: string; note: string; reporter: string | null;
      at: string; status: string; against: number; hidden: unknown; banned: unknown;
    }>(
      `select r.id, p.username as reported, c.name as church, r.reason, r.note, q.username as reporter,
              to_char(r.created_at at time zone 'utc', ${ISO}) as at, r.status,
              (select count(*)::int from connect_reports x where x.reported_id = r.reported_id) as against,
              coalesce(s.hidden, false) as hidden, coalesce(s.banned, false) as banned
         from connect_reports r
         join profiles p on p.user_id = r.reported_id
         left join profiles q on q.user_id = r.reporter_id
         left join porches c on c.id = church_of(r.reported_id)
         left join connect_settings s on s.user_id = r.reported_id
        order by (r.status = 'new') desc, r.created_at desc
        limit 100`,
    );
    return {
      ok: true as const,
      reports: rows.map((row) => ({
        id: Number(row.id),
        reported: row.reported ? `@${row.reported}` : "A Porchbook member",
        church: row.church ?? "",
        reason: REPORT_REASONS[row.reason as ReportReason] ?? row.reason,
        note: row.note,
        reporter: row.reporter ? `@${row.reporter}` : "A Porchbook member",
        at: row.at,
        status: row.status,
        reportsAgainst: Number(row.against ?? 0),
        hidden: yes(row.hidden),
        banned: yes(row.banned),
      })),
    };
  });

/** The count for the Platform page (new reports). Owners only, else 0. */
export async function newConnectReports(sql: Sql, userId: string): Promise<number> {
  const { isPlatformOwner } = await import("@/lib/porch/platform");
  if (!(await isPlatformOwner(sql, userId))) return 0;
  await ensureConnections(sql);
  const rows = await sql.query<{ n: number }>("select count(*)::int as n from connect_reports where status = 'new'");
  return Number(rows[0]?.n ?? 0);
}

export const handleConnectReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = rec(input);
    const action = ["hide", "warn", "ban", "dismiss", "unhide", "unban"].includes(String(raw.action)) ? String(raw.action) : "";
    return { id: Number(raw.id), action };
  })
  .handler(async ({ context, data }) => {
    if (!Number.isInteger(data.id) || !data.action) return failed("Choose what to do.");
    const sql = await open();
    const { isPlatformOwner } = await import("@/lib/porch/platform");
    if (!(await isPlatformOwner(sql, context.userId))) {
      const { noteAttempt } = await import("@/lib/porch/guard.server");
      noteAttempt(context.userId, "connect-reports", "Tried to act on a Connections report.");
      return failed("Only Porchbook's owners can do that.");
    }
    const rows = await sql.query<{ reported_id: string; reason: string }>("select reported_id, reason from connect_reports where id = $1", [data.id]);
    const report = rows[0];
    if (!report) return failed("That report isn't here.");
    const who = report.reported_id;
    await sql.query("insert into connect_settings (user_id) values ($1) on conflict do nothing", [who]);
    const reason = REPORT_REASONS[report.reason as ReportReason] ?? "a report";
    if (data.action === "hide") await sql.query("update connect_settings set hidden = true where user_id = $1", [who]);
    if (data.action === "unhide") await sql.query("update connect_settings set hidden = false where user_id = $1", [who]);
    if (data.action === "ban") await sql.query("update connect_settings set banned = true where user_id = $1", [who]);
    if (data.action === "unban") await sql.query("update connect_settings set banned = false where user_id = $1", [who]);
    if (data.action === "warn") {
      await sql.query("update connect_settings set warned_at = now(), warn_note = $2 where user_id = $1", [
        who,
        `Porchbook's team had a report about how you use Connections (${reason.toLowerCase()}). Please be kind and keep to Porchbook's ways; another report may stop you using Connections.`,
      ]);
    }
    const status = { hide: "hidden", warn: "warned", ban: "blocked", dismiss: "dismissed", unhide: "handled", unban: "handled" }[data.action] ?? "handled";
    await sql.query("update connect_reports set status = $2, handled_at = now() where reported_id = $1 and status = 'new'", [who, status]);
    await sql.query("update connect_reports set status = $2, handled_at = now() where id = $1", [data.id, status]);
    return { ok: true as const };
  });

export const dismissWarning = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await open();
    await sql.query("update connect_settings set warned_at = null, warn_note = '' where user_id = $1", [context.userId]);
    return { ok: true as const };
  });
