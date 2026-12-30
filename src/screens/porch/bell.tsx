// R2 (16 Dec 2026): the bell in the top bar. Its count (new reactions, replies and questions for you,
// people waiting to join for membership admins, porches waiting for the platform owner) is kept fresh by
// the shared clock. Tapping it opens the list, newest first by day; several reactions to one post on one
// day become one line. Tapping a line opens that post, with Back to the list.

import { useMemo, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { refreshData } from "@/lib/data/store";
import { bellSeen, type BellNote, type PorchNews } from "@/lib/porch/notes";
import type { MarketNews } from "@/lib/porch/market";
import { CommentReports } from "@/screens/manage/comment-reports";
import type { Post } from "@/lib/porch/model";
import { useBackLayer } from "@/lib/porch/back-stack";
import { act } from "@/ui/act";
import { Sheet } from "@/ui/sheet";
import { CardShapes, Face, Loaded, Said } from "@/ui/parts";
import { earlierNotes, putPost, useBell, useBellNotes, useCanModerate, useMe, usePost, usePublicPost } from "./porch-data";
import { PostCard } from "./post-card";
import { PublicPostCard } from "./public";

const REACTED: Record<string, [string, string]> = {
  care: ["❤️", "loved"],
  thanks: ["👍", "liked"],
  insight: ["✨", "marked {} Touching"],
  cheer: ["🌊", "marked {} Deep"],
};
type Tab = "all" | "reaction" | "reply" | "question";
const TABS: [Tab, string][] = [
  ["all", "All"],
  ["reaction", "Reactions"],
  ["reply", "Replies"],
  ["question", "Questions"],
];
type Line = { key: string; notes: BellNote[] };
/** 23 Dec 2026: public-porch comments sit with the replies. */
const tabOf = (kind: BellNote["kind"]): Tab => (kind === "comment" || kind === "comment-reply" ? "reply" : kind);
const isPublic = (note: BellNote) => note.kind === "comment" || note.kind === "comment-reply";

function dayOf(at: string) {
  const day = new Date(at);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (day.toDateString() === today.toDateString()) return "Today";
  if (day.toDateString() === yesterday.toDateString()) return "Yesterday";
  return day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}
function ago(at: string) {
  const seconds = (Date.now() - new Date(at).getTime()) / 1000;
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400 && dayOf(at) === "Today") return `${Math.floor(seconds / 3600)} hr${seconds >= 7200 ? "s" : ""} ago`;
  return `${dayOf(at)}, ${new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).toLowerCase()}`;
}

function Sentence({ line }: { line: Line }) {
  const first = line.notes[0];
  const others = line.notes.length - 1;
  const who = (
    <>
      <b>{first.actorName}</b>
      {others > 0 ? (
        <>
          {" "}
          and <b>{others === 1 ? line.notes[1].actorName : `${others} others`}</b>
        </>
      ) : null}
    </>
  );
  if (first.kind === "comment") {
    const more = first.many - 1;
    return (
      <>
        <b>{first.actorName}</b>
        {more > 0 ? (
          <>
            {" "}
            and <b>{more === 1 ? "1 other" : `${more} others`}</b>
          </>
        ) : null}{" "}
        commented on your porch&apos;s public post
      </>
    );
  }
  if (first.kind === "comment-reply") return <>{who} replied to your comment</>;
  if (first.kind === "reply") return <>{who} replied to your post</>;
  if (first.kind === "question") return <>{who} asked you a question</>;
  const place = first.target === "reply" ? "your reply" : "your post";
  const verb = REACTED[first.reaction]?.[1] ?? "reacted to";
  return (
    <>
      {who} {verb.includes("{}") ? verb.replace("{}", place) : `${verb} ${place}`}
    </>
  );
}

