// Stage 7: Branches. A church porch asks to become a branch of another church porch (for example
// "Phaneroo Kampala" under "Phaneroo Ministries"). The main church's Lead admin approves or
// declines, and either side's Lead admin can end the link later.
// A link is public only: "Branch of …" on the branch's public page and in Find porches, the list
// of branches on the main church's page, and (if the main church chooses) its public posts shown
// to its branches' followers. It gives NO access inside the other church: members, phones,
// messages, offices and everything else private stay with each church (the database lock keeps
// every church's private rows to its own members, whatever the link says).
// Members still belong to one church only: a branch member is not a member of the main church.
// One level only: a main church can't itself be a branch, and a branch can't have branches.
import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { noteAttempt } from "@/lib/porch/guard.server";
import { ensurePublic } from "@/lib/porch/public-porch";

function asRecord(input: unknown): Record<string, unknown> {
  return input && typeof input === "object" ? (input as Record<string, unknown>) : {};
}
const place = (town: string | null, country: string | null) => [town, country].filter(Boolean).join(", ");

type ChurchRow = { id: number; name: string; status: string; main_porch_id: number | null; branch_status: string | null };

/** The caller's church, if they are its Lead admin (as themselves, not "continuing as" a ministry). */
async function myLedChurch(sql: Sql, userId: string): Promise<ChurchRow | null> {
  const rows = await sql.query<ChurchRow>(
    `select c.id, c.name, c.status, c.main_porch_id, c.branch_status from porches c
      where c.id = church_of($1) and c.kind = 'church'
        and exists (select 1 from porch_admins a where a.user_id = $1 and a.porch_id = c.id and a.level = 'lead')`,
    [userId],
  );
  return rows[0] ?? null;
}

/** Porch settings → Branches: where this church stands, and the requests waiting for it. */
export const branchPanel = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await ensurePublic(sql);
    const me = await myLedChurch(sql, context.userId);
    if (!me) return { ok: false as const, error: "Only a church's Lead admin manages its branches." };
    const main = me.main_porch_id
      ? (await sql.query<{ id: number; name: string; town: string; country: string }>("select id, name, town, country from porches where id = $1", [me.main_porch_id]))[0]
      : null;
    const others = await sql.query<{ id: number; name: string; town: string; country: string; branch_status: string; status: string }>(
      "select id, name, town, country, branch_status, status from porches where main_porch_id = $1 and branch_status in ('asked', 'linked') order by name",
      [me.id],
    );
    return {
      ok: true as const,
      church: { id: me.id, name: me.name, approved: me.status === "approved" },
      main: main && me.branch_status ? { id: main.id, name: main.name, place: place(main.town, main.country), status: me.branch_status as "asked" | "linked" } : null,
      waiting: others.filter((o) => o.branch_status === "asked").map((o) => ({ id: o.id, name: o.name, place: place(o.town, o.country), approved: o.status === "approved" })),
      branches: others.filter((o) => o.branch_status === "linked").map((o) => ({ id: o.id, name: o.name, place: place(o.town, o.country) })),
    };
  });

/** Lead admins: how many churches are asking to be their branches (for Your account). */
export const branchRequestCount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await ensurePublic(sql);
    const me = await myLedChurch(sql, context.userId);
    if (!me) return { count: 0, lead: false };
    const rows = await sql.query<{ n: number }>("select count(*)::int as n from porches where main_porch_id = $1 and branch_status = 'asked'", [me.id]);
    return { count: Number(rows[0]?.n ?? 0), lead: true };
  });

/** Churches this church could ask to be a branch of (approved, not itself a branch, not itself). */
export const findMainChurches = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input).query;
    return { query: typeof raw === "string" ? raw.trim().slice(0, 60) : "" };
  })
  .handler(async ({ context, data }) => {
    if (data.query.length < 2) return [];
    const sql = await getSql();
    await ensurePublic(sql);
    const me = await myLedChurch(sql, context.userId);
    if (!me) return [];
    const rows = await sql.query<{ id: number; name: string; town: string; country: string }>(
      `select c.id, c.name, c.town, c.country from porches c
        where c.kind = 'church' and c.status = 'approved' and c.id <> $1
          and (c.main_porch_id is null or c.branch_status is null)
          and (c.name ilike $2 or c.short_name ilike $2)
        order by lower(c.name) limit 12`,
      [me.id, `%${data.query.replace(/[%_]/g, "")}%`],
    );
    return rows.map((r) => ({ id: r.id, name: r.name, place: place(r.town, r.country) }));
  });

/** A church's Lead admin asks for their church to become a branch of another church. */
export const askToBeBranch = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ mainId: Number(asRecord(input).mainId) || 0 }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensurePublic(sql);
    const me = await myLedChurch(sql, context.userId);
    if (!me) {
      noteAttempt(context.userId, "branch-ask", "Tried to make a church a branch without being its Lead admin.");
      return { ok: false as const, error: "Only your church's Lead admin can do this." };
    }
    if (me.branch_status) return { ok: false as const, error: "Your church already has a branch link or request. End it first." };
    const hasBranches = await sql.query("select 1 from porches where main_porch_id = $1 and branch_status in ('asked', 'linked') limit 1", [me.id]);
    if (hasBranches.length) return { ok: false as const, error: "Your church has branches of its own, so it can't also be a branch." };
    const main = await sql.query<{ id: number; name: string }>(
      "select id, name from porches where id = $1 and id <> $2 and kind = 'church' and status = 'approved' and (main_porch_id is null or branch_status is null)",
      [data.mainId, me.id],
    );
    if (!main[0]) return { ok: false as const, error: "Choose an approved church that isn't itself a branch." };
    await sql.query("update porches set main_porch_id = $2, branch_status = 'asked', branch_asked_at = now() where id = $1", [me.id, main[0].id]);
    return { ok: true as const, mainName: main[0].name };
  });

/** The main church's Lead admin approves or declines a church's request to be its branch. */
export const decideBranch = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input);
    return { branchId: Number(raw.branchId) || 0, approve: raw.approve === true };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensurePublic(sql);
    const me = await myLedChurch(sql, context.userId);
    const rows = me
      ? await sql.query<{ name: string }>(
          data.approve
            ? "update porches set branch_status = 'linked' where id = $1 and main_porch_id = $2 and branch_status = 'asked' returning name"
            : "update porches set branch_status = null, main_porch_id = null, branch_asked_at = null where id = $1 and main_porch_id = $2 and branch_status = 'asked' returning name",
          [data.branchId, me.id],
        )
      : [];
    if (!rows[0]) {
      noteAttempt(context.userId, "branch-decide", "Tried to decide a branch request for a church they don't lead.");
      return { ok: false as const, error: "Only the main church's Lead admin can decide this." };
    }
    return { ok: true as const, name: rows[0].name };
  });

/** Either side's Lead admin ends a branch link (or the branch cancels its request). */
export const endBranchLink = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ branchId: Number(asRecord(input).branchId) || 0 }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensurePublic(sql);
    const me = await myLedChurch(sql, context.userId);
    const rows = me
      ? await sql.query<{ name: string }>(
          `update porches set branch_status = null, main_porch_id = null, branch_asked_at = null
            where id = $1 and branch_status is not null and (id = $2 or main_porch_id = $2) returning name`,
          [data.branchId, me.id],
        )
      : [];
    if (!rows[0]) {
      noteAttempt(context.userId, "branch-end", "Tried to end a branch link for a church they don't lead.");
      return { ok: false as const, error: "Only the Lead admin of the branch or of the main church can end this link." };
    }
    return { ok: true as const, name: rows[0].name };
  });
