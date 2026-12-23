import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";

/** The bell: reactions, replies and questions for you, newest first. */
const rec = (input: unknown): Record<string, unknown> => (input && typeof input === "object" ? (input as Record<string, unknown>) : {});

async function shownTo(sql: Sql, userId: string) {
  const rows = await sql.query<{ is_founder: unknown }>("select is_porch_admin($1) as is_founder", [userId]);
  const f = rows[0]?.is_founder;
  const founder = f === true || f === 1 || f === "1" || f === "t" || f === "true";
  const flag = await sql.query<{ enabled: boolean }>("select enabled from app_flags where key = 'bell' and porch_id = my_porch($1)", [userId]).catch(() => []);
  const live = Boolean(flag[0]?.enabled);
  // 23 Dec 2026: anyone with public-porch comment news (a porch's admins, someone replied to) sees the bell too.
  const comments = founder || live ? [] : await sql.query("select 1 from notifications where user_id = $1 and kind in ('comment', 'comment-reply') and porch_id = my_porch($1) limit 1", [userId]);
  return { show: founder || live || comments.length > 0, founder, live };
}

export type BellNote = {
  id: number;
  /** 23 Dec 2026: "comment" (new comments on a public post your porch made, grouped) and "comment-reply" (a reply to your comment). */
  kind: "reaction" | "reply" | "question" | "comment" | "comment-reply";
  target: "post" | "reply";
  postId: number;
  refId: number;
  reaction: string;
  snippet: string;
  seen: boolean;
  at: string;
  actorId: string;
  actorName: string;
  actorImage: string;
  /** How many comments one "comment" line stands for. */
  many: number;
};

export const bellCount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const who = await shownTo(sql, context.userId);
    // Lead and Membership admins: people waiting to join their church count on the bell until
    // they're let in or declined (Stage 5d: waitingCountFor is 0 for every other level).
    let waiting = 0;
    try {
      const { waitingCountFor } = await import("@/lib/porch/membership");
      waiting = await waitingCountFor(sql, context.userId);
    } catch {
      waiting = 0;
    }
    // 10 Dec 2026: the platform owner also sees porches waiting for approval on the bell.
    let porchesWaiting = 0;
    try {
      const { platformWaitingFor } = await import("@/lib/porch/platform");
      porchesWaiting = await platformWaitingFor(sql, context.userId);
    } catch {
      porchesWaiting = 0;
    }
    if (!who.show && !waiting && !porchesWaiting) return { show: false as const, unread: 0 };
    const rows = await sql.query<{ n: number }>("select count(*)::int as n from notifications where user_id = $1 and not seen and porch_id = my_porch($1)", [context.userId]);
    return { show: true as const, unread: Number(rows[0]?.n ?? 0), waiting, porchesWaiting, founder: who.founder, live: who.live };
  });

export const bellNotes = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ before: typeof rec(input).before === "string" ? String(rec(input).before).slice(0, 40) : "" }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    if (!(await shownTo(sql, context.userId)).show) return { ok: false as const, notes: [] as BellNote[], more: false };
    const params: unknown[] = [context.userId];
    if (data.before) params.push(data.before);
    const rows = await sql.query<{
      id: number; kind: string; target: string; post_id: number; ref_id: number; reaction: string; snippet: string; seen: unknown; at: string;
      actor_id: string; actor_name: string | null; actor_image: string | null; many: number | null;
    }>(
      `select n.id, n.kind, n.target, n.post_id, n.ref_id, n.reaction, n.snippet, n.seen,
              to_char(n.created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at,
              n.actor_id, n.many,
              -- Public-porch comments come from other churches too: the username only, never the full name or picture.
              case when n.kind in ('comment', 'comment-reply') then comment_name(n.actor_id) else p.display_name end as actor_name,
              case when n.kind in ('comment', 'comment-reply') then null else p.image_url end as actor_image
       from notifications n left join profiles p on p.user_id = n.actor_id
       where n.user_id = $1 and n.porch_id = my_porch($1) ${data.before ? "and n.created_at < $2::timestamptz" : ""}
       order by n.created_at desc limit 61`,
      params,
    );
    const notes: BellNote[] = rows.slice(0, 60).map((r) => ({
      id: Number(r.id),
      kind: r.kind as BellNote["kind"],
      target: r.target === "reply" ? "reply" : "post",
      postId: Number(r.post_id),
      refId: Number(r.ref_id),
      reaction: r.reaction,
      snippet: r.snippet,
      seen: r.seen === true || r.seen === "t" || r.seen === 1,
      at: r.at,
      actorId: r.actor_id,
      actorName: (r.actor_name ?? "").trim() || "Someone",
      actorImage: r.actor_image ?? "",
      many: Math.max(1, Number(r.many ?? 1)),
    }));
    return { ok: true as const, notes, more: rows.length > 60 };
  });

/** Opening the list counts as seeing them (the green dots stay until the list closes). */
export const bellSeen = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await sql.query("update notifications set seen = true where user_id = $1 and not seen and porch_id = my_porch($1)", [context.userId]);
    return { ok: true as const };
  });
