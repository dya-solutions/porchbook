// 23 Dec 2026 (JT): comments on the public porch.
// - Approved members of a church comment, as themselves (username and church, never the full name),
//   on public posts from porches they follow. Anyone with an account can read them. The rule is
//   commentBlock in public-porch.ts, checked here on every write, not just hidden on screen.
// - One level of replies. Up to 500 characters each. Newest first, with "Show more".
// - The posting porch's Lead admins, Moderators and Public page editors hide or delete any comment on
//   its posts and turn comments off for a post or the whole porch. Writers edit or delete their own.
// - Report: to the porch's moderators (Manage → Reports) and the platform owner (Platform), who
//   Hide, Delete or Dismiss. The platform owner can block an account from commenting anywhere.
// - The bell: the porch's admins get one line per post for new comments; a writer hears of replies.
// Church posts inside a church keep their own replies (api.ts); nothing here touches them.
import { createServerFn } from "@tanstack/react-start";
import { asOwner, getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { noteAttempt } from "@/lib/porch/guard.server";
import { isPlatformOwner } from "@/lib/porch/platform";
import { COMMENT_BLOCK_WORDS, COMMENT_MAX, ensurePublic, postsWhere } from "@/lib/porch/public-porch";

const rec = (input: unknown): Record<string, unknown> => (input && typeof input === "object" ? (input as Record<string, unknown>) : {});
const yes = (value: unknown) => value === true || value === "t" || value === "true";
const num = (value: unknown) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 0;
};
const ISO = `'YYYY-MM-DD"T"HH24:MI:SS"Z"'`;
/** A comment's words: spaces tidied, at most two empty lines in a row. Too long is refused, not cut. */
const words = (value: unknown) =>
  typeof value === "string"
    ? value
        .replace(/\r\n?/g, "\n")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : "";
const failed = (error: string) => ({ ok: false as const, error });

export type PublicComment = {
  id: number;
  parentId: number;
  /** "@username" ("A Porchbook member" without one; "A former member" for a deleted account). */
  name: string;
  /** The church they were in when they wrote it ("" when they hide their church). */
  church: string;
  body: string;
  at: string;
  edited: boolean;
  mine: boolean;
  /** Hidden by the porch's admins: only the writer and the admins still see it. */
  hidden: boolean;
  /** Deleted, but kept as a line because it has replies. */
  deleted: boolean;
  replies: PublicComment[];
};

type Row = {
  id: number;
  parent_id: number | null;
  name: string;
  church: string | null;
  body: string;
  at: string;
  edited: unknown;
  mine: unknown;
  hidden: unknown;
  deleted: unknown;
};
const COMMENT_SELECT = `
  select k.id, k.parent_id, comment_name(k.author_id) as name,
         case when coalesce(p.hide_church, false) then null else c.name end as church,
         k.body, to_char(k.created_at at time zone 'utc', ${ISO}) as at,
         (k.edited_at is not null) as edited, (k.author_id = $1) as mine,
         (k.hidden_at is not null) as hidden, (k.deleted_at is not null) as deleted
    from public_comments k
    join profiles p on p.user_id = k.author_id
    left join porches c on c.id = k.church_id`;
const toComment = (row: Row, replies: PublicComment[] = []): PublicComment => ({
  id: Number(row.id),
  parentId: Number(row.parent_id ?? 0),
  name: row.name,
  church: row.church ?? "",
  body: yes(row.deleted) ? "" : row.body,
  at: row.at,
  edited: yes(row.edited),
  mine: yes(row.mine),
  hidden: yes(row.hidden),
  deleted: yes(row.deleted),
  replies,
});

/** The post (if it's on the public porch) with your side of it: may you comment, do you look after it. */
async function postFor(sql: Sql, userId: string, postId: number) {
  const posts = await postsWhere(sql, userId, "pp.id = $2", [postId], 1);
  return posts[0] ?? null;
}

