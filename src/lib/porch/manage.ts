// The Manage dashboard (9 Dec 2026): one place for running a porch. Which sections each admin sees
// follows their level (admin-levels.ts). The server decides; the dashboard only draws what it's told,
// and every action it offers still checks the level again on the server.
//
//   Church, as yourself:
//     Lead admin          Overview, Members, Tour, Offices, Public page, Invite, Settings, Reports
//     Membership admin    Overview, Members, Invite
//     Moderator           Overview, Reports
//     Public page editor  Overview, Public page
//     Office head         Overview, Offices (their own offices only)
//   Ministry (acting as it):
//     Lead admin          Overview, Followers, Public page, Admin team
//     Public page editor  Overview, Public page, Admin team (team messages)
import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { noteAttempt } from "@/lib/porch/guard.server";
import { PHANEROO_PORCH_ID } from "@/lib/porch/phaneroo-only";
import { setupDone } from "@/lib/setup-state";

export type ManageSection = "overview" | "members" | "tour" | "offices" | "public" | "invite" | "settings" | "reports" | "team";
export type ManageLevel = "lead" | "membership" | "moderator" | "public_editor" | null;

const yes = (value: unknown) => value === true || value === "t" || value === "true";

const CHURCH_SECTIONS: Record<string, ManageSection[]> = {
  lead: ["overview", "members", "tour", "offices", "public", "invite", "settings", "reports"],
  membership: ["overview", "members", "invite"],
  moderator: ["overview", "reports"],
  public_editor: ["overview", "public"],
};
// 23 Dec 2026: ministries get Reports too, for reported comments on their public posts.
const MINISTRY_SECTIONS: Record<string, ManageSection[]> = {
  lead: ["overview", "members", "public", "reports", "team"],
  public_editor: ["overview", "public", "reports", "team"],
};

export type ManageAccess = {
  ok: boolean;
  porch: { id: number; name: string; kind: string; status: string; description: string; country: string; phaneroo: boolean } | null;
  /** True while acting as a ministry (or a church's public side). */
  acting: boolean;
  level: ManageLevel;
  /** Offices this person heads (key and name), in their own church. */
  offices: { key: string; name: string }[];
  sections: ManageSection[];
};

/** Who you are managing as, and what you may see. Nobody without a level or an office sees anything. */
export async function accessOf(sql: Sql, userId: string): Promise<ManageAccess> {
  const none: ManageAccess = { ok: false, porch: null, acting: false, level: null, offices: [], sections: [] };
  const acting = await sql.query<{ id: number | null }>(
    "select acting_porch_id as id from profiles where user_id = $1 and acting_porch_id is not null and can_act_as($1, acting_porch_id)",
    [userId],
  );
  const actingId = Number(acting[0]?.id ?? 0);
  const porchRows = await sql.query<{ id: number; name: string; kind: string; status: string; description: string | null; country: string | null }>(
    `select c.id, c.name, c.kind, c.status, c.description, c.country from porches c
      where c.id = ${actingId ? "$1::int" : "my_porch($1)"} and c.status <> 'declined'`,
    actingId ? [actingId] : [userId],
  );
  const row = porchRows[0];
  if (!row) return none;
  const porch = {
    id: Number(row.id),
    name: row.name,
    kind: row.kind,
    status: row.status,
    description: row.description ?? "",
    country: row.country ?? "",
    phaneroo: Number(row.id) === PHANEROO_PORCH_ID,
  };
  if (actingId) {
    const lv = await sql.query<{ level: string }>("select level from porch_admins where porch_id = $1 and user_id = $2", [porch.id, userId]);
    const level = (lv[0]?.level ?? null) as ManageLevel;
    // A church's public side (acting as the church): its public page only.
    const sections = porch.kind === "ministry" ? (MINISTRY_SECTIONS[level ?? ""] ?? []) : level ? (["overview", "public"] as ManageSection[]) : [];
    return { ok: sections.length > 0, porch, acting: true, level, offices: [], sections };
  }
  const lv = await sql.query<{ level: string | null }>(
    "select a.level from porch_admins a where a.user_id = $1 and a.porch_id = my_porch($1) and is_admin_of($1, a.porch_id)",
    [userId],
  );
  const level = (lv[0]?.level ?? null) as ManageLevel;
  const offices = await sql.query<{ key: string; name: string }>(
    "select key, name from offices where head_user_id = $1 and porch_id = my_porch($1) and removed_at is null order by sort, name",
    [userId],
  );
  const sections = [...(CHURCH_SECTIONS[level ?? ""] ?? [])];
  // 16 Dec 2026 (JT): an office head who isn't an admin sees ONLY their own office(s): no Overview,
  // no church-wide numbers. An admin who also heads an office keeps their level's sections plus Offices.
  if (offices.length && !sections.includes("offices")) sections.push("offices");
  return { ok: sections.length > 0, porch, acting: false, level, offices: offices.map((o) => ({ key: o.key, name: o.name })), sections };
}

