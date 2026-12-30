// 24 Dec 2026 (JT): Porch Market, an optional Tour door where the members of ONE church support each
// other: services ("Who does what"), things for sale or offered, things they're looking for, and jobs.
//
// Privacy: every Market table has a porch_id and the database lock (porch_lock), so the app's limited
// account only ever sees the rows of the church the person asking is in. Other churches, including a
// church's branches and its main church, never see any of it. Someone acting as a ministry, or in no
// church, has no church: they see nothing. Photos open only through links signed for one signed-in
// person (file-links.server.ts) and only while the photo's post is in their church (/api/market-photo).
//
// The Lead admin switches the door on (Manage → Tour → Porch Market), edits the church's Market rules
// and chooses the ONE office that handles market problems; the door can't be switched on without it.
// Members agree to the rules once before their first post. Contact is only through Porchbook chat.
// Posts end after 30 days unless renewed (services stay until removed: they're a directory). Reports
// go to the chosen office's requests inbox (office-desk.ts, room "market") and its Market reports list.

import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { noteAttempt } from "@/lib/porch/guard.server";
import { setupDone } from "@/lib/setup-state";

// ---- words shared with the screens -----------------------------------------------------------------
export type MarketKind = "service" | "sale" | "wanted" | "job";
export const MARKET_KINDS: { key: MarketKind; name: string; short: string }[] = [
  { key: "service", name: "Who does what", short: "Services" },
  { key: "sale", name: "For sale / offering", short: "For sale" },
  { key: "wanted", name: "Looking for", short: "Looking for" },
  { key: "job", name: "Jobs", short: "Jobs" },
];
export const MARKET_CATEGORIES: Record<MarketKind, string[]> = {
  service: ["Building and repairs", "Electrical and plumbing", "Tailoring and fashion", "Hair and beauty", "Food and catering", "Photos, video and events", "Transport", "Teaching and tutoring", "Health and care", "Phones and computers", "Farming", "Business and money", "Other"],
  sale: ["Phones and computers", "Home and furniture", "Clothes and shoes", "Food and farm", "Books and school", "Babies and children", "Vehicles", "Other"],
  wanted: ["A service", "Something to buy", "Something to borrow", "A place to stay", "Other"],
  job: ["Office and admin", "Shop and sales", "Building and trades", "Teaching", "Health", "Driving", "Farming", "Media and design", "Church and charity", "Other"],
};
export const JOB_TYPES = ["Full-time", "Part-time", "One-off task", "Internship", "Volunteer"] as const;
export const CONDITIONS = ["New", "Like new", "Good", "Fair", "For parts"] as const;
export const REPORT_REASONS = [
  { key: "pay-to-apply", name: "Asked me to pay money to apply" },
  { key: "money-first", name: "Asked for money before the deal" },
  { key: "not-as-said", name: "Not as described" },
  { key: "no-show", name: "Didn't do what was agreed" },
  { key: "unkind", name: "Rude or unkind" },
  { key: "not-allowed", name: "Not allowed on the Market" },
  { key: "other", name: "Something else" },
] as const;
export const DEFAULT_RULES = [
  "Porch Market is for the members of our church to help each other.",
  "• Offer only what is yours to offer, and describe it honestly: the price, the condition and what you will really do.",
  "• Nobody pays to apply for a job, and nobody asks for money before a deal is agreed.",
  "• Nothing illegal, unsafe or unkind, and nothing that would embarrass the church.",
  "• Deal kindly: agree clearly, keep your word, and be patient with each other.",
  "• Porchbook and the church are not part of any deal. If something goes wrong, report it and the office we chose will help.",
].join("\n");
export const LIFE_DAYS = 30;
export const MAX_PHOTOS = 4;
const MAX_PHOTO_CHARS = 420_000; // a ~300 KB picture (the phone shrinks it first)