/** A comment and its post, with whether this person may look after it. */
async function commentFor(sql: Sql, userId: string, commentId: number) {
  const rows = await sql.query<{ id: number; post_id: number; porch_id: number; author_id: string; parent_id: number | null; deleted: unknown; hidden: unknown; moderate: unknown }>(
    `select k.id, k.post_id, pp.porch_id, k.author_id, k.parent_id, (k.deleted_at is not null) as deleted, (k.hidden_at is not null) as hidden,
            moderates_public($1, pp.porch_id) as moderate
       from public_comments k join public_posts pp on pp.id = k.post_id and pp.removed_at is null
      where k.id = $2`,
    [userId, commentId],
  );
  const row = rows[0];
  if (!row) return null;
  const owner = await isPlatformOwner(sql, userId);
  return {
    id: Number(row.id),
    postId: Number(row.post_id),
    porchId: Number(row.porch_id),
    authorId: row.author_id,
    parentId: Number(row.parent_id ?? 0),
    deleted: yes(row.deleted),
    hidden: yes(row.hidden),
    mine: row.author_id === userId,
    moderate: yes(row.moderate),
    owner,
  };
}

/** Comments on one public post, newest first (replies oldest first under each). Anyone with an account reads them. */
export const publicComments = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ postId: num(rec(input).postId), limit: Math.min(200, Math.max(1, num(rec(input).limit) || 20)) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensurePublic(sql);
    const post = await postFor(sql, context.userId, data.postId);
    if (!post) return failed("That post isn't on the public porch any more.");
    const sees = post.moderate || (await isPlatformOwner(sql, context.userId));
    // Hidden ones: only the writer and the porch's admins. A deleted one stays as a line only while it has replies.
    const shown = `(k.hidden_at is null or $3::boolean or k.author_id = $1)`;
    const top = await sql.query<Row>(
      `${COMMENT_SELECT}
        where k.post_id = $2 and k.parent_id is null and ${shown}
          and (k.deleted_at is null or exists (select 1 from public_comments r where r.parent_id = k.id and r.deleted_at is null and r.hidden_at is null))
        order by k.created_at desc, k.id desc
        limit $4`,
      [context.userId, data.postId, sees, data.limit + 1],
    );
    const page = top.slice(0, data.limit);
    const replies = page.length
      ? await sql.query<Row>(
          `${COMMENT_SELECT}
            where k.parent_id = any($2::int[]) and k.deleted_at is null and ${shown}
            order by k.created_at, k.id`,
          [context.userId, page.map((r) => r.id), sees],
        )
      : [];
    const comments = page.map((row) => toComment(row, replies.filter((r) => Number(r.parent_id) === Number(row.id)).map((r) => toComment(r))));
    return {
      ok: true as const,
      comments,
      more: top.length > data.limit,
      count: post.commentCount,
      block: post.commentBlock,
      off: post.commentsOff,
      moderate: post.moderate,
      owner: sees && !post.moderate,
    };
  });

/**
 * Tell a church's admins (one bell line per post while unseen) and, for a reply, the person replied to.
 * 24 Dec 2026: a ministry's admins hear through the bell's line for that ministry (notes.ts porchNews),
 * which works whether or not they're in a church, and while they act as the ministry.
 */
