// 23 Dec 2026 (JT): comments under a public post. Newest first with "Show more"; one level of replies.
// - Church members who follow the porch get the comment box; everyone else reads, with a short note
//   saying why they can't comment (the server decides that and checks it again on every write).
// - Names are usernames with the writer's church, never full names, and no pictures.
// - Writers edit or delete their own. The porch's admins hide or delete any, and turn comments off.
// - Every comment can be reported (to the porch's moderators and Porchbook).

import { NameLink } from "@/screens/connections/name-link";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { refreshData } from "@/lib/data/store";
import { commentPieces } from "@/lib/porch/comment-links";
import { formatWhen } from "@/lib/porch/model";
import { addComment, deleteComment, editComment, hideComment, reportComment, setPostComments, type PublicComment } from "@/lib/porch/public-comments";
import { COMMENT_BLOCK_WORDS, COMMENT_MAX, type CommentBlock, type PublicPost } from "@/lib/porch/public-porch";
import { act } from "@/ui/act";
import { CardShapes, Chip, Face, Loaded, Said } from "@/ui/parts";
import { freshenPublic, usePublicComments } from "./porch-data";

const PAGE = 20;
const REPLIES_SHOWN = 3;
const REASONS = ["Unkind or hurtful", "Spam or selling", "Not true", "Something else"];

/** The comment count on a post, and the words on its button. */
export function commentsLabel(post: PublicPost) {
  if (post.commentCount) return `${post.commentCount} ${post.commentCount === 1 ? "comment" : "comments"}`;
  return post.commentsOff ? "Comments off" : "Comment";
}

/** After any change: this post's comments, and the counts on every public screen. */
function freshen(postId: number) {
  return Promise.all([refreshData(`porch:comments:${postId}:`), freshenPublic()]);
}

/** A comment's words. Only YouTube, TikTok, Instagram and Bible-site links open; others stay plain. */
function CommentWords({ text }: { text: string }) {
  return (
    <p className="ui-text po-reply-words pc-words">
      {commentPieces(text).map((piece, index) =>
        piece.href ? (
          <a key={index} href={piece.href} target="_blank" rel="noopener noreferrer nofollow ugc">
            {piece.text}
          </a>
        ) : (
          <span key={index}>{piece.text}</span>
        ),
      )}
    </p>
  );
}

/**
 * 24 Dec 2026: the newest two comments, shown on the post wherever it appears (the Public porch, a
 * porch's page, Manage → Public page). Tapping opens all of them, with the box and every control.
 */
export function CommentPreview({ post, onOpen }: { post: PublicPost; onOpen: () => void }) {
  if (!post.latest?.length) return null;
  return (
    <div className="pc-preview">
      <ul className="pc-preview-list" aria-label="Newest comments">
        {post.latest.map((comment) => (
          <li key={comment.id}>
            <p className="pc-preview-who">
              <b>
                <NameLink name={comment.name} />
              </b>
              <small>
                {comment.church ? `${comment.church} · ` : ""}
                <time dateTime={comment.at}>{formatWhen(comment.at)}</time>
              </small>
            </p>
            <CommentWords text={comment.body} />
          </li>
        ))}
      </ul>
      <button type="button" className="po-link pc-preview-all" onClick={onOpen}>
        {post.commentCount > post.latest.length ? `View all ${post.commentCount} comments` : post.commentBlock ? "Open the comments" : "Reply or comment"}
      </button>
    </div>
  );
}

/** Why you can't comment, and where to go next. */
function NoComment({ block, post }: { block: Exclude<CommentBlock, "">; post: PublicPost }) {
  return (
    <p className="pc-note">
      {COMMENT_BLOCK_WORDS[block]}{" "}
      {block === "no-church" ? (
        <Link to="/find" className="pc-note-link">
          Find porches
        </Link>
      ) : block === "not-following" ? (
        <Link to="/porch/$porchId" params={{ porchId: String(post.porchId) }} className="pc-note-link">
          Open {post.porchName}
        </Link>
      ) : null}
    </p>
  );
}

