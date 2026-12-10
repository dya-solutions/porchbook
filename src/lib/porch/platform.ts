// 10 Dec 2026 (JT): the platform owner's "Platform" section. Everything here is for platform owners
// only (is_platform_owner); anyone else gets a refusal and the try is noted as a blocked attempt.
// - platformCount: how many porches are waiting for approval (the badge on the Platform tab).
// - platformPorches: every porch, with its status, members, and its admins (no admin stands out).
// - assignLeadAdmin: make someone (by email or username) the Lead admin of a porch.
// - tellOwnersNewPorch: the bell alert and a short email to the owners when a new porch is waiting.
import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { noteAttempt } from "@/lib/porch/guard.server";

const yes = (value: unknown) => value === true || value === "t" || value === "true";
const rec = (input: unknown): Record<string, unknown> => (input && typeof input === "object" ? (input as Record<string, unknown>) : {});

export async function isPlatformOwner(sql: Sql, userId: string) {
  const rows = await sql.query<{ owner: unknown }>("select is_platform_owner($1) as owner", [userId]).catch(() => []);
  return yes(rows[0]?.owner);
}

async function waitingCount(sql: Sql) {
  const rows = await sql.query<{ n: number }>("select count(*)::int as n from porches where status = 'waiting'");
  return Number(rows[0]?.n ?? 0);
}

/** For the Platform tab's badge and the bell: porches waiting for approval (owners only, else 0). */
export async function platformWaitingFor(sql: Sql, userId: string) {
  return (await isPlatformOwner(sql, userId)) ? await waitingCount(sql) : 0;
}

export const platformCount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    if (!(await isPlatformOwner(sql, context.userId))) return { owner: false as const, waiting: 0 };
    return { owner: true as const, waiting: await waitingCount(sql) };
  });

/** Every porch: status, kind, members, and who its admins are. Porches with no admin come first. */
export const platformPorches = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    if (!(await isPlatformOwner(sql, context.userId))) return { ok: false as const, error: "Only the platform owner sees this.", porches: [] };
    // The owner isn't a member of these churches, so this reads as the database owner (counts and
    // admin names only; no member details).
    const { asOwner } = await import("@/lib/db");
    const rows = await asOwner(() =>
      sql.query<{ id: number; name: string; kind: string; status: string; country: string; members: number; lead: string | null; admins: number }>(
        `select p.id, p.name, p.kind, p.status, coalesce(p.country, '') as country,
                (select count(*)::int from porch_members m where m.porch_id = p.id) as members,
                (select string_agg(coalesce(nullif(pr.display_name, ''), pr.username, 'Someone'), ', ' order by a.user_id)
                   from porch_admins a join profiles pr on pr.user_id = a.user_id
                  where a.porch_id = p.id and a.level = 'lead') as lead,
                (select count(*)::int from porch_admins a where a.porch_id = p.id) as admins
           from porches p
          order by case p.status when 'waiting' then 0 when 'approved' then 1 when 'paused' then 2 else 3 end, p.name`,
      ),
    );
    return {
      ok: true as const,
      porches: rows.map((row) => ({
        id: row.id,
        name: row.name,
        kind: row.kind,
        status: row.status,
        country: row.country,
        members: Number(row.members ?? 0),
        lead: row.lead ?? "",
        admins: Number(row.admins ?? 0),
      })),
    };
  });

/**
 * Make someone the Lead admin of a porch. `who` is an email or a username.
 * - A church: they become a member and its Lead admin. Refused if they're in another church
 *   (one church each, decision 39); they must leave it first.
 * - A ministry: they become its Lead admin (ministries have admins, not members).
 * Anyone already an admin there just becomes Lead.
 */