let ready: Promise<void> | null = null;
export function ensure(sql: Sql) {
  if (setupDone()) return Promise.resolve(); // 22 Dec 2026: already done at this update (setup-all.server.ts)
  ready ??= (async () => {
    // The order of the Tour doors (Manage → Tour). Empty means the usual order.
    await sql.query("alter table porch_settings add column if not exists tour_order text[]");
    // "Get your porch ready": a Lead admin can hide the checklist before it's finished.
    await sql.query("alter table porch_settings add column if not exists setup_hidden boolean not null default false");
    await sql.query("alter table porch_settings add column if not exists accent_chosen boolean not null default false");
    // 16 Dec 2026: the member list shows each person's offices, so the offices table must be set up for
    // churches first (on a new database, Manage can open before any office screen has).
    const { officesReady } = await import("@/lib/porch/offices");
    await officesReady(sql, "");
    const { ensurePublic } = await import("@/lib/porch/public-porch");
    await ensurePublic(sql);
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

export const manageAccess = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await ensure(sql);
    return accessOf(sql, context.userId);
  });

/** Each number is null when this person's level doesn't cover it (16 Dec 2026). */
export type ManageOverview = {
  ok: boolean;
  members: number | null;
  waiting: number | null;
  online: number | null;
  postsThisWeek: number | null;
  newReports: number | null;
  admins: number;
};

/** The Overview cards: numbers only (no names), each for the sections this person can open. */
export const manageOverview = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ManageOverview> => {
    const sql = await getSql();
    await ensure(sql);
    const access = await accessOf(sql, context.userId);
    const empty: ManageOverview = { ok: false, members: 0, waiting: null, online: 0, postsThisWeek: 0, newReports: null, admins: 0 };
    if (!access.ok || !access.porch || !access.sections.includes("overview")) return empty;
    const id = access.porch.id;
    const admins = await sql.query<{ n: number }>("select count(*)::int as n from porch_admins where porch_id = $1", [id]);
    if (access.porch.kind === "ministry") {
      // Followers are counted, never listed here. Public posts are the ministry's only posts.
      const rows = await sql.query<{ followers: number; posts: number }>(
        `select (select count(*)::int from (select user_id from porch_follows where porch_id = $1 union select user_id from porch_admins where porch_id = $1) f) as followers,
                (select count(*)::int from public_posts where porch_id = $1 and removed_at is null and created_at > now() - interval '7 days') as posts`,
        [id],
      );
      return { ok: true, members: Number(rows[0]?.followers ?? 0), waiting: null, online: 0, postsThisWeek: Number(rows[0]?.posts ?? 0), newReports: null, admins: Number(admins[0]?.n ?? 0) };
    }
    const rows = await sql.query<{ members: number; online: number; posts: number }>(
      `select (select count(*)::int from porch_members where porch_id = $1) as members,
              (select count(*)::int from porch_members m join presence s on s.user_id = m.user_id
                 where m.porch_id = $1 and s.status <> 'hidden' and s.last_beat > now() - interval '75 seconds') as online,
              (select count(*)::int from posts where porch_id = $1 and created_at > now() - interval '7 days') as posts`,
      [id],
    ).catch(async () =>
      // No presence table yet on a brand-new database.
      sql.query<{ members: number; online: number; posts: number }>(
        `select (select count(*)::int from porch_members where porch_id = $1) as members, 0 as online,
                (select count(*)::int from posts where porch_id = $1 and created_at > now() - interval '7 days') as posts`,
        [id],
      ),
    );
    const membership = access.sections.includes("members");
    const reports = access.sections.includes("reports");
    // 16 Dec 2026: the numbers follow the level. Members and who's online: Lead and Membership admins.
    // Posts this week: Lead admins and Moderators. Public page editors get only their own sections.
    const posts = access.level === "lead" || access.level === "moderator";
    let waiting: number | null = null;
    if (membership && !access.acting) {
      const w = await sql.query<{ n: number }>("select count(*)::int as n from join_requests where porch_id = $1 and status = 'waiting'", [id]).catch(() => [{ n: 0 }]);
      waiting = Number(w[0]?.n ?? 0);
    }
    let newReports: number | null = null;
    if (reports && !access.acting) {
      const r = await sql.query<{ n: number }>("select count(*)::int as n from trouble_reports where porch_id = $1 and handled_at is null", [id]).catch(() => [{ n: 0 }]);
      newReports = Number(r[0]?.n ?? 0);
    }
    return {
      ok: true,
      members: membership ? Number(rows[0]?.members ?? 0) : null,
      waiting,
      online: membership ? Number(rows[0]?.online ?? 0) : null,
      postsThisWeek: posts ? Number(rows[0]?.posts ?? 0) : null,
      newReports,
      admins: Number(admins[0]?.n ?? 0),
    };
  });

