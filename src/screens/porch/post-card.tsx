// R2 (16 Dec 2026): one post on My porch (design-reference/Porch.dc.html, in the brand look). Every
// action answers ("Saved", the reply appearing, or a clear error) and the feed freshens after it.
//
// What a post shows: who wrote it (their page, and Message / Call when it isn't you), the room, the words
// (long ones fold with Keep reading), a photo (tap for full screen), a link to a public post it shares,
// "Asked to" for a question put to one person, the four reactions, who noticed it, and its replies.
// Your own post has a "⋯" menu: Pin, Edit, Lock replies, Remove. Moderators can remove anyone's post.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { PbIcon } from "@/components/porch/pb-shell";
import { W } from "@/components/porch/words";
// Still used by Calls (R7) and Chat (R3): the call button and the full-screen photo viewer.
import { CallButton } from "@/screens/calls/call-button";
import { PhotoViewer } from "@/components/porch/photo-viewer";
import { useLite } from "@/lib/porch/lite";
import { playDropSound } from "@/lib/porch/button-sound-play";
import {
  addComment,
  deleteComment,
  deletePost,
  pinPost,
  setCommentReaction,
  setReaction,
  toggleLock,
  updateComment,
  updatePost,
} from "@/lib/porch/api";
import { REACTIONS, REACTION_META, ROOMS, ROOM_META, formatWhen, type Comment, type Post, type ReactionKind, type ReactionSummary, type Room } from "@/lib/porch/model";
import type { Seed } from "@/frame/frame-data";
import { act } from "@/ui/act";
import { Chip, Face, LinkedText, Said } from "@/ui/parts";
import { freshenPost } from "./porch-data";

export const ROOM_ICON: Record<Room, string> = { proclaim: "star", inform: "bulb", ask: "ask" };

type Props = {
  post: Post;
  me: string;
  seed: Seed;
  moderator: boolean;
  /** The post as it is after a change (null: it's gone). */
  onFresh?: (post: Post | null) => void;
  /** Opened from the bell: its replies show straight away. */
  repliesOpen?: boolean;
};

/** Reactions shown at once, before the server has answered. */
function flip(list: ReactionSummary[], kind: ReactionKind): ReactionSummary[] {
  const all = REACTIONS.map((k) => list.find((r) => r.kind === k) ?? { kind: k, count: 0, mine: false });
  return all.map((r) => (r.kind === kind ? { ...r, mine: !r.mine, count: Math.max(0, r.count + (r.mine ? -1 : 1)) } : r));
}