async function tellAboutComment(sql: Sql, actorId: string, postId: number, porchId: number, commentId: number, parentId: number, body: string) {
  const snippet = body.replace(/\s+/g, " ").slice(0, 140);
  try {
    await asOwner(async () => {
      await sql.query(
        `with r as (
           select distinct a.user_id from porch_admins a join porches c on c.id = a.porch_id
            where a.porch_id = $1 and a.level in ('lead', 'moderator', 'public_editor') and a.user_id <> $2
              and c.kind = 'church' and in_porch(a.user_id, c.id) and church_of(a.user_id) is not null
         ), up as (
           update notifications n set actor_id = $2, snippet = $3, many = n.many + 1, created_at = now()
             from r where n.user_id = r.user_id and n.kind = 'comment' and n.post_id = $4 and not n.seen
           returning n.user_id
         )
         insert into notifications (user_id, actor_id, kind, target, post_id, ref_id, snippet, porch_id)
         select r.user_id, $2, 'comment', 'post', $4, $4, $3, church_of(r.user_id) from r
          where r.user_id not in (select user_id from up)`,
        [porchId, actorId, snippet, postId],
      );
      if (parentId) {
        await sql.query(
          `insert into notifications (user_id, actor_id, kind, target, post_id, ref_id, snippet, porch_id)
           select k.author_id, $2, 'comment-reply', 'reply', $3, $4, $5, church_of(k.author_id)
             from public_comments k
            where k.id = $1 and k.author_id <> $2 and k.deleted_at is null and church_of(k.author_id) is not null`,
          [parentId, actorId, postId, commentId, snippet],
        );
      }
    });
  } catch (error) {
    // The comment is saved; a missed bell line is logged for the after-update check, not hidden.
    console.error("[comments] the bell line wasn't written:", error instanceof Error ? error.message : String(error));
  }
}

/** Write a comment (or a reply to one). The server checks church, following, blocks and "comments off". */
export const addComment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ postId: num(rec(input).postId), parentId: num(rec(input).parentId), body: words(rec(input).body) }))
  .handler(async ({ context, data }) => {
    if (!data.body) return failed("Write something first.");
    if (data.body.length > COMMENT_MAX) return failed(`A comment can be up to ${COMMENT_MAX} characters. This one has ${data.body.length}.`);
    const sql = await getSql();
    await ensurePublic(sql);
    const post = await postFor(sql, context.userId, data.postId);
    if (!post) return failed("That post isn't on the public porch any more.");
    if (post.commentBlock) {
      noteAttempt(context.userId, "public-comment", `Refused (${post.commentBlock}) on public post ${data.postId}.`);
      return { ...failed(COMMENT_BLOCK_WORDS[post.commentBlock]), block: post.commentBlock };
    }
    if (data.parentId) {
      const parent = await sql.query("select 1 from public_comments where id = $1 and post_id = $2 and parent_id is null and deleted_at is null and hidden_at is null", [data.parentId, data.postId]);
      if (!parent.length) return failed("That comment isn't there any more, so you can't reply to it.");
    }
    const made = await sql.query<{ id: number }>(
      "insert into public_comments (post_id, parent_id, author_id, church_id, body) values ($1, $2, $3, church_of($3), $4) returning id",
      [data.postId, data.parentId || null, context.userId, data.body],
    );
    const id = Number(made[0].id);
    await tellAboutComment(sql, context.userId, data.postId, post.porchId, id, data.parentId, data.body);
    return { ok: true as const, id };
  });

/** Change your own comment's words (while you may still comment there). */
export const editComment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: num(rec(input).id), body: words(rec(input).body) }))
  .handler(async ({ context, data }) => {
    if (!data.body) return failed("Write something first.");
    if (data.body.length > COMMENT_MAX) return failed(`A comment can be up to ${COMMENT_MAX} characters. This one has ${data.body.length}.`);
    const sql = await getSql();
    await ensurePublic(sql);
    const found = await commentFor(sql, context.userId, data.id);
    if (!found || found.deleted) return failed("That comment isn't there any more.");
    if (!found.mine) {
      noteAttempt(context.userId, "public-comment", `Tried to edit someone else's comment ${data.id}.`);
      return failed("You can only edit your own comments.");
    }
    const post = await postFor(sql, context.userId, found.postId);
    if (!post) return failed("That post isn't on the public porch any more.");
    if (post.commentBlock) return failed(COMMENT_BLOCK_WORDS[post.commentBlock]);
    await sql.query("update public_comments set body = $2, edited_at = now() where id = $1", [data.id, data.body]);
    return { ok: true as const };
  });