export type ManagedMember = {
  userId: string;
  name: string;
  fullName: string;
  phone: string;
  city: string;
  email: string;
  imageUrl: string | null;
  joinedAt: string;
  level: string | null;
  offices: string;
  you: boolean;
};
export type Follower = { userId: string; name: string; since: string };

/**
 * Members (church: Lead and Membership admins, with their details) or Followers (ministry: Lead
 * admins, public names only, since followers may belong to any church).
 */
export const manageMembers = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await ensure(sql);
    const access = await accessOf(sql, context.userId);
    if (!access.porch || !access.sections.includes("members")) {
      noteAttempt(context.userId, "manage-members", "Tried to open Manage → Members without the level for it.");
      return { ok: false as const, error: "Only Lead and Membership admins see the members.", members: [] as ManagedMember[], followers: [] as Follower[] };
    }
    if (access.porch.kind === "ministry") {
      const rows = await sql.query<{ user_id: string; name: string; since: string }>(
        // Its admins always follow it (Stage 6), so they're listed too.
        `select f.user_id, public_name(f.user_id) as name, to_char(min(f.at) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as since
           from (select user_id, created_at as at from porch_follows where porch_id = $1
                 union all select user_id, null::timestamptz from porch_admins where porch_id = $1) f
          group by f.user_id order by min(f.at) desc nulls last limit 500`,
        [access.porch.id],
      );
      return { ok: true as const, error: "", members: [] as ManagedMember[], followers: rows.map((r) => ({ userId: r.user_id, name: r.name || "Someone", since: r.since ?? "" })) };
    }
    const rows = await sql.query<{
      user_id: string; display_name: string; full_name: string | null; phone: string | null; city: string | null; email: string | null;
      image_url: string | null; joined_at: string; level: string | null; offices: string | null;
    }>(
      `select p.user_id, p.display_name, m.full_name, m.phone, m.city, u.email, p.image_url,
              to_char(m.joined_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as joined_at,
              (select a.level from porch_admins a where a.porch_id = m.porch_id and a.user_id = m.user_id) as level,
              (select coalesce(string_agg(o.name, ', ' order by o.sort), '') from offices o
                 where o.head_user_id = m.user_id and o.porch_id = m.porch_id and o.removed_at is null) as offices
         from porch_members m
         join profiles p on p.user_id = m.user_id
         left join "user" u on u.id = m.user_id
        where m.porch_id = $1
        order by lower(coalesce(nullif(m.full_name, ''), p.display_name))`,
      [access.porch.id],
    );
    return {
      ok: true as const,
      error: "",
      followers: [] as Follower[],
      members: rows.map((r) => ({
        userId: r.user_id,
        name: r.display_name,
        fullName: r.full_name || r.display_name,
        phone: r.phone ?? "",
        city: r.city ?? "",
        email: r.email ?? "",
        imageUrl: r.image_url,
        joinedAt: r.joined_at,
        level: r.level,
        offices: r.offices ?? "",
        you: r.user_id === context.userId,
      })),
    };
  });