// ---- small helpers -----------------------------------------------------------------------------------
const rec = (input: unknown): Record<string, unknown> => (input && typeof input === "object" ? (input as Record<string, unknown>) : {});
const yes = (value: unknown) => value === true || value === "t" || value === "true" || value === 1;
const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max) : "");
const line = (value: unknown, max: number) => text(value, max).replace(/\s+/g, " ");
const idOf = (value: unknown) => (Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0);
const keyOf = (value: unknown) => (typeof value === "string" && /^[a-z0-9][a-z0-9-]{1,40}$/.test(value) ? value : "");
const kindOf = (value: unknown): MarketKind | "" => (MARKET_KINDS.some((k) => k.key === value) ? (value as MarketKind) : "");
const at = (column: string) => `to_char(${column} at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;

// ---- set-up --------------------------------------------------------------------------------------------
let ready: Promise<void> | null = null;
export function ensureMarket(sql: Sql): Promise<void> {
  if (setupDone()) return Promise.resolve();
  ready ??= (async () => {
    await sql.query(`create table if not exists market_settings (
      porch_id integer primary key references porches(id) on delete cascade,
      is_on boolean not null default false,
      office_key text,
      rules text not null default '',
      updated_by text,
      updated_at timestamptz not null default now()
    )`);
    await sql.query(`create table if not exists market_agreed (
      porch_id integer not null references porches(id) on delete cascade,
      user_id text not null references profiles(user_id) on delete cascade,
      agreed_at timestamptz not null default now(),
      primary key (porch_id, user_id)
    )`);
    await sql.query(`create table if not exists market_posts (
      id serial primary key,
      porch_id integer not null references porches(id) on delete cascade,
      author_id text not null references profiles(user_id) on delete cascade,
      kind text not null,
      title text not null,
      body text not null default '',
      category text not null default '',
      price_kind text not null default '',
      price text not null default '',
      condition text not null default '',
      location text not null default '',
      needed_by text not null default '',
      job_type text not null default '',
      remote boolean not null default false,
      pay text not null default '',
      requirements text not null default '',
      office_key text,
      status text not null default 'open',
      closed_word text not null default '',
      hidden_at timestamptz,
      hidden_by text,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      expires_at timestamptz,
      reminded_at timestamptz
    )`);
    await sql.query("create index if not exists market_posts_porch_kind on market_posts (porch_id, kind, status)");
    await sql.query("create index if not exists market_posts_author on market_posts (author_id)");
    await sql.query(`create table if not exists market_photos (
      id serial primary key,
      porch_id integer not null references porches(id) on delete cascade,
      post_id integer not null references market_posts(id) on delete cascade,
      data text not null,
      mime text not null default 'image/jpeg',
      sort integer not null default 0
    )`);
    await sql.query("create index if not exists market_photos_post on market_photos (post_id, sort)");
    await sql.query(`create table if not exists market_contacts (
      porch_id integer not null references porches(id) on delete cascade,
      post_id integer not null references market_posts(id) on delete cascade,
      user_id text not null references profiles(user_id) on delete cascade,
      created_at timestamptz not null default now(),
      primary key (post_id, user_id)
    )`);
    await sql.query(`create table if not exists market_reports (
      id serial primary key,
      porch_id integer not null references porches(id) on delete cascade,
      post_id integer not null references market_posts(id) on delete cascade,
      reporter_id text not null references profiles(user_id) on delete cascade,
      office_key text not null,
      reason text not null,
      details text not null default '',
      thread_id integer,
      created_at timestamptz not null default now(),
      settled_at timestamptz,
      settled_by text,
      settled_note text not null default ''
    )`);
    await sql.query(`create table if not exists market_seen (
      porch_id integer not null references porches(id) on delete cascade,
      user_id text not null references profiles(user_id) on delete cascade,
      seen_at timestamptz not null default now(),
      primary key (porch_id, user_id)
    )`);
    const { lockTable } = await import("@/lib/porch/porch-foundation");
    for (const table of ["market_settings", "market_agreed", "market_posts", "market_photos", "market_contacts", "market_reports", "market_seen"]) await lockTable(sql, table);
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

// ---- who is asking ---------------------------------------------------------------------------------------
type Me = {
  userId: string;
  /** Their church (0: in no church, acting as a ministry, or only waiting to join). */
  porch: number;
  churchName: string;
  lead: boolean;
  moderator: boolean;
  on: boolean;
  officeKey: string;
  officeName: string;
  rules: string;
  agreed: boolean;
  /** On the team of the office that handles market problems. */
  officeTeam: boolean;
  /** Offices this person may post jobs for (Head, Deputy or Secretary). */
  postAs: { key: string; name: string }[];
};

async function whoIs(sql: Sql, userId: string): Promise<Me> {
  await ensureMarket(sql);
  const base = await sql.query<{ porch: number | null; name: string | null; kind: string | null; lead: unknown; moderator: unknown }>(
    `select c.id as porch, c.name, c.kind, has_admin_level($1, array['lead']) as lead, has_admin_level($1, array['moderator']) as moderator
       from porches c where c.id = my_porch($1) and c.kind = 'church' and in_porch($1, c.id)`,
    [userId],
  );
  const row = base[0];
  const porch = Number(row?.porch ?? 0);
  const none: Me = { userId, porch: 0, churchName: "", lead: false, moderator: false, on: false, officeKey: "", officeName: "", rules: "", agreed: false, officeTeam: false, postAs: [] };
  if (!porch) return none;
  const settings = await sql.query<{ is_on: unknown; office_key: string | null; rules: string; office_name: string | null }>(
    `select s.is_on, s.office_key, s.rules, o.name as office_name from market_settings s
       left join offices o on o.porch_id = s.porch_id and o.key = s.office_key and o.removed_at is null
      where s.porch_id = $1`,
    [porch],
  );
  const s = settings[0];
  const officeKey = s?.office_name ? (s.office_key ?? "") : "";
  const agreed = await sql.query("select 1 from market_agreed where porch_id = $1 and user_id = $2", [porch, userId]);
  const team = await sql.query<{ key: string; name: string; position: string }>(
    `select o.key, o.name, coalesce(t.position, case when o.head_user_id = $2 then 'head' end) as position
       from offices o left join office_team t on t.porch_id = o.porch_id and t.office_key = o.key and t.user_id = $2
      where o.porch_id = $1 and o.removed_at is null and (t.user_id is not null or o.head_user_id = $2)
      order by o.sort, o.name`,
    [porch, userId],
  );
  return {
    userId,
    porch,
    churchName: row?.name ?? "",
    lead: yes(row?.lead),
    moderator: yes(row?.moderator),
    on: yes(s?.is_on) && Boolean(officeKey),
    officeKey,
    officeName: s?.office_name ?? "",
    rules: s?.rules?.trim() ? s.rules : DEFAULT_RULES,
    agreed: agreed.length > 0,
    officeTeam: Boolean(officeKey) && team.some((t) => t.key === officeKey),
    postAs: team.filter((t) => ["head", "deputy", "secretary"].includes(t.position)).map((t) => ({ key: t.key, name: t.name })),
  };
}

const refuse = (userId: string, what: string, error = "Porch Market is only for members of this church.") => {
  noteAttempt(userId, "market", what);
  return { ok: false as const, error };
};

// ---- the shape of a post on screen ------------------------------------------------------------------------
export type MarketPost = {
  id: number;
  kind: MarketKind;
  title: string;
  body: string;
  category: string;
  priceKind: string;
  price: string;
  condition: string;
  location: string;
  neededBy: string;
  jobType: string;
  remote: boolean;
  pay: string;
  requirements: string;
  office: { key: string; name: string } | null;
  status: "open" | "closed" | "ended";
  closedWord: string;
  hidden: boolean;
  createdAt: string;
  expiresAt: string;
  photos: { id: number; url: string }[];
  author: { id: string; name: string; image: string | null; since: string };
  mine: boolean;
  contacts: number;
};

type PostRow = {
  id: number; kind: string; title: string; body: string; category: string; price_kind: string; price: string; condition: string; location: string;
  needed_by: string; job_type: string; remote: unknown; pay: string; requirements: string; office_key: string | null; office_name: string | null;
  status: string; closed_word: string; hidden_at: string | null; created_at: string; expires_at: string | null; ended: unknown;
  author_id: string; author_name: string | null; author_image: string | null; since: string | null; photos: unknown; contacts: number | null;
};

const POST_SELECT = `
  select p.id, p.kind, p.title, p.body, p.category, p.price_kind, p.price, p.condition, p.location, p.needed_by, p.job_type, p.remote,
         p.pay, p.requirements, p.office_key, o.name as office_name, p.status, p.closed_word, ${at("p.hidden_at")} as hidden_at,
         ${at("p.created_at")} as created_at, ${at("p.expires_at")} as expires_at, (p.expires_at is not null and p.expires_at <= now()) as ended,
         p.author_id, coalesce(nullif(trim(m.full_name), ''), pr.display_name) as author_name, pr.image_url as author_image,
         to_char(m.joined_at, 'FMMonth YYYY') as since,
         (select coalesce(json_agg(ph.id order by ph.sort, ph.id), '[]'::json) from market_photos ph where ph.post_id = p.id) as photos,
         case when p.author_id = $2 then (select count(*)::int from market_contacts c where c.post_id = p.id) else 0 end as contacts
    from market_posts p
    join profiles pr on pr.user_id = p.author_id
    join porch_members m on m.user_id = p.author_id and m.porch_id = p.porch_id
    left join offices o on o.porch_id = p.porch_id and o.key = p.office_key and o.removed_at is null`;

async function shape(rows: PostRow[], userId: string): Promise<MarketPost[]> {
  const { fileLink } = await import("@/lib/porch/file-links.server");
  return rows.map((row) => {
    const photoIds = (Array.isArray(row.photos) ? row.photos : typeof row.photos === "string" ? (JSON.parse(row.photos) as unknown[]) : []).map(Number).filter((n) => n > 0);
    const status = row.status === "closed" ? "closed" : yes(row.ended) ? "ended" : "open";
    return {
      id: Number(row.id),
      kind: (kindOf(row.kind) || "sale") as MarketKind,
      title: row.title,
      body: row.body,
      category: row.category,
      priceKind: row.price_kind,
      price: row.price,
      condition: row.condition,
      location: row.location,
      neededBy: row.needed_by,
      jobType: row.job_type,
      remote: yes(row.remote),
      pay: row.pay,
      requirements: row.requirements,
      office: row.office_key && row.office_name ? { key: row.office_key, name: row.office_name } : null,
      status,
      closedWord: row.closed_word,
      hidden: Boolean(row.hidden_at),
      createdAt: row.created_at,
      expiresAt: row.expires_at ?? "",
      photos: photoIds.map((id) => ({ id, url: fileLink("/api/market-photo", { id }, "market", String(id), userId) })),
      author: { id: row.author_id, name: row.author_name?.trim() || "A member", image: row.author_image ?? null, since: row.since ?? "" },
      mine: row.author_id === userId,
      contacts: Number(row.contacts ?? 0),
    };
  });
}

/** Reminders: posts ending within 3 days get one alert to their poster (sent when the church's Market is used). */
async function remindEnding(sql: Sql, porch: number) {
  const due = await sql.query<{ id: number; author_id: string; title: string }>(
    `update market_posts set reminded_at = now()
      where porch_id = $1 and status = 'open' and hidden_at is null and reminded_at is null and expires_at is not null
        and expires_at > now() and expires_at <= now() + interval '3 days'
      returning id, author_id, title`,
    [porch],
  );
  if (!due.length) return;
  const { notifyPeople } = await import("@/lib/porch/push.server");
  for (const post of due) await notifyPeople(sql, [post.author_id], "Porch Market", `“${post.title}” ends in 3 days. Renew it to keep it up.`, `/market?post=${post.id}`);
}

// ---- reading --------------------------------------------------------------------------------------------------
export type MarketHome = {
  ok: true;
  on: boolean;
  churchName: string;
  officeName: string;
  rules: string;
  agreed: boolean;
  lead: boolean;
  moderator: boolean;
  officeTeam: boolean;
  postAs: { key: string; name: string }[];
  openReports: number;
};

/** Is the Market on for my church, its rules, and what I may do. */
export const marketHome = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<MarketHome | { ok: false; error: string }> => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch) return { ok: false, error: "Porch Market is for the members of a church. Join your church to see it." };
    let openReports = 0;
    if (me.officeTeam) {
      const rows = await sql.query<{ n: number }>("select count(*)::int as n from market_reports where porch_id = $1 and office_key = $2 and settled_at is null", [me.porch, me.officeKey]);
      openReports = Number(rows[0]?.n ?? 0);
    }
    return { ok: true, on: me.on, churchName: me.churchName, officeName: me.officeName, rules: me.rules, agreed: me.agreed, lead: me.lead, moderator: me.moderator, officeTeam: me.officeTeam, postAs: me.on ? me.postAs : [], openReports };
  });

/** Every open post of one kind (newest first), for searching on the phone. Hidden posts only for those who can see them. */
export const marketList = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ kind: kindOf(rec(input).kind) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch) return refuse(context.userId, "Tried to read Porch Market without being in a church.");
    if (!me.on) return { ok: false as const, error: "Porch Market isn't switched on in your church." };
    if (!data.kind) return { ok: false as const, error: "Choose what to see." };
    await remindEnding(sql, me.porch);
    const staff = me.moderator || me.officeTeam;
    const rows = await sql.query<PostRow>(
      `${POST_SELECT}
        where p.porch_id = $1 and p.kind = $3 and p.status = 'open' and (p.expires_at is null or p.expires_at > now())
          and (p.hidden_at is null or $4::boolean or p.author_id = $2)
        order by p.created_at desc limit 300`,
      [me.porch, context.userId, data.kind, staff],
    );
    return { ok: true as const, posts: await shape(rows, context.userId) };
  });

/** My own posts, open, ended and closed. */
export const marketMine = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch) return refuse(context.userId, "Tried to read Porch Market without being in a church.");
    const rows = await sql.query<PostRow>(`${POST_SELECT} where p.porch_id = $1 and p.author_id = $2 order by (p.status = 'open') desc, p.created_at desc limit 200`, [me.porch, context.userId]);
    return { ok: true as const, posts: await shape(rows, context.userId) };
  });

export type MarketReport = { id: number; reason: string; reasonName: string; details: string; reporterId: string; reporterName: string; at: string; settled: boolean; settledNote: string; threadId: number | null };

async function reportsFor(sql: Sql, me: Me, where: string, params: unknown[]): Promise<(MarketReport & { postId: number; postTitle: string; posterId: string; posterName: string; postHidden: boolean })[]> {
  const rows = await sql.query<{ id: number; reason: string; details: string; reporter_id: string; reporter_name: string | null; at: string; settled_at: string | null; settled_note: string; thread_id: number | null; post_id: number; title: string; author_id: string; author_name: string | null; hidden_at: string | null }>(
    `select r.id, r.reason, r.details, r.reporter_id, pr.display_name as reporter_name, ${at("r.created_at")} as at, ${at("r.settled_at")} as settled_at, r.settled_note, r.thread_id,
            p.id as post_id, p.title, p.author_id, coalesce(nullif(trim(m.full_name), ''), pa.display_name) as author_name, p.hidden_at
       from market_reports r
       join market_posts p on p.id = r.post_id
       join profiles pr on pr.user_id = r.reporter_id
       join profiles pa on pa.user_id = p.author_id
       left join porch_members m on m.user_id = p.author_id and m.porch_id = p.porch_id
      where r.porch_id = $1 and r.office_key = $2 ${where}
      order by (r.settled_at is null) desc, r.created_at desc limit 200`,
    [me.porch, me.officeKey, ...params],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    reason: r.reason,
    reasonName: REPORT_REASONS.find((x) => x.key === r.reason)?.name ?? "Something else",
    details: r.details,
    reporterId: r.reporter_id,
    reporterName: r.reporter_name?.trim() || "A member",
    at: r.at,
    settled: Boolean(r.settled_at),
    settledNote: r.settled_note,
    threadId: r.thread_id == null ? null : Number(r.thread_id),
    postId: Number(r.post_id),
    postTitle: r.title,
    posterId: r.author_id,
    posterName: r.author_name?.trim() || "A member",
    postHidden: Boolean(r.hidden_at),
  }));
}

/** One post, with what I may do with it (and its reports, for the market office's team). */
export const marketPost = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: idOf(rec(input).id) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch) return refuse(context.userId, "Tried to open a Porch Market post without being in a church.");
    if (!me.on) return { ok: false as const, error: "Porch Market isn't switched on in your church." };
    const rows = await sql.query<PostRow>(`${POST_SELECT} where p.porch_id = $1 and p.id = $3`, [me.porch, context.userId, data.id]);
    const post = (await shape(rows, context.userId))[0];
    const staff = me.moderator || me.officeTeam;
    if (!post || (post.hidden && !staff && !post.mine)) return { ok: false as const, error: "That post isn't on your church's Market any more." };
    const reports = me.officeTeam ? await reportsFor(sql, me, "and r.post_id = $3", [post.id]) : [];
    return {
      ok: true as const,
      post,
      officeName: me.officeName,
      can: { edit: post.mine, hide: staff, office: me.officeTeam, report: !post.mine, contact: !post.mine && post.status === "open" && !post.hidden },
      reports,
    };
  });

/** A member's services, for their profile (their church only). */
export const marketServicesOf = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ userId: typeof rec(input).userId === "string" ? String(rec(input).userId).slice(0, 80) : "" }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch || !me.on || !data.userId) return { ok: true as const, on: false, services: [] as MarketPost[] };
    const rows = await sql.query<PostRow>(
      `${POST_SELECT} where p.porch_id = $1 and p.author_id = $3 and p.kind = 'service' and p.status = 'open' and p.hidden_at is null order by p.created_at desc limit 20`,
      [me.porch, context.userId, data.userId],
    );
    return { ok: true as const, on: true, services: await shape(rows, context.userId) };
  });

// ---- posting ----------------------------------------------------------------------------------------------------
/** "I agree to the Market rules" (once, before the first post). */
export const marketAgree = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch) return refuse(context.userId, "Tried to agree to Porch Market rules without being in a church.");
    if (!me.on) return { ok: false as const, error: "Porch Market isn't switched on in your church." };
    await sql.query("insert into market_agreed (porch_id, user_id) values ($1, $2) on conflict do nothing", [me.porch, context.userId]);
    return { ok: true as const };
  });

function parsePost(input: unknown) {
  const raw = rec(input);
  const kind = kindOf(raw.kind);
  const photos = Array.isArray(raw.photos) ? raw.photos.filter((p): p is string => typeof p === "string") : [];
  const keep = Array.isArray(raw.keep) ? raw.keep.map(idOf).filter(Boolean) : [];
  const priceKind = ["price", "free", "offer"].includes(String(raw.priceKind)) ? String(raw.priceKind) : "";
  return {
    id: idOf(raw.id),
    kind,
    title: line(raw.title, 80),
    body: text(raw.body, 1500),
    category: kind && MARKET_CATEGORIES[kind].includes(String(raw.category)) ? String(raw.category) : "",
    priceKind,
    price: priceKind === "price" ? line(raw.price, 30) : "",
    condition: (CONDITIONS as readonly string[]).includes(String(raw.condition)) ? String(raw.condition) : "",
    location: line(raw.location, 80),
    neededBy: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.neededBy)) ? String(raw.neededBy) : "",
    jobType: (JOB_TYPES as readonly string[]).includes(String(raw.jobType)) ? String(raw.jobType) : "",
    remote: raw.remote === true,
    pay: line(raw.pay, 60),
    requirements: text(raw.requirements, 1000),
    asOffice: keyOf(raw.asOffice),
    photos: photos.slice(0, MAX_PHOTOS + 1), // one too many is kept, so the handler can say "Up to 4 photos"
    badPhoto: photos.some((p) => !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p) || p.length > MAX_PHOTO_CHARS),
    keep,
  };
}

/** Add or change a post (with up to 4 small photos). */
export const marketSave = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parsePost)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch) return refuse(context.userId, "Tried to post on Porch Market without being in a church.");
    if (!me.on) return { ok: false as const, error: "Porch Market isn't switched on in your church." };
    if (!me.agreed) return { ok: false as const, error: "Tick \"I agree to the Market rules\" first." };
    if (!data.kind) return { ok: false as const, error: "Choose what you're posting." };
    if (data.title.length < 3) return { ok: false as const, error: data.kind === "service" ? "Say what you do, for example \"Electrician\"." : "Give it a short title." };
    if (data.kind === "sale" && !data.priceKind) return { ok: false as const, error: "Choose a price, Free or Make an offer." };
    if (data.kind === "sale" && data.priceKind === "price" && !data.price) return { ok: false as const, error: "Write the price." };
    if (data.kind === "job" && !data.jobType) return { ok: false as const, error: "Choose the kind of job." };
    if (data.kind === "job" && !data.body) return { ok: false as const, error: "Describe the job." };
    if (data.badPhoto) return { ok: false as const, error: "One of the photos couldn't be used. Try another." };
    if (data.asOffice && (data.kind !== "job" || !me.postAs.some((o) => o.key === data.asOffice))) {
      return refuse(context.userId, "Tried to post a job for an office they don't run.", "Only that office's Head, Deputy or Secretary can post for it.");
    }
    const photosAllowed = data.kind === "sale" || data.kind === "service" || data.kind === "wanted";
    if (!photosAllowed && data.photos.length) return { ok: false as const, error: "Jobs don't have photos." };

    let postId = data.id;
    let oldPhotos: { id: number; data: string }[] = [];
    if (postId) {
      const owned = await sql.query<{ kind: string }>("select kind from market_posts where id = $1 and porch_id = $2 and author_id = $3", [postId, me.porch, context.userId]);
      if (!owned[0]) return refuse(context.userId, "Tried to change someone else's Market post.", "Only the person who posted it can change it.");
      if (owned[0].kind !== data.kind) return { ok: false as const, error: "A post can't change its kind. Post a new one instead." };
      oldPhotos = (await sql.query<{ id: number; data: string }>("select id, data from market_photos where post_id = $1 order by sort, id", [postId])).map((p) => ({ id: Number(p.id), data: p.data }));
    } else {
      const today = await sql.query<{ n: number }>("select count(*)::int as n from market_posts where author_id = $1 and created_at > now() - interval '1 day'", [context.userId]);
      if (Number(today[0]?.n ?? 0) >= 10) return { ok: false as const, error: "That's 10 Market posts today. Please wait until tomorrow for more." };
    }
    const kept = oldPhotos.filter((p) => data.keep.includes(p.id));
    if (kept.length + data.photos.length > MAX_PHOTOS) return { ok: false as const, error: `Up to ${MAX_PHOTOS} photos.` };

    // The church's storage allowance counts the new photos (church-storage.server.ts).
    const bytes = data.photos.reduce((sum, p) => sum + Math.floor((p.replace(/^data:[^,]*,/, "").length * 3) / 4), 0);
    if (bytes) {
      const { roomFor } = await import("@/lib/porch/church-storage.server");
      const full = await roomFor(sql, me.porch, bytes);
      if (full) return { ok: false as const, error: full };
    }

    const fields = [data.title, data.body, data.category, data.priceKind, data.price, data.condition, data.location, data.neededBy, data.jobType, data.remote, data.pay, data.requirements, data.asOffice || null];
    if (postId) {
      await sql.query(
        `update market_posts set title = $3, body = $4, category = $5, price_kind = $6, price = $7, condition = $8, location = $9, needed_by = $10,
                job_type = $11, remote = $12, pay = $13, requirements = $14, office_key = $15, updated_at = now()
          where id = $1 and porch_id = $2`,
        [postId, me.porch, ...fields],
      );
    } else {
      const made = await sql.query<{ id: number }>(
        `insert into market_posts (porch_id, author_id, kind, title, body, category, price_kind, price, condition, location, needed_by, job_type, remote, pay, requirements, office_key, expires_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, ${data.kind === "service" ? "null" : `now() + interval '${LIFE_DAYS} days'`})
         returning id`,
        [me.porch, context.userId, data.kind, ...fields],
      );
      postId = Number(made[0].id);
    }
    // Photos: the ones taken off go (from storage too); new ones are stored like every church file.
    const { storeDataUrl, deleteStored } = await import("@/lib/porch/stored-file.server");
    for (const old of oldPhotos.filter((p) => !data.keep.includes(p.id))) {
      await sql.query("delete from market_photos where id = $1 and post_id = $2", [old.id, postId]);
      await deleteStored(old.data);
    }
    let sort = kept.length;
    for (const photo of data.photos) {
      const mime = /^data:([^;,]+);/.exec(photo)?.[1] ?? "image/jpeg";
      const stored = await storeDataUrl("market", photo);
      await sql.query("insert into market_photos (porch_id, post_id, data, mime, sort) values ($1, $2, $3, $4, $5)", [me.porch, postId, stored, mime, sort++]);
    }
    return { ok: true as const, id: postId };
  });

/** Sold / Found it / Filled / Remove (services), Renew (30 more days), or Delete. Only the poster. */
export const marketChange = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const how = String(rec(input).how);
    return { id: idOf(rec(input).id), how: (["close", "renew", "reopen", "delete"].includes(how) ? how : "") as "close" | "renew" | "reopen" | "delete" | "" };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch) return refuse(context.userId, "Tried to change a Market post without being in a church.");
    if (!data.how) return { ok: false as const, error: "Choose what to do." };
    const rows = await sql.query<{ kind: string; status: string }>("select kind, status from market_posts where id = $1 and porch_id = $2 and author_id = $3", [data.id, me.porch, context.userId]);
    const post = rows[0];
    if (!post) return refuse(context.userId, "Tried to change someone else's Market post.", "Only the person who posted it can change it.");
    if (data.how === "delete") {
      const photos = await sql.query<{ data: string }>("select data from market_photos where post_id = $1", [data.id]);
      await sql.query("delete from market_posts where id = $1 and porch_id = $2", [data.id, me.porch]);
      const { deleteStored } = await import("@/lib/porch/stored-file.server");
      for (const photo of photos) await deleteStored(photo.data);
      return { ok: true as const };
    }
    if (data.how === "close") {
      const word = post.kind === "sale" ? "Sold" : post.kind === "wanted" ? "Found it" : post.kind === "job" ? "Filled" : "Removed";
      await sql.query("update market_posts set status = 'closed', closed_word = $3, updated_at = now() where id = $1 and porch_id = $2", [data.id, me.porch, word]);
      return { ok: true as const };
    }
    if (!me.on) return { ok: false as const, error: "Porch Market isn't switched on in your church." };
    // Renew (or open again): 30 more days from today, and a fresh reminder.
    await sql.query(
      `update market_posts set status = 'open', closed_word = '', reminded_at = null, updated_at = now(),
              expires_at = case when kind = 'service' then null else now() + interval '${LIFE_DAYS} days' end
        where id = $1 and porch_id = $2`,
      [data.id, me.porch],
    );
    return { ok: true as const };
  });

// ---- contact, reports, moderation ---------------------------------------------------------------------------------
/** "Message" / "I'm interested": opens a Porchbook chat with the poster, starting with a link to the post. */
export const marketContact = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: idOf(rec(input).id) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch) return refuse(context.userId, "Tried to contact a Market poster without being in a church.");
    if (!me.on) return { ok: false as const, error: "Porch Market isn't switched on in your church." };
    const rows = await sql.query<{ author_id: string; title: string; kind: string; name: string | null }>(
      `select p.author_id, p.title, p.kind, pr.display_name as name from market_posts p join profiles pr on pr.user_id = p.author_id
        where p.id = $1 and p.porch_id = $2 and p.status = 'open' and p.hidden_at is null and (p.expires_at is null or p.expires_at > now()) and in_porch(p.author_id, p.porch_id)`,
      [data.id, me.porch],
    );
    const post = rows[0];
    if (!post) return { ok: false as const, error: "That post isn't open any more." };
    if (post.author_id === context.userId) return { ok: false as const, error: "That's your own post." };
    const first = await sql.query("insert into market_contacts (porch_id, post_id, user_id) values ($1, $2, $3) on conflict do nothing returning post_id", [me.porch, data.id, context.userId]);
    if (first.length) {
      const { siteOrigin } = await import("@/lib/porch/site-origin.server");
      const link = `${siteOrigin()}/market?post=${data.id}`;
      const hello = (post.name ?? "").trim().split(/\s+/)[0] || "there";
      const opening =
        post.kind === "job"
          ? `Hello ${hello}, I'm interested in the job “${post.title}” on Porch Market.`
          : post.kind === "service"
            ? `Hello ${hello}, I'd like to ask about your service “${post.title}” on Porch Market.`
            : post.kind === "wanted"
              ? `Hello ${hello}, I saw you're looking for “${post.title}” on Porch Market.`
              : `Hello ${hello}, I'm interested in “${post.title}” on Porch Market.`;
      const { ensureConversation } = await import("@/lib/porch/api");
      const { ensureChat } = await import("@/lib/porch/chat");
      await ensureChat(sql);
      const conversation = await ensureConversation(sql, context.userId, post.author_id);
      await sql.query("insert into messages (conversation_id, author_id, body) values ($1, $2, $3)", [conversation, context.userId, `${opening}\n${link}`]);
      const { notifyPrivateNote } = await import("@/lib/porch/push.server");
      await notifyPrivateNote(sql, post.author_id, context.userId);
    }
    return { ok: true as const, userId: post.author_id };
  });