/** Mark a comment's open reports handled. */
async function closeReports(sql: Sql, commentId: number, userId: string, outcome: "hidden" | "deleted" | "dismissed") {
  await sql.query("update public_comment_reports set handled_at = now(), handled_by = $2, outcome = $3 where comment_id = $1 and handled_at is null", [commentId, userId, outcome]);
}

/** Delete a comment: its writer, the porch's admins, or the platform owner. */
export const deleteComment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: num(rec(input).id) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensurePublic(sql);
    const found = await commentFor(sql, context.userId, data.id);
    if (!found || found.deleted) return failed("That comment isn't there any more.");
    if (!found.mine && !found.moderate && !found.owner) {
      noteAttempt(context.userId, "public-comment", `Tried to delete comment ${data.id} without the right.`);
      return failed("Only the person who wrote it, or the porch's admins, can delete a comment.");
    }
    await sql.query("update public_comments set deleted_at = now(), body = '' where id = $1", [data.id]);
    await closeReports(sql, data.id, context.userId, "deleted");
    return { ok: true as const };
  });

/** Hide (or show again) a comment: the porch's admins and the platform owner. */
export const hideComment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: num(rec(input).id), hide: rec(input).hide !== false }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensurePublic(sql);
    const found = await commentFor(sql, context.userId, data.id);
    if (!found || found.deleted) return failed("That comment isn't there any more.");
    if (!found.moderate && !found.owner) {
      noteAttempt(context.userId, "public-comment", `Tried to hide comment ${data.id} without the right.`);
      return failed("Only the porch's admins can hide comments.");
    }
    await sql.query(`update public_comments set hidden_at = ${data.hide ? "now()" : "null"} where id = $1`, [data.id]);
    if (data.hide) await closeReports(sql, data.id, context.userId, "hidden");
    return { ok: true as const, hidden: data.hide };
  });

/** Report a comment to the porch's moderators and the platform owner. Once per person per comment. */
export const reportComment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: num(rec(input).id), reason: words(rec(input).reason).slice(0, 200) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensurePublic(sql);
    const found = await commentFor(sql, context.userId, data.id);
    if (!found || found.deleted) return failed("That comment isn't there any more.");
    if (found.mine) return failed("You can delete your own comment instead.");
    await sql.query("insert into public_comment_reports (comment_id, reporter_id, reason) values ($1, $2, $3) on conflict (comment_id, reporter_id) do nothing", [data.id, context.userId, data.reason]);
    return { ok: true as const };
  });

/** Comments off (or on) for one post: the porch's admins. */
export const setPostComments = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ postId: num(rec(input).postId), off: rec(input).off === true }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensurePublic(sql);
    const rows = await sql.query("update public_posts pp set comments_off = $3 where pp.id = $1 and pp.removed_at is null and moderates_public($2, pp.porch_id) returning pp.id", [data.postId, context.userId, data.off]);
    if (!rows.length) {
      noteAttempt(context.userId, "public-comment", `Tried to switch comments on post ${data.postId} without the right.`);
      return failed("Only the porch's admins can turn its comments off or on.");
    }
    return { ok: true as const, off: data.off };
  });

/** Comments on all of a porch's public posts (Manage → Public page): read and change. */
export const porchComments = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ porchId: num(rec(input).porchId), off: typeof rec(input).off === "boolean" ? (rec(input).off as boolean) : null }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensurePublic(sql);
    const allowed = await sql.query<{ ok: unknown }>("select moderates_public($1, $2) as ok", [context.userId, data.porchId]);
    if (!yes(allowed[0]?.ok)) {
      if (data.off !== null) noteAttempt(context.userId, "public-comment", `Tried to switch porch ${data.porchId}'s comments without the right.`);
      return failed("Only the porch's admins can turn its comments off or on.");
    }
    if (data.off !== null) {
      await sql.query("insert into porch_settings (porch_id, comments_off) values ($1, $2) on conflict (porch_id) do update set comments_off = excluded.comments_off", [data.porchId, data.off]);
    }
    const rows = await sql.query<{ off: unknown }>("select coalesce((select comments_off from porch_settings where porch_id = $1), false) as off", [data.porchId]);
    return { ok: true as const, off: yes(rows[0]?.off) };
  });