export const assignLeadAdmin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = rec(input);
    return { porchId: Number(raw.porchId) || 0, who: typeof raw.who === "string" ? raw.who.trim().replace(/^@/, "").slice(0, 200) : "" };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    if (!(await isPlatformOwner(sql, context.userId))) {
      noteAttempt(context.userId, "assign-lead", "Tried to assign a Lead admin.");
      return { ok: false as const, error: "Only the platform owner can do that." };
    }
    if (!data.porchId) return { ok: false as const, error: "Choose the porch." };
    if (data.who.length < 2) return { ok: false as const, error: "Type their email or username." };
    const { asOwner } = await import("@/lib/db");
    return asOwner(async () => {
      const porch = (await sql.query<{ id: number; name: string; kind: string; status: string }>("select id, name, kind, status from porches where id = $1", [data.porchId]))[0];
      if (!porch) return { ok: false as const, error: "That porch doesn't exist any more." };
      if (porch.status === "declined") return { ok: false as const, error: `${porch.name} was declined. Approve a new porch instead.` };
      const people = await sql.query<{ user_id: string; name: string; verified: string | null }>(
        `select p.user_id, coalesce(nullif(p.display_name, ''), p.username, 'Someone') as name, p.email_verified_at::text as verified
           from profiles p left join "user" u on u.id = p.user_id
          where lower(coalesce(u.email, p.email, '')) = lower($1) or lower(coalesce(p.username, '')) = lower($1)
          limit 2`,
        [data.who],
      );
      if (!people.length) return { ok: false as const, error: `Nobody on Porchbook has the email or username "${data.who}". They need to sign up first.` };
      if (people.length > 1) return { ok: false as const, error: "That matches more than one account. Use their email instead." };
      const person = people[0];
      if (porch.kind === "church") {
        const other = await sql.query<{ name: string }>(
          "select c.name from porch_members m join porches c on c.id = m.porch_id where m.user_id = $1 and m.porch_id <> $2 limit 1",
          [person.user_id, porch.id],
        );
        if (other[0]) {
          return {
            ok: false as const,
            error: `${person.name} is a member of ${other[0].name}. A person belongs to one church, so they can't lead ${porch.name} until they leave ${other[0].name}.`,
          };
        }
        if (!person.verified) return { ok: false as const, error: `${person.name} hasn't confirmed their email yet. Ask them to do that first.` };
        const { addMember } = await import("@/lib/porch/porch-join");
        await addMember(sql, porch.id, person.user_id);
        await sql.query("update profiles set porch_id = $2 where user_id = $1", [person.user_id, porch.id]);
      }
      if (!person.verified) return { ok: false as const, error: `${person.name} hasn't confirmed their email yet. Ask them to do that first.` };
      await sql.query(
        `insert into porch_admins (porch_id, user_id, added_by, level) values ($1, $2, 'platform owner', 'lead')
         on conflict (porch_id, user_id) do update set level = 'lead'`,
        [porch.id, person.user_id],
      );
      return { ok: true as const, name: person.name, porch: porch.name };
    });
  });

/**
 * A new porch is waiting: tell every platform owner (a phone alert, and a short email). The bell
 * itself counts waiting porches by itself (bellCount). Never throws; never blocks starting a porch.
 */
export async function tellOwnersNewPorch(sql: Sql, porch: { name: string; kind: string; starter: string }) {
  try {
    const { asOwner } = await import("@/lib/db");
    const owners = await asOwner(() =>
      sql.query<{ user_id: string; name: string; email: string | null }>(
        `select o.user_id, coalesce(nullif(p.display_name, ''), 'there') as name, coalesce(u.email, p.email) as email
           from platform_owners o join profiles p on p.user_id = o.user_id left join "user" u on u.id = o.user_id`,
      ),
    );
    if (!owners.length) return;
    const kind = porch.kind === "church" ? "church" : "ministry";
    const line = `${porch.name} (a ${kind}) is waiting for approval${porch.starter ? `, started by ${porch.starter}` : ""}.`;
    const { notifyPeople } = await import("@/lib/porch/push.server");
    await notifyPeople(sql, owners.map((o) => o.user_id), "A new porch is waiting", line, "/platform");
    const { sendNoticeEmail } = await import("@/lib/porch/email.server");
    for (const owner of owners) {
      if (!owner.email) continue;
      await sendNoticeEmail(owner.email, owner.name, `New porch waiting: ${porch.name}`, "A new porch is waiting", [line, "Open Platform in Porchbook to approve or decline it."], {
        label: "Open Platform",
        url: "https://porchbook.app/platform",
      });
    }
  } catch {
    // An alert that fails must never stop someone starting their porch.
  }
}