/** The comment box (also used for a reply, and for changing your own comment). */
function CommentBox({
  id,
  label,
  start = "",
  button,
  placeholder,
  onSend,
  onCancel,
}: {
  id: string;
  label: string;
  start?: string;
  button: string;
  placeholder: string;
  onSend: (body: string) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [body, setBody] = useState(start);
  const [busy, setBusy] = useState(false);
  const left = COMMENT_MAX - body.length;
  async function send() {
    setBusy(true);
    const ok = await onSend(body.trim());
    setBusy(false);
    if (ok && !onCancel) setBody("");
  }
  return (
    <form
      className="pc-box"
      onSubmit={(event) => {
        event.preventDefault();
        if (body.trim() && !busy) void send();
      }}
    >
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <textarea id={id} className="ui-field" rows={2} value={body} maxLength={COMMENT_MAX} placeholder={placeholder} onChange={(event) => setBody(event.target.value)} />
      <span className="pc-box-row">
        <span className="pc-left" aria-live="polite">
          {left <= 100 ? `${left} characters left` : ""}
        </span>
        {onCancel ? (
          <button type="button" className="ui-btn is-quiet" onClick={onCancel}>
            Cancel
          </button>
        ) : null}
        <button type="submit" className="ui-btn" disabled={busy || !body.trim()}>
          {busy ? "Sending…" : button}
        </button>
      </span>
    </form>
  );
}

/** Comments under one public post. */
export function CommentsPanel({ post }: { post: PublicPost }) {
  const [limit, setLimit] = useState(PAGE);
  const comments = usePublicComments(post.id, limit);
  // "Show more": ask again with the longer list; what's on screen stays until it comes.
  useEffect(() => {
    if (limit > PAGE) void refreshData(`porch:comments:${post.id}:`);
  }, [limit, post.id]);
  const [said, setSaid] = useState({ text: "", bad: false });
  const [busy, setBusy] = useState(false);

  async function send(body: string, parentId = 0) {
    setSaid({ text: "", bad: false });
    const result = await act("porch:comment", () => addComment({ data: { postId: post.id, parentId, body } }), "Your comment didn't send. Try again.");
    if (!result.ok) {
      setSaid({ text: result.error, bad: true });
      return false;
    }
    await freshen(post.id);
    setSaid({ text: parentId ? "Reply sent." : "Comment sent.", bad: false });
    return true;
  }

  async function switchComments(off: boolean) {
    setBusy(true);
    const result = await act("porch:comments-switch", () => setPostComments({ data: { postId: post.id, off } }), "That didn't change. Try again.");
    setBusy(false);
    setSaid(result.ok ? { text: off ? "Comments are off for this post." : "Comments are on again for this post.", bad: false } : { text: result.error, bad: true });
    if (result.ok) await freshen(post.id);
  }

  return (
    <section className="pc-panel" aria-label={`Comments on ${post.porchName}'s post`}>
      <Loaded state={comments} shapes={<CardShapes count={1} label="Loading the comments" />}>
        {(data) => {
          if (!data.ok) return <p className="pc-note">{data.error}</p>;
          return (
            <>
              {data.block ? (
                <NoComment block={data.block} post={post} />
              ) : (
                <CommentBox id={`pc-new-${post.id}`} label="Your comment" button="Comment" placeholder="Write a comment" onSend={(body) => send(body)} />
              )}
              {!data.block ? <p className="pc-hint">Everyone who sees this post can read your comment, with your username and church.</p> : null}
              <Said text={said.text} bad={said.bad} />
              {data.comments.length ? (
                <ul className="po-replies pc-list">
                  {data.comments.map((comment) => (
                    <CommentRow key={comment.id} comment={comment} post={post} canReply={!data.block} looksAfter={data.moderate || data.owner} onReply={(body) => send(body, comment.id)} />
                  ))}
                </ul>
              ) : (
                <p className="pc-empty">{data.off ? "Comments are off for this post." : "No comments yet."}</p>
              )}
              {data.more ? (
                <button type="button" className="ui-btn is-quiet pc-more" onClick={() => setLimit((n) => n + PAGE)}>
                  Show more
                </button>
              ) : null}
              {data.moderate ? (
                <div className="pc-admin">
                  <span className="pp-hint">You look after {post.porchName}&apos;s comments.</span>
                  <button type="button" className="po-link" disabled={busy} onClick={() => void switchComments(!post.commentsOff)}>
                    {post.commentsOff ? "Turn comments on for this post" : "Turn comments off for this post"}
                  </button>
                </div>
              ) : null}
            </>
          );
        }}
      </Loaded>
    </section>
  );
}

function CommentRow({
  comment,
  post,
  canReply,
  looksAfter,
  onReply,
  reply = false,
}: {
  comment: PublicComment;
  post: PublicPost;
  canReply: boolean;
  looksAfter: boolean;
  onReply: (body: string) => Promise<boolean>;
  reply?: boolean;
}) {
  const [mode, setMode] = useState<"" | "reply" | "edit" | "delete" | "report">("");
  const [reason, setReason] = useState("");
  const [allReplies, setAllReplies] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  const name = comment.name;

  async function run(tag: string, work: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act(`porch:comment-${tag}`, work, "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) {
      setSaid({ text: ("error" in result && result.error) || "That didn't go through. Try again.", bad: true });
      return false;
    }
    setMode("");
    setSaid({ text: done, bad: false });
    await freshen(post.id);
    return true;
  }

  const replies = comment.replies;
  const shown = allReplies ? replies : replies.slice(0, REPLIES_SHOWN);
  return (
    <li className={`po-reply pc-comment${comment.hidden ? " is-hidden" : ""}${reply ? " is-reply" : ""}`}>
      <Face name={comment.name} size={reply ? 28 : 32} />
      <div className="po-reply-in">
        <p className="po-reply-who">
          <b>
            <NameLink name={name} />
          </b>
          <small>
            {comment.church ? `${comment.church} · ` : ""}
            <time dateTime={comment.at}>{formatWhen(comment.at)}</time>
            {comment.edited ? " · edited" : ""}
          </small>
        </p>
        {comment.hidden ? <p className="pc-flag">Hidden: only {comment.mine ? "you and " : "its writer and "}the porch&apos;s admins see it.</p> : null}
        {comment.deleted ? (
          <p className="pc-gone">This comment was deleted.</p>
        ) : mode === "edit" ? (
          <CommentBox
            id={`pc-edit-${comment.id}`}
            label="Change your comment"
            start={comment.body}
            button="Save"
            placeholder="Your comment"
            onCancel={() => setMode("")}
            onSend={(body) => run("edit", () => editComment({ data: { id: comment.id, body } }), "Saved.")}
          />
        ) : (
          <CommentWords text={comment.body} />
        )}
        {comment.deleted || mode === "edit" ? null : (
          <div className="po-actions is-small">
            {canReply && !reply && !comment.hidden ? (
              <button type="button" className="po-link" onClick={() => setMode(mode === "reply" ? "" : "reply")}>
                Reply
              </button>
            ) : null}
            {comment.mine && canReply ? (
              <button type="button" className="po-link" onClick={() => setMode("edit")}>
                Edit
              </button>
            ) : null}
            {comment.mine || looksAfter ? (
              <button type="button" className="po-link" onClick={() => setMode("delete")}>
                Delete
              </button>
            ) : null}
            {looksAfter ? (
              <button type="button" className="po-link" disabled={busy} onClick={() => void run(comment.hidden ? "show" : "hide", () => hideComment({ data: { id: comment.id, hide: !comment.hidden } }), comment.hidden ? "Shown again." : "Hidden.")}>
                {comment.hidden ? "Show again" : "Hide"}
              </button>
            ) : null}
            {!comment.mine ? (
              <button type="button" className="po-link" onClick={() => setMode("report")}>
                Report
              </button>
            ) : null}
          </div>
        )}
        {mode === "delete" ? (
          <div className="po-confirm">
            <p>{comment.mine ? "Delete your comment?" : `Delete ${name}'s comment for everyone?`}</p>
            <div className="ui-row-start">
              <button type="button" className="ui-btn is-danger" disabled={busy} onClick={() => void run("delete", () => deleteComment({ data: { id: comment.id } }), "Deleted.")}>
                {busy ? "Deleting…" : "Yes, delete"}
              </button>
              <button type="button" className="ui-btn is-quiet" onClick={() => setMode("")}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}
        {mode === "report" ? (
          <div className="po-confirm">
            <p>Report {name}&apos;s comment to {post.porchName}&apos;s admins and Porchbook?</p>
            <span className="ui-chips" role="group" aria-label="Why (optional)">
              {REASONS.map((item) => (
                <Chip key={item} on={reason === item} onClick={() => setReason(reason === item ? "" : item)}>
                  {item}
                </Chip>
              ))}
            </span>
            <div className="ui-row-start">
              <button
                type="button"
                className="ui-btn"
                disabled={busy}
                onClick={() => void run("report", () => reportComment({ data: { id: comment.id, reason } }), "Reported. Thank you: the porch's admins and Porchbook will look at it.")}
              >
                {busy ? "Sending…" : "Report"}
              </button>
              <button type="button" className="ui-btn is-quiet" onClick={() => setMode("")}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}
        {mode === "reply" ? (
          <CommentBox
            id={`pc-reply-${comment.id}`}
            label={`Reply to ${name}`}
            button="Reply"
            placeholder={`Reply to ${name}`}
            onCancel={() => setMode("")}
            onSend={async (body) => {
              const ok = await onReply(body);
              if (ok) setMode("");
              return ok;
            }}
          />
        ) : null}
        <Said text={said.text} bad={said.bad} />
        {shown.length ? (
          <ul className="po-replies pc-list is-replies">
            {shown.map((item) => (
              <CommentRow key={item.id} comment={item} post={post} canReply={canReply} looksAfter={looksAfter} onReply={onReply} reply />
            ))}
          </ul>
        ) : null}
        {replies.length > REPLIES_SHOWN && !allReplies ? (
          <button type="button" className="po-link" onClick={() => setAllReplies(true)}>
            Show all {replies.length} replies
          </button>
        ) : null}
      </div>
    </li>
  );
}