export type CommentReport = {
  commentId: number;
  postId: number;
  porchName: string;
  post: string;
  name: string;
  church: string;
  body: string;
  at: string;
  reasons: string[];
  reports: number;
  reportedAt: string;
  handled: boolean;
  outcome: string;
  hidden: boolean;
  deleted: boolean;
  /** Platform only: the writer's account, to block or unblock them. */
  authorId: string;
  authorBlocked: boolean;
};

/** The porch someone is looking after in Manage: the porch they're acting as, or else their church. */
async function managedPorchId(sql: Sql, userId: string) {
  const rows = await sql.query<{ id: number | null }>(
    "select coalesce((select acting_porch_id from profiles where user_id = $1 and acting_porch_id is not null and can_act_as($1, acting_porch_id)), my_porch($1)) as id",
    [userId],
  );
  return Number(rows[0]?.id ?? 0) || 0;
}

/**
 * Reported comments. "porch": the porch you look after (Manage → Reports). "platform": every porch
 * (the platform owner only). Grouped by comment, newest report first.
 */
export const commentReports = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({
    scope: rec(input).scope === "platform" ? ("platform" as const) : ("porch" as const),
    /** 24 Dec 2026: from the bell, a named porch you look after (checked like the rest). */
    porchId: Math.max(0, Math.floor(Number(rec(input).porchId) || 0)),
  }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensurePublic(sql);
    let porchId = 0;
    if (data.scope === "platform") {
      if (!(await isPlatformOwner(sql, context.userId))) {
        noteAttempt(context.userId, "platform", "Tried to open the platform's comment reports.");
        return { ...failed("Comment reports for every porch are for Porchbook's owners."), reports: [] as CommentReport[] };
      }
    } else {
      porchId = data.porchId || (await managedPorchId(sql, context.userId));
      const allowed = porchId ? await sql.query<{ ok: unknown }>("select moderates_public($1, $2) as ok", [context.userId, porchId]) : [];
      if (!yes(allowed[0]?.ok)) return { ...failed("Comment reports are for the porch's admins."), reports: [] as CommentReport[] };
    }
    const platform = data.scope === "platform";
    const run = () =>
      sql.query<{
        comment_id: number; post_id: number; porch_name: string; post: string; name: string; church: string | null; body: string; at: string;
        reasons: string[] | null; reports: number; reported_at: string; open: number; outcome: string | null; hidden: unknown; deleted: unknown;
        author_id: string; blocked: unknown;
      }>(
        `select k.id as comment_id, k.post_id, c.name as porch_name, left(pp.body, 120) as post, comment_name(k.author_id) as name,
                case when coalesce(pr.hide_church, false) then null else ch.name end as church,
                k.body, to_char(k.created_at at time zone 'utc', ${ISO}) as at,
                array_remove(array_agg(distinct nullif(r.reason, '')), null) as reasons, count(*)::int as reports,
                to_char(max(r.created_at) at time zone 'utc', ${ISO}) as reported_at,
                count(*) filter (where r.handled_at is null)::int as open,
                (array_agg(r.outcome order by r.handled_at desc nulls last))[1] as outcome,
                (k.hidden_at is not null) as hidden, (k.deleted_at is not null) as deleted,
                k.author_id, exists (select 1 from public_comment_blocks b where b.user_id = k.author_id) as blocked
           from public_comment_reports r
           join public_comments k on k.id = r.comment_id
           join public_posts pp on pp.id = k.post_id
           join porches c on c.id = pp.porch_id
           join profiles pr on pr.user_id = k.author_id
           left join porches ch on ch.id = k.church_id
          where ${platform ? "true" : "pp.porch_id = $1"}
          group by k.id, c.name, pp.body, pr.hide_church, ch.name
          order by max(r.created_at) desc
          limit 100`,
        platform ? [] : [porchId],
      );
    // The platform owner works across churches on purpose.
    const rows = platform ? await asOwner(run) : await run();
    const reports: CommentReport[] = rows.map((row) => ({
      commentId: Number(row.comment_id),
      postId: Number(row.post_id),
      porchName: row.porch_name,
      post: row.post,
      name: row.name,
      church: row.church ?? "",
      body: row.body,
      at: row.at,
      reasons: row.reasons ?? [],
      reports: Number(row.reports),
      reportedAt: row.reported_at,
      handled: Number(row.open) === 0,
      outcome: row.outcome ?? "",
      hidden: yes(row.hidden),
      deleted: yes(row.deleted),
      authorId: platform ? row.author_id : "",
      authorBlocked: platform && yes(row.blocked),
    }));
    return { ok: true as const, reports };
  });