/** "Report a problem with this post or deal": to the church's chosen market office. */
export const marketReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const reason = String(rec(input).reason);
    return { id: idOf(rec(input).id), reason: REPORT_REASONS.some((r) => r.key === reason) ? reason : "", details: text(rec(input).details, 600) };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch) return refuse(context.userId, "Tried to report a Market post without being in a church.");
    if (!me.on) return { ok: false as const, error: "Porch Market isn't switched on in your church." };
    if (!data.reason) return { ok: false as const, error: "Choose what went wrong." };
    if (data.reason === "other" && !data.details) return { ok: false as const, error: "Say a little about what went wrong." };
    const rows = await sql.query<{ title: string; author_id: string; author_name: string | null }>(
      "select p.title, p.author_id, pr.display_name as author_name from market_posts p join profiles pr on pr.user_id = p.author_id where p.id = $1 and p.porch_id = $2",
      [data.id, me.porch],
    );
    const post = rows[0];
    if (!post) return { ok: false as const, error: "That post isn't on your church's Market any more." };
    if (post.author_id === context.userId) return { ok: false as const, error: "That's your own post." };
    const open = await sql.query("select 1 from market_reports where post_id = $1 and reporter_id = $2 and settled_at is null", [data.id, context.userId]);
    if (open.length) return { ok: false as const, error: `You've already reported this. The ${me.officeName} will be in touch.` };
    const reasonName = REPORT_REASONS.find((r) => r.key === data.reason)?.name ?? "Something else";
    const { siteOrigin } = await import("@/lib/porch/site-origin.server");
    const link = `${siteOrigin()}/market?post=${data.id}`;
    const body = [`Market report: ${reasonName}`, `Post: “${post.title}” by ${post.author_name?.trim() || "a member"}`, data.details, link].filter(Boolean).join("\n");
    const { fileMarketReport } = await import("@/lib/porch/office-desk");
    const threadId = await fileMarketReport(sql, me.porch, me.officeKey, context.userId, `Market: ${post.title}`.slice(0, 120), body);
    await sql.query(
      "insert into market_reports (porch_id, post_id, reporter_id, office_key, reason, details, thread_id) values ($1, $2, $3, $4, $5, $6, $7)",
      [me.porch, data.id, context.userId, me.officeKey, data.reason, data.details, threadId],
    );
    return { ok: true as const, officeName: me.officeName };
  });

