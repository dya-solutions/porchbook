import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { DEFAULT_THEME, THEMES, type ThemeId } from "@/lib/porch/themes";
import { PHANEROO_PORCH_ID } from "@/lib/porch/phaneroo-only";
import { DEFAULT_ACCENT, isAccent, type AccentId, type LookMode } from "@/lib/porch/brand";

/** The viewer's church porch as the top bar shows it: its name, initials and theme (Stage 4a). */
export type PorchLook = {
  name: string;
  shortName: string;
  initials: string;
  theme: ThemeId;
  admin: boolean;
  tourOff: string[];
  /** 9 Dec 2026: the order of the Tour doors (Manage → Tour). Empty: the usual order. */
  tourOrder: string[];
  member: boolean;
  owner: boolean;
  waiting: boolean;
  /** Stage 4e: the church's accent colour, and this member's own Light or Dark. */
  accent: AccentId;
  mode: LookMode;
  /** 7 Dec 2026: Phaneroo Ministries Mbarara only (Phaneroo's own wording). */
  phaneroo: boolean;
  /** 10 Dec 2026: church or ministry, for wording ("our church" / "our ministry"). */
  kind?: "church" | "ministry";
  /** 24 Dec 2026: Porch Market is switched on (with its office chosen) in this church (market.ts). */
  market?: boolean;
};

/** The Tour doors a porch can switch on or off in Porch settings (Stage 4c). */
export const TOUR_DOORS = [
  { key: "pray", name: "Pray" },
  { key: "events", name: "Events" },
  { key: "groups", name: "Groups" },
  { key: "serve", name: "Serve" },
  { key: "feedback", name: "Feedback" },
  // 24 Dec 2026: switched on in its own settings (an office must be chosen first), not with tour_off.
  { key: "market", name: "Porch Market" },
] as const;
const DOOR_KEYS = new Set<string>(TOUR_DOORS.map((door) => door.key));

function doorList(value: unknown): string[] {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.replace(/[{}"]/g, "").split(",") : [];
  return list.map((item) => String(item).trim()).filter((item) => DOOR_KEYS.has(item));
}

const isTrue = (value: unknown) => value === true || value === "t";

function initialsOf(name: string) {
  const words = name.split(/\s+/).filter((word) => /^[\p{L}\p{N}]/u.test(word));
  return (words.slice(0, 2).map((word) => word[0]).join("") || "P").toUpperCase();
}

export const myPorchLook = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<PorchLook> => {
    const sql = await getSql();
    const rows = await sql.query<{ id: number; name: string; short_name: string; theme: string | null; admin: unknown; tour_off: unknown; tour_order: unknown; status: string; accent: string | null; kind: string | null }>(
      `select p.id, p.name, p.short_name, p.status, p.kind, s.theme, s.tour_off, to_jsonb(s) -> 'tour_order' as tour_order, s.accent, is_porch_admin($1) as admin
         from porches p left join porch_settings s on s.porch_id = p.id
        where p.id = my_porch($1)`,
      [context.userId],
    );
    const row = rows[0];
    const name = row?.name ?? "Porchbook";
    const shortName = row?.short_name || name;
    const theme = (THEMES.some((t) => t.id === row?.theme) ? row?.theme : DEFAULT_THEME) as ThemeId;
    const admin = row?.admin === true || row?.admin === "t";
    const phaneroo = Number(row?.id) === PHANEROO_PORCH_ID;
    // Porch Market: on only with its office chosen (the table may not exist on a brand-new database).
    const market = row && row.kind === "church"
      ? await sql.query<{ on: unknown }>(
          "select coalesce((select s.is_on and exists (select 1 from offices o where o.porch_id = s.porch_id and o.key = s.office_key and o.removed_at is null) from market_settings s where s.porch_id = $1), false) as on",
          [row.id],
        ).catch((error: unknown) => {
          if (/market_settings/.test(String(error))) return [{ on: false }];
          throw error;
        })
      : [{ on: false }];
    const owner = await sql.query<{ owner: unknown; mode: string | null }>(
      "select is_platform_owner($1) as owner, (select look_mode from profiles where user_id = $1) as mode",
      [context.userId],
    );
    return {
      name,
      shortName,
      initials: initialsOf(shortName),
      theme,
      admin,
      tourOff: doorList(row?.tour_off),
      phaneroo,
      kind: row?.kind === "ministry" ? "ministry" : "church",
      tourOrder: doorList(row?.tour_order),
      // Stage 5a: not in a church yet (joins with an invite code), and the platform owner.
      member: Boolean(row),
      owner: isTrue(owner[0]?.owner),
      waiting: row?.status === "waiting",
      accent: isAccent(row?.accent) ? row.accent : DEFAULT_ACCENT,
      mode: owner[0]?.mode === "dark" ? "dark" : "light",
      market: isTrue(market[0]?.on),
    };
  });


/** A porch admin switches Tour doors on or off for everyone in the porch (Stage 4c). */
export const setTourDoors = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ off: doorList(input && typeof input === "object" ? (input as { off?: unknown }).off : []) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await sql.query<{ admin: unknown }>("select is_porch_admin($1) as admin", [context.userId]);
    if (!isTrue(me[0]?.admin)) return { ok: false as const, error: "Only a porch admin can change the Tour." };
    if (data.off.filter((key) => key !== "market").length >= TOUR_DOORS.length - 1) return { ok: false as const, error: "Keep at least one door on the Tour." };
    await sql.query(
      `insert into porch_settings (porch_id, tour_off, updated_at) values (my_porch($1), $2, now())
       on conflict (porch_id) do update set tour_off = excluded.tour_off, updated_at = now()`,
      [context.userId, data.off],
    );
    return { ok: true as const };
  });

/** A porch admin chooses the church's accent colour (Stage 4e, Porch settings). */
export const setPorchAccent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const accent = input && typeof input === "object" ? (input as { accent?: unknown }).accent : "";
    return { accent: isAccent(accent) ? accent : null };
  })
  .handler(async ({ context, data }) => {
    if (!data.accent) return { ok: false as const, error: "Choose an accent colour." };
    const sql = await getSql();
    const me = await sql.query<{ admin: unknown }>("select is_porch_admin($1) as admin", [context.userId]);
    if (!isTrue(me[0]?.admin)) return { ok: false as const, error: "Only a porch admin can change the accent colour." };
    await sql.query(
      `insert into porch_settings (porch_id, accent, updated_at) values (my_porch($1), $2, now())
       on conflict (porch_id) do update set accent = excluded.accent, updated_at = now()`,
      [context.userId, data.accent],
    );
    // 9 Dec 2026: "Get your porch ready" ticks step 1 once the Lead admin has chosen a colour
    // (a new church starts with one already, so having an accent isn't enough).
    await sql.query("alter table porch_settings add column if not exists accent_chosen boolean not null default false");
    await sql.query("update porch_settings set accent_chosen = true where porch_id = my_porch($1)", [context.userId]);
    return { ok: true as const };
  });

/** Each member chooses Light or Dark for themselves (Stage 4e, Your account). */
export const setMyLookMode = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const mode = input && typeof input === "object" ? (input as { mode?: unknown }).mode : "";
    return { mode: mode === "dark" ? ("dark" as const) : ("light" as const) };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const done = await sql.query<{ user_id: string }>("update profiles set look_mode = $2 where user_id = $1 returning user_id", [context.userId, data.mode]);
    if (!done.length) return { ok: false as const, error: "Your profile isn't ready yet." };
    return { ok: true as const, mode: data.mode };
  });