/** Manage → Tour: the order of the doors (a church's Lead admin). */
export const setTourOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = input && typeof input === "object" ? (input as { order?: unknown }).order : [];
    const list = Array.isArray(raw) ? raw.map((item) => String(item).replace(/[^a-z0-9]/g, "").slice(0, 20)).filter(Boolean).slice(0, 20) : [];
    return { order: [...new Set(list)] };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql);
    const me = await sql.query<{ admin: unknown }>("select is_porch_admin($1) as admin", [context.userId]);
    if (!yes(me[0]?.admin)) {
      noteAttempt(context.userId, "tour-order", "Tried to change the order of the Tour doors.");
      return { ok: false as const, error: "Only a Lead admin can change the Tour." };
    }
    await sql.query(
      `insert into porch_settings (porch_id, tour_order, updated_at) values (my_porch($1), $2, now())
       on conflict (porch_id) do update set tour_order = excluded.tour_order, updated_at = now()`,
      [context.userId, data.order],
    );
    return { ok: true as const };
  });

// ---------------- 9 Dec 2026: "Get your porch ready" (a new church's checklist) ----------------

export type SetupStep = "country" | "accent" | "public" | "offices" | "tour" | "invite";
export type PorchSetup = { ok: boolean; show: boolean; hidden: boolean; done: Record<SetupStep, boolean> };
const NO_SETUP: PorchSetup = { ok: false, show: false, hidden: false, done: { country: false, accent: false, public: false, offices: false, tour: false, invite: false } };

/**
 * For a church's Lead admin: which of the first steps are done. Each step ticks itself. "Set your
 * country" is a step only for a church that has no country (started before the country was asked);
 * while it's missing the checklist shows even if it was hidden or the other steps are done.
 */
export const manageSetup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<PorchSetup> => {
    const sql = await getSql();
    await ensure(sql);
    const access = await accessOf(sql, context.userId);
    if (!access.ok || !access.porch || access.acting || access.porch.kind !== "church" || access.level !== "lead") return NO_SETUP;
    const id = access.porch.id;
    const rows = await sql.query<{ country: string | null; accent_chosen: unknown; tour_order: unknown; tour_off: unknown; hidden: unknown; description: string | null; photo: unknown; offices: number; others: number }>(
      `select c.country, s.accent_chosen, to_jsonb(s) -> 'tour_order' as tour_order, to_jsonb(s) -> 'tour_off' as tour_off, coalesce(s.setup_hidden, false) as hidden,
              c.description,
              porch_photo_at(c.id) is not null as photo,
              (select count(*)::int from offices o where o.porch_id = c.id and o.removed_at is null) as offices,
              (select count(*)::int from porch_members m where m.porch_id = c.id and m.user_id <> $2) as others
         from porches c left join porch_settings s on s.porch_id = c.id where c.id = $1`,
      [id, context.userId],
    );
    const row = rows[0];
    if (!row) return NO_SETUP;
    const listed = (value: unknown) => Array.isArray(value) && value.length > 0;
    const done: Record<SetupStep, boolean> = {
      country: Boolean((row.country ?? "").trim()),
      accent: row.accent_chosen === true || row.accent_chosen === "t",
      public: Boolean((row.description ?? "").trim()) && (row.photo === true || row.photo === "t"),
      offices: Number(row.offices) > 0,
      tour: listed(row.tour_order) || listed(row.tour_off),
      invite: Number(row.others) > 0,
    };
    const hidden = row.hidden === true || row.hidden === "t";
    const all = Object.values(done).every(Boolean);
    return { ok: true, show: !done.country || (!hidden && !all), hidden, done };
  });

/**
 * Settings → Country: the church's country (from the list). The country it was started with is
 * kept until changed. Numbers its members saved without a code then get that country's code.
 */
export const setPorchCountry = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ country: (input as { country?: unknown } | null)?.country }))
  .handler(async ({ context, data }) => {
    const { knownCountry } = await import("@/lib/porch/countries");
    const country = knownCountry(data.country);
    if (!country) return { ok: false as const, error: "Choose the country from the list." };
    const sql = await getSql();
    await ensure(sql);
    const access = await accessOf(sql, context.userId);
    if (!access.ok || !access.porch || access.acting || access.porch.kind !== "church" || !access.sections.includes("settings")) {
      noteAttempt(context.userId, "porch-country", "Tried to change a church's country.");
      return { ok: false as const, error: "Only your church's Lead admin can set its country." };
    }
    const { asOwner } = await import("@/lib/db");
    await asOwner(() => sql.query("update porches set country = $2 where id = $1", [access.porch!.id, country]));
    const { fixChurchPhones } = await import("@/lib/porch/membership");
    const fixed = await fixChurchPhones(sql, access.porch.id, country);
    return { ok: true as const, country, fixed };
  });