/** Hide or show a post: the church's Moderators and Lead admins, and the market office's team. */
export const marketHide = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: idOf(rec(input).id), hide: rec(input).hide !== false }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch) return refuse(context.userId, "Tried to hide a Market post without being in a church.");
    if (!me.moderator && !me.officeTeam) return refuse(context.userId, "Tried to hide a Market post without being a Moderator or on the market office's team.", "Only Moderators and the market office can hide posts.");
    const rows = await sql.query<{ author_id: string; title: string }>(
      `update market_posts set hidden_at = ${data.hide ? "now()" : "null"}, hidden_by = $3 where id = $1 and porch_id = $2 returning author_id, title`,
      [data.id, me.porch, data.hide ? context.userId : null],
    );
    if (!rows[0]) return { ok: false as const, error: "That post isn't on your church's Market any more." };
    if (data.hide && rows[0].author_id !== context.userId) {
      const { notifyPeople } = await import("@/lib/porch/push.server");
      await notifyPeople(sql, [rows[0].author_id], "Porch Market", `Your post “${rows[0].title}” was hidden. The ${me.officeName || "church"} can tell you why.`, `/market?post=${data.id}`);
    }
    return { ok: true as const };
  });

/** The market office's reports (its team only): open first. */
export const marketReports = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch || !me.officeTeam) return { ok: true as const, office: false, officeName: me.officeName, reports: [] };
    return { ok: true as const, office: true, officeName: me.officeName, reports: await reportsFor(sql, me, "", []) };
  });

