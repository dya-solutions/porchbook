import { createServerFn } from "@tanstack/react-start";
import { asOwner, getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { ensurePublic } from "@/lib/porch/public-porch";

/**
 * 24 Dec 2026: news for the porches you look after (Lead, Moderator, Public page editor): new
 * comments on a ministry's public posts since you last opened the bell, and reported comments
 * waiting for any porch you look after. A ministry admin in no church, or acting as the ministry,
 * gets it too. (A church's admins also get the grouped "commented on your post" lines.)
 */
export type PorchNews = { porchId: number; name: string; kind: string; comments: number; reports: number };

async function porchNews(sql: Sql, userId: string): Promise<PorchNews[]> {
  await ensurePublic(sql);
  // The admin list is church-locked, and a ministry admin may be in no church: read it for this person only.
  const rows = await asOwner(() =>
    sql.query<{ id: number; name: string; kind: string; comments: number; reports: number }>(
      `select c.id, c.name, c.kind,
              case when c.kind = 'ministry' then (
                select count(*)::int from public_comments k join public_posts pp on pp.id = k.post_id
                 where pp.porch_id = c.id and pp.removed_at is null and k.author_id <> $1
                   and k.deleted_at is null and k.hidden_at is null
                   and k.created_at > coalesce(s.seen_at, now() - interval '7 days')) else 0 end as comments,
              (select count(distinct r.comment_id)::int from public_comment_reports r
                 join public_comments k on k.id = r.comment_id join public_posts pp on pp.id = k.post_id
                where pp.porch_id = c.id and r.handled_at is null and k.deleted_at is null) as reports
         from porches c
         left join public_news_seen s on s.user_id = $1 and s.place = c.id
        where c.status = 'approved'
          and c.id in (select porch_id from porch_admins where user_id = $1)
          and moderates_public($1, c.id)
        order by lower(c.name)`,
      [userId],
    ),
  );
  return rows
    .map((r) => ({ porchId: Number(r.id), name: r.name, kind: r.kind, comments: Number(r.comments ?? 0), reports: Number(r.reports ?? 0) }))
    .filter((r) => r.comments > 0 || r.reports > 0);
}

/** Opening the bell counts as seeing the new comments on the porches you look after. */
async function porchNewsSeen(sql: Sql, userId: string) {
  await ensurePublic(sql);
  await asOwner(() =>
    sql.query(
      `insert into public_news_seen (user_id, place, seen_at)
       select $1, a.porch_id, now() from porch_admins a where a.user_id = $1 and moderates_public($1, a.porch_id)
       on conflict (user_id, place) do update set seen_at = now()`,
      [userId],
    ),
  );
}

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
    const news = await porchNews(sql, context.userId);
    // 24 Dec 2026: Porch Market (people who messaged about my posts, reports for the market office, posts ending soon).
    const { marketNews } = await import("@/lib/porch/market");
    const market = await marketNews(sql, context.userId);
    if (!who.show && !waiting && !porchesWaiting && !news.length && !market) return { show: false as const, unread: 0 };
    const rows = await sql.query<{ n: number }>("select count(*)::int as n from notifications where user_id = $1 and not seen and porch_id = my_porch($1)", [context.userId]);
    return { show: true as const, unread: Number(rows[0]?.n ?? 0), waiting, porchesWaiting, news, market, founder: who.founder, live: who.live };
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
    await porchNewsSeen(sql, context.userId);
    const { marketNewsSeen } = await import("@/lib/porch/market");
    await marketNewsSeen(sql, context.userId);
    return { ok: true as const };
  });