/** Lead admin: hide (or bring back) the checklist. */
export const hideSetup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ hidden: (input as { hidden?: unknown } | null)?.hidden !== false }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql);
    const access = await accessOf(sql, context.userId);
    if (!access.ok || !access.porch || access.acting || access.level !== "lead") return { ok: false as const, error: "Only the Lead admin can do that." };
    await sql.query(
      `insert into porch_settings (porch_id, setup_hidden) values ($1, $2)
       on conflict (porch_id) do update set setup_hidden = excluded.setup_hidden`,
      [access.porch.id, data.hidden],
    );
    return { ok: true as const };
  });

const MAX_PHOTO = 700_000; // base64 of a ~500 KB JPEG (the phone shrinks it first)

/** Manage → Public page: the porch's photo (Lead admins and Public page editors of that porch). */
export const setPorchPhoto = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = (input ?? {}) as { image?: unknown; remove?: unknown };
    const image = typeof raw.image === "string" ? raw.image.replace(/\s/g, "") : "";
    return { image: image.length <= MAX_PHOTO && /^[A-Za-z0-9+/=]+$/.test(image) ? image : "", remove: raw.remove === true };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensure(sql);
    const access = await accessOf(sql, context.userId);
    if (!access.ok || !access.porch || !access.sections.includes("public")) {
      noteAttempt(context.userId, "porch-photo", "Tried to change a porch photo without the level for it.");
      return { ok: false as const, error: "Only this porch's Lead admin or Public page editor can change its photo." };
    }
    const id = access.porch.id;
    const { storeFile, deleteStored } = await import("@/lib/porch/stored-file.server");
    const { asOwner } = await import("@/lib/db");
    // Checked above: this person may change this porch's photo (a ministry's admin isn't one of
    // its members, so the database's church lock would refuse them otherwise).
    const before = await sql.query<{ data: string }>("select data from porch_photo_file($1)", [id]);
    if (data.remove) {
      await asOwner(() => sql.query("delete from porch_photos where porch_id = $1", [id]));
      if (before[0]?.data) await deleteStored(before[0].data);
      return { ok: true as const, photoUrl: "" };
    }
    if (!data.image) return { ok: false as const, error: "That photo couldn't be used. Try another." };
    // 12 Dec 2026: the church's storage allowance (church-storage.server.ts); the old photo stops counting.
    const { roomFor } = await import("@/lib/porch/church-storage.server");
    const full = await roomFor(sql, id, Math.floor((data.image.length * 3) / 4), before[0]?.data ?? null);
    if (full) return { ok: false as const, error: full };
    const stored = await storeFile("porch-photos", new Uint8Array(Buffer.from(data.image, "base64")), "image/jpeg");
    const saved = await asOwner(() => sql.query<{ at: number }>(
      `insert into porch_photos (porch_id, mime, data, updated_at) values ($1, 'image/jpeg', $2, now())
       on conflict (porch_id) do update set data = excluded.data, mime = excluded.mime, updated_at = now()
       returning extract(epoch from updated_at)::bigint as at`,
      [id, stored],
    ));
    if (before[0]?.data && before[0].data !== stored) await deleteStored(before[0].data);
    return { ok: true as const, photoUrl: `/api/porch-photo/${id}?v=${saved[0]?.at ?? Date.now()}` };
  });

/** The photo of the porch Manage is open for ("" when none). */
export const managePhoto = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await ensure(sql);
    const access = await accessOf(sql, context.userId);
    if (!access.ok || !access.porch) return { photoUrl: "" };
    const rows = await sql.query<{ at: number }>("select porch_photo_at($1) as at", [access.porch.id]);
    return { photoUrl: rows[0]?.at ? `/api/porch-photo/${access.porch.id}?v=${rows[0].at}` : "" };
  });