/** The market office marks a report settled, with a line the person who reported it reads in their request. */
export const marketSettle = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: idOf(rec(input).id), note: text(rec(input).note, 500) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch || !me.officeTeam) return refuse(context.userId, "Tried to settle a Market report without being on the market office's team.", "Only the market office's team can settle reports.");
    const rows = await sql.query<{ thread_id: number | null; reporter_id: string }>(
      "update market_reports set settled_at = now(), settled_by = $3, settled_note = $4 where id = $1 and porch_id = $2 and office_key = $5 and settled_at is null returning thread_id, reporter_id",
      [data.id, me.porch, context.userId, data.note, me.officeKey],
    );
    const report = rows[0];
    if (!report) return { ok: false as const, error: "That report is already settled." };
    if (report.thread_id) {
      await sql.query("insert into office_messages (thread_id, author_id, body) values ($1, $2, $3)", [report.thread_id, context.userId, ["Settled.", data.note].filter(Boolean).join(" ").slice(0, 2000)]);
      await sql.query("update office_threads set status = 'answered', seen_at = coalesce(seen_at, now()) where id = $1 and porch_id = $2", [report.thread_id, me.porch]);
    }
    const { notifyPeople } = await import("@/lib/porch/push.server");
    await notifyPeople(sql, [report.reporter_id], me.officeName, "Your Market report is settled.", `/offices/${me.officeKey}`);
    return { ok: true as const };
  });