/** The bell button (top bar) and its list. Shown only to people it has something for. */
export function Bell() {
  const { id: me } = useMe();
  const bell = useBell(me);
  const [open, setOpen] = useState(false);
  // A tab tapped in the menu bar (still visible below the list) closes it.
  const where = useRouterState({ select: (state) => state.location.pathname });
  useEffect(() => setOpen(false), [where]);
  const count = bell.data?.show ? bell.data : null;
  if (!count) return null;
  const waiting = "waiting" in count ? Number(count.waiting ?? 0) : 0;
  const porches = "porchesWaiting" in count ? Number(count.porchesWaiting ?? 0) : 0;
  const news = "news" in count && Array.isArray(count.news) ? count.news : [];
  const market = "market" in count && count.market ? (count.market as MarketNews) : null;
  const newsCount = news.reduce((n, item) => n + item.comments + item.reports, 0) + (market ? market.messages + market.reports + market.ending : 0);
  const total = count.unread + waiting + porches + newsCount;
  return (
    <>
      <button
        type="button"
        className="po-bell"
        aria-label={total ? `Notifications: ${count.unread + newsCount} new${waiting ? `, ${waiting} waiting to join` : ""}${porches ? `, ${porches} porches waiting` : ""}` : "Notifications"}
        onClick={() => setOpen(true)}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 16v-5a6 6 0 1 1 12 0v5l2 2H4z" />
          <path d="M10 21h4" />
        </svg>
        {total ? <b>{total > 99 ? "99+" : total}</b> : null}
      </button>
      {open ? <BellList me={me} unread={count.unread} waiting={waiting} porches={porches} news={news} market={market} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function BellList({
  me,
  unread,
  waiting,
  porches,
  news,
  market,
  onClose,
}: {
  me: string;
  unread: number;
  waiting: number;
  porches: number;
  news: PorchNews[];
  market: MarketNews | null;
  onClose: () => void;
}) {
  const notes = useBellNotes(me, true);
  const [tab, setTab] = useState<Tab>("all");
  const [earlier, setEarlier] = useState<BellNote[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [said, setSaid] = useState("");
  const [postId, setPostId] = useState(0);
  const [publicId, setPublicId] = useState(0);
  useBackLayer(Boolean(postId), () => setPostId(0), "porch:bell-post");
  useBackLayer(Boolean(publicId), () => setPublicId(0), "porch:bell-public-post");
  // 24 Dec 2026: one porch you look after (its reported comments, and a way to its comments).
  const [newsFor, setNewsFor] = useState<PorchNews | null>(null);
  useBackLayer(Boolean(newsFor), () => setNewsFor(null), "porch:bell-porch-news");
  const newComments = news.some((item) => item.comments > 0) || Boolean(market?.messages);

  // Opening the list counts as seeing them (their dots stay until it closes).
  useEffect(() => {
    if (!unread && !newComments) return;
    void act("porch:bell-seen", () => bellSeen(), "").then((result) => {
      if (result.ok) void refreshData(`porch:bell:${me}`);
    });
  }, [me, unread, newComments]);

  const all = useMemo(() => [...(notes.data?.ok ? notes.data.notes : []), ...earlier], [notes.data, earlier]);
  const days = useMemo(() => {
    const lines: Line[] = [];
    const byKey = new Map<string, Line>();
    for (const note of all.filter((n) => tab === "all" || tabOf(n.kind) === tab)) {
      const key = note.kind === "reaction" ? `r-${note.target}-${note.refId}-${note.reaction}-${dayOf(note.at)}` : `${note.kind}-${note.id}`;
      const found = byKey.get(key);
      if (found) found.notes.push(note);
      else {
        const line = { key, notes: [note] };
        byKey.set(key, line);
        lines.push(line);
      }
    }
    const out: { day: string; lines: Line[] }[] = [];
    for (const line of lines) {
      const day = dayOf(line.notes[0].at);
      if (out.at(-1)?.day !== day) out.push({ day, lines: [] });
      out[out.length - 1].lines.push(line);
    }
    return out;
  }, [all, tab]);

  async function loadEarlier() {
    const last = all.at(-1);
    if (!last) return;
    setSaid("");
    const result = await act("porch:bell-earlier", () => earlierNotes(last.at), "Earlier notifications didn't load. Try again.");
    if (!result.ok) {
      setSaid("error" in result ? result.error : "Earlier notifications didn't load. Try again.");
      return;
    }
    setEarlier((list) => [...list, ...result.notes]);
    setMore(result.more);
  }

  const hasMore = more ?? (notes.data?.ok ? notes.data.more : false);

  return (
    <Sheet
      open
      onClose={onClose}
      title={postId || publicId ? "Post" : newsFor ? newsFor.name : "Notifications"}
      tag="porch:bell"
      head={
        postId || publicId || newsFor ? null : (
          <div className="po-bell-tabs" role="tablist" aria-label="Show">
            {TABS.map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "is-on" : undefined} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </div>
        )
      }
    >
      {newsFor ? (
        <PorchNewsView news={newsFor} onBack={() => setNewsFor(null)} onClose={onClose} />
      ) : publicId ? (
        <OnePublicPost postId={publicId} onBack={() => setPublicId(0)} />
      ) : postId ? (
        <OnePost me={me} postId={postId} onBack={() => setPostId(0)} />
      ) : (
        <div className="po-bell-list">
          {porches ? (
            <Link to={"/platform" as never} className="po-bell-waiting" onClick={onClose}>
              <span>
                <strong>
                  {porches} {porches === 1 ? "porch" : "porches"} waiting for approval
                </strong>
                <small>Approve or decline in Platform</small>
              </span>
              <span className="po-waiting-go">Review</span>
            </Link>
          ) : null}
          {news.map((item) => (
            <button key={item.porchId} type="button" className="po-bell-waiting" onClick={() => setNewsFor(item)}>
              <span>
                <strong>{item.name}</strong>
                <small>
                  {[
                    item.comments ? `${item.comments} new ${item.comments === 1 ? "comment" : "comments"} on its public posts` : "",
                    item.reports ? `${item.reports} reported ${item.reports === 1 ? "comment" : "comments"} to look at` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              <span className="po-waiting-go">Open</span>
            </button>
          ))}
          {market?.messages ? (
            <Link to={"/market" as never} search={{ tab: "mine" } as never} className="po-bell-waiting" onClick={onClose}>
              <span>
                <strong>Porch Market</strong>
                <small>
                  {market.messages} {market.messages === 1 ? "person" : "people"} messaged you about your posts
                </small>
              </span>
              <span className="po-waiting-go">Open</span>
            </Link>
          ) : null}
          {market?.ending ? (
            <Link to={"/market" as never} search={{ tab: "mine" } as never} className="po-bell-waiting" onClick={onClose}>
              <span>
                <strong>Porch Market</strong>
                <small>
                  {market.ending} of your posts {market.ending === 1 ? "ends" : "end"} within 3 days. Renew to keep {market.ending === 1 ? "it" : "them"} up
                </small>
              </span>
              <span className="po-waiting-go">Renew</span>
            </Link>
          ) : null}
          {market?.reports ? (
            <Link to={"/market" as never} search={{ tab: "reports" } as never} className="po-bell-waiting" onClick={onClose}>
              <span>
                <strong>Market reports for the {market.officeName}</strong>
                <small>
                  {market.reports} {market.reports === 1 ? "report" : "reports"} to look at
                </small>
              </span>
              <span className="po-waiting-go">Open</span>
            </Link>
          ) : null}
          {waiting ? (
            <Link to="/manage" search={{ s: "members", f: "waiting" } as never} className="po-bell-waiting" onClick={onClose}>
              <span>
                <strong>
                  {waiting} {waiting === 1 ? "person" : "people"} waiting to join
                </strong>
                <small>Let them in, or decline</small>
              </span>
              <span className="po-waiting-go">Review</span>
            </Link>
          ) : null}
          <Loaded state={notes} shapes={<CardShapes count={2} label="Loading your notifications" />}>
            {() =>
              days.length ? (
                days.map((group) => (
                  <section key={group.day} aria-label={group.day}>
                    <p className="po-section">{group.day}</p>
                    {group.lines.map((line) => {
                      const first = line.notes[0];
                      const fresh = line.notes.some((n) => !n.seen);
                      const mark = first.kind === "reply" || isPublic(first) ? "💬" : first.kind === "question" ? "❓" : (REACTED[first.reaction]?.[0] ?? "❤️");
                      return (
                        <button key={line.key} type="button" className={`po-note${fresh ? " is-new" : ""}`} onClick={() => first.postId && (isPublic(first) ? setPublicId(first.postId) : setPostId(first.postId))}>
                          <span className="po-note-face">
                            <Face id={first.actorId} name={first.actorName} imageUrl={first.actorImage || null} size={44} />
                            <em aria-hidden="true">{mark}</em>
                          </span>
                          <span className="po-note-words">
                            <Sentence line={line} />
                            {first.snippet ? <q>{first.snippet}</q> : null}
                            <small>{ago(first.at)}</small>
                          </span>
                          {fresh ? <span className="po-note-dot" aria-label="New" /> : null}
                        </button>
                      );
                    })}
                  </section>
                ))
              ) : waiting || porches || news.length || market ? null : (
                <p className="po-quiet po-bell-empty">Nothing yet. When someone reacts to your posts, replies, comments or asks you something, it shows here.</p>
              )
            }
          </Loaded>
          {hasMore ? (
            <button type="button" className="ui-btn is-quiet" onClick={() => void loadEarlier()}>
              See earlier
            </button>
          ) : null}
          <Said text={said} bad />
        </div>
      )}
    </Sheet>
  );
}

/** 24 Dec 2026: a porch you look after, from its bell line: reported comments, and its comments. */
function PorchNewsView({ news, onBack, onClose }: { news: PorchNews; onBack: () => void; onClose: () => void }) {
  return (
    <div className="po-bell-post">
      <button type="button" className="po-link is-strong" onClick={onBack}>
        ‹ Back to notifications
      </button>
      {news.comments ? (
        <p className="po-quiet">
          {news.comments} new {news.comments === 1 ? "comment" : "comments"} on {news.name}&apos;s public posts. You can hide or delete any of them there.
        </p>
      ) : null}
      <Link to="/porch/$porchId" params={{ porchId: String(news.porchId) }} className="ui-btn is-quiet" onClick={onClose}>
        Open {news.name}&apos;s posts and comments
      </Link>
      {news.reports ? <CommentReports scope="porch" porchId={news.porchId} /> : null}
    </div>
  );
}

/** 23 Dec 2026: a public post from a comment line, with its comments open. */
function OnePublicPost({ postId, onBack }: { postId: number; onBack: () => void }) {
  const post = usePublicPost(postId);
  return (
    <div className="po-bell-post">
      <button type="button" className="po-link is-strong" onClick={onBack}>
        ‹ Back to notifications
      </button>
      <Loaded state={post} shapes={<CardShapes count={1} label="Opening the post" />}>
        {(data) => (data.ok ? <PublicPostCard post={data.post} canShare={false} commentsOpen /> : <p className="po-quiet">{data.error}</p>)}
      </Loaded>
    </div>
  );
}

function OnePost({ me, postId, onBack }: { me: string; postId: number; onBack: () => void }) {
  const { seed } = useMe();
  const post = usePost(postId);
  const moderator = useCanModerate(me);
  return (
    <div className="po-bell-post">
      <button type="button" className="po-link is-strong" onClick={onBack}>
        ‹ Back to notifications
      </button>
      <Loaded state={post} shapes={<CardShapes count={1} label="Opening the post" />}>
        {(data: Post | null) =>
          data ? (
            <PostCard post={data} me={me} seed={seed} moderator={moderator} repliesOpen onFresh={(fresh) => (fresh ? putPost(fresh) : onBack())} />
          ) : (
            <p className="po-quiet">This post isn't here any more.</p>
          )
        }
      </Loaded>
    </div>
  );
}