function Reactions({ list, onReact, label }: { list: ReactionSummary[]; onReact: (kind: ReactionKind) => void; label: string }) {
  return (
    <div className="po-reacts" role="group" aria-label={label}>
      {REACTIONS.map((kind, index) => {
        const summary = list.find((r) => r.kind === kind);
        const count = summary?.count ?? 0;
        const on = summary?.mine ?? false;
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={on}
            aria-label={`${REACTION_META[kind].label}${count ? `, ${count}` : ""}`}
            className={`po-react${on ? " is-on" : ""}`}
            onClick={() => onReact(kind)}
          >
            {index === 0 ? <PbIcon name="heart" size={16} /> : null}
            {REACTION_META[kind].label}
            {count > 0 ? <span className="po-num">{count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** "You, Ruth and 3 others" under a post. */
export function noticedLine(names: string[], total: number, you: string, mine: boolean): string {
  const others = names.filter((name) => name && name !== you.trim());
  const ordered = mine ? ["You", ...others] : names.filter(Boolean);
  const shown = ordered.slice(0, 3);
  const more = Math.max(0, total - shown.length);
  const parts = more > 0 ? [...shown, `${more} ${more === 1 ? "other" : "others"}`] : shown;
  if (parts.length <= 1) return parts[0] ?? "";
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")}, and ${parts.at(-1)}`;
}

/** Long words fold to six lines, with Keep reading. */
function PostWords({ text }: { text: string }) {
  const long = text.length > 320 || text.split("\n").length > 8;
  const [open, setOpen] = useState(false);
  if (!text) return null;
  return (
    <div>
      <LinkedText text={text} className={`po-words${long && !open ? " is-folded" : ""}`} />
      {long && !open ? (
        <button type="button" className="po-link" onClick={() => setOpen(true)}>
          Keep reading
        </button>
      ) : null}
    </div>
  );
}

/** A post's photo: tap to see it full screen. In Lite (saving data), tap to load it first. */
export function PostPhoto({ src, title }: { src: string; title: string }) {
  const lite = useLite();
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  if (lite && !loaded) {
    return (
      <button type="button" className="po-photo-wait" onClick={() => setLoaded(true)}>
        <PbIcon name="photo" size={18} /> Photo · <b>tap to load</b>
      </button>
    );
  }
  return (
    <>
      <button type="button" className="po-photo" aria-label="See the photo full screen" onClick={() => setOpen(true)}>
        <img src={src} alt="" loading="lazy" decoding="async" draggable={false} onContextMenu={(event) => event.preventDefault()} />
      </button>
      {open ? <PhotoViewer src={src} title={title} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function PostCard({ post, me, seed, moderator, onFresh, repliesOpen = false }: Props) {
  const mine = post.authorId === me;
  const askedMe = post.askedTo?.id === me;
  const waiting = Boolean(post.askedTo) && !post.answered;
  const closedToMe = waiting && !askedMe;
  const answer = post.askedTo && post.answered ? post.comments.find((c) => c.authorId === post.askedTo?.id) : undefined;
  const replies = answer ? post.comments.filter((c) => c.id !== answer.id) : post.comments;

  const [reacts, setReacts] = useState<ReactionSummary[] | null>(null);
  useEffect(() => setReacts(null), [post.reactions]);
  const [said, setSaid] = useState({ text: "", bad: false });
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [showReplies, setShowReplies] = useState(repliesOpen);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState<string[]>([]);
  const replyBox = useRef<HTMLTextAreaElement>(null);
  const menuBox = useRef<HTMLDivElement>(null);

  // A reply that has arrived replaces its "Sending…" copy.
  useEffect(() => {
    setSending((list) => list.filter((text) => !post.comments.some((c) => c.authorId === me && c.body.trim() === text)));
  }, [post.comments, me]);

  // The "⋯" menu closes when you tap anywhere else.
  useEffect(() => {
    if (!menu) return;
    const away = (event: PointerEvent) => {
      if (!menuBox.current?.contains(event.target as Node)) setMenu(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [menu]);

  const tell = (text: string, bad = false) => setSaid({ text, bad });
  const fresh = () => freshenPost(post.id, onFresh);

  async function run(where: string, work: () => Promise<{ ok: boolean }>, fallback: string, done = "") {
    setBusy(true);
    tell("");
    const result = await act(`porch:${where}`, work, fallback);
    setBusy(false);
    if (!result.ok) {
      tell("error" in result ? result.error : fallback, true);
      return false;
    }
    if (done) tell(done);
    await fresh();
    return true;
  }

  async function react(kind: ReactionKind) {
    playDropSound();
    setReacts((now) => flip(now ?? post.reactions, kind));
    const result = await act("porch:react", () => setReaction({ data: { postId: post.id, kind, ...seed } }), "Your reaction didn't go through. Try again.");
    if (!result.ok) {
      setReacts(null);
      tell(result.error, true);
      return;
    }
    await fresh();
  }

  function openReplies() {
    setShowReplies(true);
    window.requestAnimationFrame(() => replyBox.current?.focus());
  }

  async function sendReply(event: FormEvent) {
    event.preventDefault();
    const text = reply.trim();
    if (!text || busy) return;
    // The reply shows at once, marked "Sending…"; the box is free again straight away.
    setSending((list) => [...list, text]);
    setReply("");
    setShowReplies(true);
    tell("");
    const result = await act("porch:reply", () => addComment({ data: { postId: post.id, body: text, ...seed } }), "Your reply didn't send. Try again.");
    if (!result.ok) {
      setSending((list) => list.filter((item) => item !== text));
      setReply(text);
      tell(result.error, true);
      return;
    }
    await fresh();
  }

  const meta = [post.authorRole, post.authorTeam].filter(Boolean).join(" · ");
  const shownReacts = reacts ?? post.reactions;

  return (
    <article className="ui-card po-post" aria-label={`Post by ${post.authorName}`}>
      <header className="po-head">
        <Link to="/people/$userId" params={{ userId: post.authorId }} className="po-who">
          <Face id={post.authorId} name={post.authorName} imageUrl={post.authorImage} />
          <span className="po-who-words">
            <b>{post.authorName}</b>
            <small>
              <span className={`po-room is-${post.room}`}>{ROOM_META[post.room].label}</span>
              {meta ? ` · ${meta}` : ""}
              {" · "}
              <time dateTime={post.createdAt}>{formatWhen(post.createdAt)}</time>
              {post.editedAt ? " · edited" : ""}
              {post.pinned ? " · pinned" : ""}
            </small>
          </span>
        </Link>
        {!mine ? (
          <>
            <CallButton userId={post.authorId} name={post.authorName} />
            <Link to="/messages/$userId" params={{ userId: post.authorId }} className="ui-iconbtn" aria-label={`Message ${post.authorName}`}>
              <PbIcon name="chat" size={18} />
            </Link>
          </>
        ) : !editing ? (
          <div ref={menuBox} className="po-menu-wrap">
            <button type="button" className="ui-iconbtn" aria-label="More for this post" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((open) => !open)}>
              <span aria-hidden="true" className="po-dots">⋯</span>
            </button>
            {menu ? (
              <div className="po-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy}
                  onClick={() => {
                    setMenu(false);
                    void run("pin", () => pinPost({ data: { id: post.id } }), "That didn't pin. Try again.", post.pinned ? "Unpinned." : "Pinned to the top.");
                  }}
                >
                  {post.pinned ? "Unpin" : "Pin"}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setEditing(true);
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy}
                  onClick={() => {
                    setMenu(false);
                    void run("lock", () => toggleLock({ data: { postId: post.id } }), "That didn't change. Try again.", post.locked ? "Replies are open again." : "Replies are locked.");
                  }}
                >
                  {post.locked ? "Unlock replies" : "Lock replies"}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="is-danger"
                  onClick={() => {
                    setMenu(false);
                    setRemoving(true);
                  }}
                >
                  Remove
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </header>

      {editing ? (
        <EditPost
          post={post}
          onCancel={() => setEditing(false)}
          onSave={async (body, room) => {
            if (await run("edit", () => updatePost({ data: { id: post.id, body, room } }), "Your changes didn't save. Try again.", "Saved.")) setEditing(false);
          }}
          busy={busy}
        />
      ) : (
        <>
          <PostWords text={post.body.trim()} />
          {post.photo ? <PostPhoto src={post.photo} title={post.authorName} /> : null}
          {post.sharedPublicPostId ? (
            <Link to="/public/$postId" params={{ postId: String(post.sharedPublicPostId) }} className="po-link is-strong">
              Open on the public porch →
            </Link>
          ) : null}
        </>
      )}

      {removing ? (
        <div className="po-confirm" role="alertdialog" aria-label={mine ? "Remove your post" : "Remove this post"}>
          <p>{mine ? "Remove your post? It can't be brought back." : "Remove this post for everyone? It can't be brought back."}</p>
          <div className="ui-row-start">
            <button
              type="button"
              className="ui-btn is-danger"
              disabled={busy}
              onClick={() => void run(mine ? "remove" : "moderate", () => deletePost({ data: { id: post.id } }), "The post wasn't removed. Try again.").then((ok) => ok && setRemoving(false))}
            >
              {busy ? "Removing…" : "Remove"}
            </button>
            <button type="button" className="ui-btn is-quiet" onClick={() => setRemoving(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {post.askedTo ? (
        <p className="po-asked">
          <W k="ask.asked-to" vars={{ name: askedMe ? "you" : post.askedTo.name }}>{"Asked to: {name}"}</W>
          {waiting ? (
            <span>
              {" · "}
              {askedMe ? <W k="ask.awaited">Your answer is awaited</W> : <W k="ask.waiting" vars={{ name: post.askedTo.name }}>{"Waiting for {name}'s answer"}</W>}
            </span>
          ) : null}
        </p>
      ) : null}
      {answer ? (
        <div className="po-answer">
          <p className="po-answer-head">
            <W k="ask.answer-from" vars={{ name: post.askedTo?.name ?? "" }}>{"Answer from {name}"}</W>
          </p>
          <ReplyRow comment={answer} me={me} seed={seed} postMine={false} locked={post.locked} onReply={openReplies} onTell={tell} onFresh={fresh} />
        </div>
      ) : null}

      {closedToMe ? null : <Reactions list={shownReacts} onReact={(kind) => void react(kind)} label="React to this post" />}
      {post.noticedCount > 0 ? <p className="po-noticed">{noticedLine(post.noticed, post.noticedCount, seed.displayName, shownReacts.some((r) => r.mine))}</p> : null}

      {showReplies && (replies.length > 0 || sending.length > 0) ? (
        <ul className="po-replies">
          {replies.map((comment) => (
            <ReplyRow key={comment.id} comment={comment} me={me} seed={seed} postMine={mine} locked={post.locked} onReply={openReplies} onTell={tell} onFresh={fresh} />
          ))}
          {sending.map((text) => (
            <li key={text} className="po-reply is-sending">
              <Face id={me} name={seed.displayName || "You"} imageUrl={seed.imageUrl} size={32} />
              <div className="po-reply-in">
                <p className="po-reply-who">
                  <b>{seed.displayName || "You"}</b> <small>· Sending…</small>
                </p>
                <LinkedText text={text} className="po-reply-words" />
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="po-actions">
        {post.locked || closedToMe ? null : (
          <button type="button" className="po-link" onClick={() => (showReplies && !reply ? setShowReplies(false) : openReplies())}>
            {waiting && askedMe ? "Answer" : `Reply${replies.length > 0 ? ` · ${replies.length}` : ""}`}
          </button>
        )}
        {post.locked ? <span className="po-locked">Replies locked</span> : null}
        {!mine && moderator && !removing ? (
          <button type="button" className="po-link" onClick={() => setRemoving(true)}>
            Remove (moderator)
          </button>
        ) : null}
      </div>

      {showReplies && !post.locked && !closedToMe ? (
        <form onSubmit={sendReply} className="po-reply-form">
          <label className="sr-only" htmlFor={`reply-${post.id}`}>
            {waiting && askedMe ? "Your answer" : "Your reply"}
          </label>
          <textarea
            ref={replyBox}
            id={`reply-${post.id}`}
            className="ui-field"
            rows={1}
            value={reply}
            maxLength={800}
            placeholder={waiting && askedMe ? "Write your answer" : "Write a reply"}
            onChange={(event) => setReply(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && window.matchMedia("(pointer: fine)").matches) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <button type="submit" className="ui-btn" disabled={!reply.trim()}>
            Reply
          </button>
        </form>
      ) : null}
      <Said text={said.text} bad={said.bad} />
    </article>
  );
}

function EditPost({ post, onCancel, onSave, busy }: { post: Post; onCancel: () => void; onSave: (body: string, room: Room) => void; busy: boolean }) {
  const [body, setBody] = useState(post.body.trim());
  const [room, setRoom] = useState<Room>(post.room);
  return (
    <form
      className="po-edit"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(body, room);
      }}
    >
      <label className="sr-only" htmlFor={`edit-${post.id}`}>
        Your post
      </label>
      <textarea id={`edit-${post.id}`} className="ui-field" rows={4} value={body} maxLength={2000} onChange={(event) => setBody(event.target.value)} />
      <div className="ui-chips" role="group" aria-label="Room">
        {ROOMS.map((item) => (
          <Chip key={item} on={room === item} onClick={() => setRoom(item)}>
            <PbIcon name={ROOM_ICON[item]} size={15} />
            {ROOM_META[item].label}
          </Chip>
        ))}
      </div>
      <div className="ui-row-start">
        <button type="submit" className="ui-btn" disabled={busy || (!body.trim() && !post.photo)}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="ui-btn is-quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function ReplyRow({
  comment,
  me,
  seed,
  postMine,
  locked,
  onReply,
  onTell,
  onFresh,
}: {
  comment: Comment;
  me: string;
  seed: Seed;
  postMine: boolean;
  locked: boolean;
  onReply: () => void;
  onTell: (text: string, bad?: boolean) => void;
  onFresh: () => Promise<void>;
}) {
  const mine = comment.authorId === me;
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(comment.body);
  const [busy, setBusy] = useState(false);
  const [reacts, setReacts] = useState<ReactionSummary[] | null>(null);
  useEffect(() => setReacts(null), [comment.reactions]);
  useEffect(() => setBody(comment.body), [comment.body]);

  async function run(where: string, work: () => Promise<{ ok: boolean }>, fallback: string, done = "") {
    setBusy(true);
    onTell("");
    const result = await act(`porch:${where}`, work, fallback);
    setBusy(false);
    if (!result.ok) {
      onTell("error" in result ? result.error : fallback, true);
      return false;
    }
    if (done) onTell(done);
    await onFresh();
    return true;
  }

  async function react(kind: ReactionKind) {
    playDropSound();
    setReacts((now) => flip(now ?? comment.reactions, kind));
    const result = await act("porch:reply-react", () => setCommentReaction({ data: { commentId: comment.id, kind, ...seed } }), "Your reaction didn't go through. Try again.");
    if (!result.ok) {
      setReacts(null);
      onTell(result.error, true);
      return;
    }
    await onFresh();
  }

  return (
    <li className="po-reply">
      <Link to="/people/$userId" params={{ userId: comment.authorId }} aria-label={`${comment.authorName}'s page`}>
        <Face id={comment.authorId} name={comment.authorName} imageUrl={comment.authorImage} size={32} />
      </Link>
      <div className="po-reply-in">
        <p className="po-reply-who">
          <Link to="/people/$userId" params={{ userId: comment.authorId }}>
            <b>{comment.authorName}</b>
          </Link>{" "}
          <small>
            <time dateTime={comment.createdAt}>{formatWhen(comment.createdAt)}</time>
            {comment.editedAt ? " · edited" : ""}
          </small>
          {!mine ? <CallButton userId={comment.authorId} name={comment.authorName} small /> : null}
        </p>
        {editing ? (
          <form
            className="po-edit"
            onSubmit={(event) => {
              event.preventDefault();
              void run("reply-edit", () => updateComment({ data: { id: comment.id, body } }), "Your changes didn't save. Try again.", "Saved.").then((ok) => ok && setEditing(false));
            }}
          >
            <label className="sr-only" htmlFor={`edit-reply-${comment.id}`}>
              Your reply
            </label>
            <textarea id={`edit-reply-${comment.id}`} className="ui-field" rows={2} value={body} maxLength={800} onChange={(event) => setBody(event.target.value)} />
            <div className="ui-row-start">
              <button type="submit" className="ui-btn" disabled={busy || !body.trim()}>
                {busy ? "Saving…" : "Save"}
              </button>
              <button
                type="button"
                className="ui-btn is-quiet"
                onClick={() => {
                  setEditing(false);
                  setBody(comment.body);
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <LinkedText text={comment.body} className="po-reply-words" />
        )}
        <Reactions list={reacts ?? comment.reactions} onReact={(kind) => void react(kind)} label={`React to ${comment.authorName}'s reply`} />
        <div className="po-actions is-small">
          {locked ? null : (
            <button type="button" className="po-link" onClick={onReply}>
              Reply
            </button>
          )}
          {mine && !editing ? (
            <button type="button" className="po-link" onClick={() => setEditing(true)}>
              Edit
            </button>
          ) : null}
          {mine || postMine ? (
            <button type="button" className="po-link" disabled={busy} onClick={() => void run("reply-remove", () => deleteComment({ data: { id: comment.id } }), "The reply wasn't removed. Try again.", "Reply removed.")}>
              Remove
            </button>
          ) : null}
        </div>
      </div>
    </li>
  );
}