// ---- the Lead admin's settings (Manage → Tour → Porch Market) ------------------------------------------------------
export const marketSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch || !me.lead) return refuse(context.userId, "Tried to open Porch Market settings without being the Lead admin.", "Only the Lead admin can change Porch Market.");
    const rows = await sql.query<{ is_on: unknown; office_key: string | null; rules: string }>("select is_on, office_key, rules from market_settings where porch_id = $1", [me.porch]);
    const offices = await sql.query<{ key: string; name: string }>("select key, name from offices where porch_id = $1 and removed_at is null order by sort, name", [me.porch]);
    const office = rows[0]?.office_key && offices.some((o) => o.key === rows[0]?.office_key) ? (rows[0]?.office_key ?? "") : "";
    return {
      ok: true as const,
      on: yes(rows[0]?.is_on) && Boolean(office),
      officeKey: office,
      rules: rows[0]?.rules?.trim() ? rows[0].rules : DEFAULT_RULES,
      offices: offices.map((o) => ({ key: o.key, name: o.name })),
    };
  });

export const saveMarketSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ on: rec(input).on === true, officeKey: keyOf(rec(input).officeKey), rules: text(rec(input).rules, 3000) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch || !me.lead) return refuse(context.userId, "Tried to change Porch Market settings without being the Lead admin.", "Only the Lead admin can change Porch Market.");
    if (data.officeKey) {
      const office = await sql.query("select 1 from offices where porch_id = $1 and key = $2 and removed_at is null", [me.porch, data.officeKey]);
      if (!office.length) return { ok: false as const, error: "Choose one of your church's offices." };
    }
    if (data.on && !data.officeKey) return { ok: false as const, error: "Choose the office that handles Market problems first." };
    if (data.on && !data.rules) return { ok: false as const, error: "Write the Market rules first." };
    await sql.query(
      `insert into market_settings (porch_id, is_on, office_key, rules, updated_by, updated_at) values ($1, $2, $3, $4, $5, now())
       on conflict (porch_id) do update set is_on = excluded.is_on, office_key = excluded.office_key, rules = excluded.rules, updated_by = excluded.updated_by, updated_at = now()`,
      [me.porch, data.on, data.officeKey || null, data.rules || DEFAULT_RULES, context.userId],
    );
    return { ok: true as const };
  });