/** Hide, Delete or Dismiss a reported comment (the porch's admins or the platform owner). */
export const decideCommentReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const action = String(rec(input).action);
    return { id: num(rec(input).id), action: action === "hide" || action === "delete" ? action : ("dismiss" as "hide" | "delete" | "dismiss") };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensurePublic(sql);
    const found = await commentFor(sql, context.userId, data.id);
    if (!found) return failed("That comment isn't there any more.");
    if (!found.moderate && !found.owner) {
      noteAttempt(context.userId, "public-comment", `Tried to decide a report on comment ${data.id} without the right.`);
      return failed("Only the porch's admins and Porchbook's owners handle reports.");
    }
    const work = async () => {
      if (data.action === "hide") await sql.query("update public_comments set hidden_at = coalesce(hidden_at, now()) where id = $1", [data.id]);
      if (data.action === "delete") await sql.query("update public_comments set deleted_at = coalesce(deleted_at, now()), body = '' where id = $1", [data.id]);
      await closeReports(sql, data.id, context.userId, data.action === "dismiss" ? "dismissed" : data.action === "hide" ? "hidden" : "deleted");
    };
    await (found.moderate ? work() : asOwner(work));
    return { ok: true as const };
  });

/** The platform owner: stop (or allow again) an account commenting anywhere; and the list of blocked accounts. */
export const blockCommenter = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ userId: typeof rec(input).userId === "string" ? String(rec(input).userId).slice(0, 80) : "", block: rec(input).block !== false }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    if (!(await isPlatformOwner(sql, context.userId))) {
      noteAttempt(context.userId, "platform", "Tried to block someone from commenting.");
      return failed("Only Porchbook's owners can block an account from commenting.");
    }
    await ensurePublic(sql);
    if (!data.userId || data.userId === context.userId) return failed("Choose someone else's account.");
    if (data.block) await sql.query("insert into public_comment_blocks (user_id, blocked_by) select user_id, $2 from profiles where user_id = $1 on conflict do nothing", [data.userId, context.userId]);
    else await sql.query("delete from public_comment_blocks where user_id = $1", [data.userId]);
    return { ok: true as const, blocked: data.block };
  });

export const blockedCommenters = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    if (!(await isPlatformOwner(sql, context.userId))) return { ...failed("This list is for Porchbook's owners."), people: [] as { userId: string; name: string; since: string }[] };
    await ensurePublic(sql);
    const rows = await sql.query<{ user_id: string; name: string; since: string }>(
      `select b.user_id, comment_name(b.user_id) as name, to_char(b.created_at at time zone 'utc', ${ISO}) as since from public_comment_blocks b order by b.created_at desc`,
    );
    return { ok: true as const, people: rows.map((r) => ({ userId: r.user_id, name: r.name, since: r.since })) };
  });