/** Manage → Overview: Market activity (numbers only). */
export const marketOverview = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const me = await whoIs(sql, context.userId);
    if (!me.porch || !me.on || !(me.lead || me.moderator || me.officeTeam)) return { ok: true as const, on: false, postsThisWeek: 0, openReports: 0, officeName: "" };
    const rows = await sql.query<{ posts: number; reports: number }>(
      `select (select count(*)::int from market_posts where porch_id = $1 and created_at > now() - interval '7 days') as posts,
              (select count(*)::int from market_reports where porch_id = $1 and office_key = $2 and settled_at is null) as reports`,
      [me.porch, me.officeKey],
    );
    return { ok: true as const, on: true, postsThisWeek: Number(rows[0]?.posts ?? 0), openReports: Number(rows[0]?.reports ?? 0), officeName: me.officeName };
  });

// ---- the bell ------------------------------------------------------------------------------------------------------
export type MarketNews = { messages: number; reports: number; ending: number; officeName: string };

/** For the bell: people who messaged about my posts since I last looked, open reports for the market office, my posts ending soon. */
export async function marketNews(sql: Sql, userId: string): Promise<MarketNews | null> {
  const me = await whoIs(sql, userId);
  if (!me.porch || !me.on) return null;
  const rows = await sql.query<{ messages: number; reports: number; ending: number }>(
    `select (select count(*)::int from market_contacts c join market_posts p on p.id = c.post_id
               where p.porch_id = $1 and p.author_id = $2
                 and c.created_at > coalesce((select seen_at from market_seen where porch_id = $1 and user_id = $2), now() - interval '7 days')) as messages,
            case when $3::boolean then (select count(*)::int from market_reports where porch_id = $1 and office_key = $4 and settled_at is null) else 0 end as reports,
            (select count(*)::int from market_posts where porch_id = $1 and author_id = $2 and status = 'open' and hidden_at is null
               and expires_at is not null and expires_at > now() and expires_at <= now() + interval '3 days') as ending`,
    [me.porch, userId, me.officeTeam, me.officeKey],
  );
  const news = { messages: Number(rows[0]?.messages ?? 0), reports: Number(rows[0]?.reports ?? 0), ending: Number(rows[0]?.ending ?? 0), officeName: me.officeName };
  return news.messages || news.reports || news.ending ? news : null;
}

/** Opening the bell counts as seeing who messaged about my posts. */
export async function marketNewsSeen(sql: Sql, userId: string) {
  const me = await whoIs(sql, userId);
  if (!me.porch) return;
  await sql.query(
    "insert into market_seen (porch_id, user_id, seen_at) values ($1, $2, now()) on conflict (porch_id, user_id) do update set seen_at = now()",
    [me.porch, userId],
  );
}
