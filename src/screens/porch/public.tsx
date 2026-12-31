// R2 (16 Dec 2026): the public side of the porch (design-reference/Public.dc.html, PorchPage.dc.html,
// in the brand look):
// - the Public porch: posts from the porches you follow (only porches post; people react);
// - Find porches: by name, type and country, with Follow and Ask to join;
// - a porch's public page, with its branches and posts;
// - one public post (from a shared link);
// - the posting desk an admin uses for their porch (Manage → Public page, or while acting as it).

import { NameLink } from "@/screens/connections/name-link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Icon } from "@/ui/icons";
// Still used by Sign-in (R8): the country list.
import { CountryPicker } from "@/ui/country-picker";
import { accentOf } from "@/lib/porch/brand";
import { MINISTRY_TYPES } from "@/lib/porch/porch-kinds";
import { after } from "@/lib/data/live";
import { REACTIONS, REACTION_META, formatWhen, type ReactionKind } from "@/lib/porch/model";
import {
  createPublicPost,
  reactPublic,
  removePublicPost,
  saveDescription,
  setFollow,
  sharePublicPost,
  type PorchCard,
  type PublicPost,
} from "@/lib/porch/public-porch";
import { setPostComments } from "@/lib/porch/public-comments";
import { act } from "@/ui/act";
import { CardShapes, Chip, EmptyNote, Loaded, Said, initials } from "@/ui/parts";
import { freshenPublic, keepJoinPorch, useDesk, useFind, useMe, usePorchPage, usePublicFeed, usePublicPost } from "./porch-data";
import { useAccount } from "@/screens/sign-in/account";
import { CommentPreview, CommentsPanel, commentsLabel } from "./public-comments";

// ---------------- Pieces ----------------

/** A porch's badge: its initials on its accent colour. */
export function PorchBadge({ name, accent, size = 42 }: { name: string; accent: string; size?: number }) {
  return (
    <span className="po-badge" aria-hidden="true" style={{ width: size, height: size, borderRadius: Math.round(size * 0.3), background: accentOf(accent).light, fontSize: Math.round(size * 0.36) }}>
      {initials(name)}
    </span>
  );
}

function Verified() {
  return (
    <span className="po-verified" title="Approved by Porchbook" aria-label="Approved by Porchbook">
      <Icon name="check" size={14} />
    </span>
  );
}

function useMember() {
  const { id } = useMe();
  return Boolean(useAccount(id)?.member);
}

/** One public post: reactions, and (23 Dec 2026) comments. */
export function PublicPostCard({
  post,
  canShare,
  commentsOpen = false,
  extra,
}: {
  post: PublicPost;
  canShare: boolean;
  commentsOpen?: boolean;
  /** Manage → Public page: the porch's own controls (take down, comments on/off). */
  extra?: ReactNode;
}) {
  const [comments, setComments] = useState(commentsOpen);
  const [reacts, setReacts] = useState<PublicPost["reactions"] | null>(null);
  useEffect(() => setReacts(null), [post.reactions]);
  const [share, setShare] = useState<"" | "ask" | "busy">("");
  const [said, setSaid] = useState({ text: "", bad: false });
  const list = reacts ?? post.reactions;

  async function react(kind: ReactionKind) {
    setReacts(list.map((r) => (r.kind === kind ? { ...r, mine: !r.mine, count: Math.max(0, r.count + (r.mine ? -1 : 1)) } : r)));
    const result = await act("porch:public-react", () => reactPublic({ data: { postId: post.id, kind } }), "Your reaction didn't go through. Try again.");
    if (!result.ok) {
      setReacts(null);
      setSaid({ text: result.error, bad: true });
      return;
    }
    await freshenPublic();
  }

  async function shareIt() {
    setShare("busy");
    const result = await act("porch:public-share", () => sharePublicPost({ data: { postId: post.id } }), "It wasn't shared. Try again.");
    setShare("");
    setSaid(result.ok ? { text: "Shared in your church's porch (Inform).", bad: false } : { text: result.error, bad: true });
  }

  // 31 Dec 2026: each @username opens that person in Connections.
  const reactors = post.reactors.length ? (
    <>
      {post.reactors.map((r, index) => (
        <span key={`${r.name}-${index}`}>
          {index ? ", " : ""}
          <NameLink name={`@${r.name}`} />
          {r.church ? ` (${r.church})` : ""}
        </span>
      ))}
      {post.reactorCount > post.reactors.length ? ` and ${post.reactorCount - post.reactors.length} more` : ""}
    </>
  ) : null;

  return (
    <article className="ui-card po-post" aria-label={`Public post from ${post.porchName}`}>
      <header className="po-head">
        <Link to="/porch/$porchId" params={{ porchId: String(post.porchId) }} className="po-who">
          <PorchBadge name={post.porchName} accent={post.accent} />
          <span className="po-who-words">
            <b>
              {post.porchName}
              {post.verified ? <Verified /> : null}
            </b>
            <small>
              {post.porchType} · <time dateTime={post.at}>{formatWhen(post.at)}</time>
            </small>
          </span>
        </Link>
      </header>
      <p className="ui-text po-words">{post.body}</p>
      <div className="po-reacts" role="group" aria-label="React to this post">
        {REACTIONS.map((kind, index) => {
          const r = list.find((item) => item.kind === kind) ?? { kind, count: 0, mine: false };
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={r.mine}
              aria-label={`${REACTION_META[kind].label}${r.count ? `, ${r.count}` : ""}`}
              className={`po-react${r.mine ? " is-on" : ""}`}
              onClick={() => void react(kind)}
            >
              {index === 0 ? <Icon name="heart" size={16} /> : null}
              {REACTION_META[kind].label}
              {r.count > 0 ? <span className="po-num">{r.count}</span> : null}
            </button>
          );
        })}
      </div>
      {reactors ? <p className="po-noticed">{reactors}</p> : null}
      {share === "ask" ? (
          <div className="po-confirm">
            <p>Post a link to this in your church's porch?</p>
            <div className="ui-row-start">
              <button type="button" className="ui-btn" onClick={() => void shareIt()}>
                Yes, share
              </button>
              <button type="button" className="ui-btn is-quiet" onClick={() => setShare("")}>
                Cancel
              </button>
            </div>
          </div>
      ) : (
        <div className="po-actions">
          <button type="button" className="po-link pc-toggle" aria-expanded={comments} onClick={() => setComments(!comments)}>
            <Icon name="chat" size={16} />
            {commentsLabel(post)}
          </button>
          {canShare ? (
            <button type="button" className="po-link" disabled={share === "busy"} onClick={() => setShare("ask")}>
              {share === "busy" ? "Sharing…" : "Share to my church"}
            </button>
          ) : null}
        </div>
      )}
      {extra}
      <Said text={said.text} bad={said.bad} />
      {comments ? <CommentsPanel post={post} /> : <CommentPreview post={post} onOpen={() => setComments(true)} />}
    </article>
  );
}

// ---------------- The Public porch (a tab of Porch) ----------------

/**
 * 24 Dec 2026 (JT): someone with no username shows on the public porch as "A Porchbook member". Ask
 * once, gently, to pick one; after "Pick a username" or "Not now" it doesn't come back on this phone.
 */
function UsernameNudge({ me, username }: { me: string; username: string }) {
  const key = `porch:username-asked:${me}`;
  const [asked, setAsked] = useState(true);
  useEffect(() => {
    try {
      setAsked(window.localStorage.getItem(key) === "1");
    } catch {
      // Storage blocked (a private window): asking every visit would nag, so don't ask at all.
      setAsked(true);
    }
  }, [key]);
  if (username || asked) return null;
  function remember() {
    setAsked(true);
    try {
      window.localStorage.setItem(key, "1");
    } catch {
      // Storage blocked: it simply asks again next time.
    }
  }
  return (
    <div className="ui-card po-nudge" role="note">
      <p className="po-start-title">Pick a username</p>
      <p className="po-quiet">On the public porch you show as &ldquo;A Porchbook member&rdquo;. A username lets people know it&apos;s you when you react or comment. Your full name is never shown there.</p>
      <div className="ui-row-start">
        <Link to="/my-details" className="ui-btn" onClick={remember}>
          Pick a username
        </Link>
        <button type="button" className="ui-btn is-quiet" onClick={remember}>
          Not now
        </button>
      </div>
    </div>
  );
}

export function PublicPorch() {
  const { id: me } = useMe();
  const member = useMember();
  const account = useAccount(me);
  const feed = usePublicFeed(me);
  return (
    <section className="po-feed" aria-label="Public porch">
      {account ? <UsernameNudge me={me} username={account.username ?? ""} /> : null}
      <div className="po-follow-row">
        <p>
          From the <strong>{feed.data ? feed.data.following : "…"} {feed.data?.following === 1 ? "porch" : "porches"}</strong> you follow
        </p>
        <Link to="/find" className="ui-chip is-on">
          <Icon name="search" size={16} />
          Find porches
        </Link>
      </div>
      <Loaded state={feed} shapes={<CardShapes label="Loading the public porch" />}>
        {(data) =>
          data.posts.length ? (
            <ul className="po-list">
              {data.posts.map((post) => (
                <li key={post.id}>
                  <PublicPostCard post={post} canShare={member} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyNote
              title={data.following ? "Nothing posted yet" : "You don't follow any porches yet"}
              action={
                <Link to="/find" className="ui-btn">
                  Find porches
                </Link>
              }
            >
              {data.following ? "Posts from the porches you follow show here." : "Find churches and ministries, and follow them to see their posts here."}
            </EmptyNote>
          )
        }
      </Loaded>
      {account && !account.member ? (
        <div className="ui-card po-start">
          <p className="po-start-title">Lead a church or a ministry?</p>
          <p className="po-quiet">Start its porch. It's checked before it can post publicly.</p>
          <Link to="/start" className="ui-btn">
            Start a porch
          </Link>
        </div>
      ) : null}
      <p className="po-quiet po-footnote">
        You only see porches you follow. Only porches post here; people react, and church members comment. To post, <Link to="/start">start a porch</Link>.
      </p>
    </section>
  );
}

// ---------------- Find porches ----------------

const TYPES: { key: string; name: string }[] = [
  { key: "", name: "All" },
  { key: "church", name: "Churches" },
  { key: "ministry", name: "Ministries" },
  ...MINISTRY_TYPES.map((t) => ({ key: `ministry:${t.key}`, name: t.key === "other" ? "Other ministries" : t.name })),
];

export function FindPorches() {
  const { id: me } = useMe();
  const navigate = useNavigate();
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [type, setType] = useState("");
  // Search a moment after the typing stops.
  useEffect(() => after("porch:find-typing", 300, () => setQuery(typed.trim())), [typed]);
  const found = useFind(me, query, country, type);
  return (
    <div className="po-screen po-find">
      <header>
        <h1 className="po-title">Find porches</h1>
        <p className="po-quiet">Churches and ministries on Porchbook. Follow them to see their posts on your public porch.</p>
      </header>
      <label className="po-search">
        <span className="sr-only">Search by name</span>
        <Icon name="search" size={20} />
        <input value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Search by name" />
      </label>
      <div className="ui-chips" role="radiogroup" aria-label="Type">
        {TYPES.map((choice) => (
          <Chip key={choice.key} on={type === choice.key} onClick={() => setType(choice.key)}>
            {choice.name}
          </Chip>
        ))}
      </div>
      <div className="po-country">
        <CountryPicker value={country} onChange={setCountry} label="Country (optional)" />
        {country ? (
          <button type="button" className="po-link" onClick={() => setCountry("")}>
            Any country
          </button>
        ) : null}
      </div>
      <Loaded state={found} shapes={<CardShapes count={2} label="Finding porches" />}>
        {(porches) =>
          porches.length ? (
            <ul className="po-list">
              {porches.map((porch) => (
                <li key={porch.id}>
                  <PorchResult
                    porch={porch}
                    onAsk={() => {
                      keepJoinPorch(porch.id);
                      void navigate({ to: "/", search: { room: "all" } as never });
                    }}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyNote title="No porches found">Try another name, type or country.</EmptyNote>
          )
        }
      </Loaded>
    </div>
  );
}

function FollowButton({ porch }: { porch: PorchCard }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  if (porch.ownChurch) return <span className="po-tag">Your church</span>;
  // Anyone who runs a porch always follows it while they're its admin.
  if (porch.adminHere) return <span className="po-tag">You run it · following</span>;
  return (
    <>
      <button
        type="button"
        className={porch.following ? "ui-btn is-quiet" : "ui-btn"}
        disabled={busy}
        aria-pressed={porch.following}
        onClick={async () => {
          setBusy(true);
          const result = await act("porch:follow", () => setFollow({ data: { porchId: porch.id, follow: !porch.following } }), "That didn't change. Try again.");
          if (result.ok) await freshenPublic();
          setBusy(false);
          setSaid(result.ok ? { text: result.following ? `Following ${porch.name}.` : `You no longer follow ${porch.name}.`, bad: false } : { text: result.error, bad: true });
        }}
      >
        {busy ? "…" : porch.following ? "Following" : "Follow"}
      </button>
      <Said text={said.text} bad={said.bad} />
    </>
  );
}

function PorchResult({ porch, onAsk }: { porch: PorchCard; onAsk: () => void }) {
  return (
    <div className="ui-card po-result">
      <Link to="/porch/$porchId" params={{ porchId: String(porch.id) }} className="po-who">
        <PorchBadge name={porch.name} accent={porch.accent} />
        <span className="po-who-words">
          <b>
            {porch.name}
            {porch.verified ? <Verified /> : null}
          </b>
          <small>{[porch.typeName, porch.country].filter(Boolean).join(" · ")}</small>
          {porch.mainName ? <small>Branch of {porch.mainName}</small> : null}
        </span>
      </Link>
      {porch.description ? <p className="ui-text po-desc">{porch.description}</p> : null}
      <div className="ui-row-start">
        <FollowButton porch={porch} />
        {porch.canAskToJoin ? (
          <button type="button" className="ui-btn is-quiet" onClick={onAsk}>
            Ask to join
          </button>
        ) : null}
      </div>
    </div>
  );
}

// ---------------- A porch's public page ----------------

/** 24 Dec 2026: the description in a few lines, with "More" when it's longer. */
function About({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  // "More" only when the 3 lines really cut the words off (it depends on the screen width).
  const [long, setLong] = useState(false);
  const words = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const element = words.current;
    if (!element) return;
    const measure = () => setLong(element.scrollHeight > element.clientHeight + 1);
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [text]);
  return (
    <div className="po-about">
      <p ref={words} className={`ui-text po-about-words${all ? "" : " is-short"}`}>{text}</p>
      {long || all ? (
        <button type="button" className="po-link" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Less" : "More"}
        </button>
      ) : null}
    </div>
  );
}

/** `member` false: shown inside "Continue as" for a ministry, where sharing into a church doesn't apply. */
export function PorchPage({ porchId, member: asMember }: { porchId: number; member?: boolean }) {
  const navigate = useNavigate();
  const member = useMember() && asMember !== false;
  const page = usePorchPage(porchId);
  const [said, setSaid] = useState({ text: "", bad: false });

  async function share(name: string) {
    const link = `${window.location.origin}/porch/${porchId}`;
    try {
      if (navigator.share) await navigator.share({ title: name, url: link });
      else {
        await navigator.clipboard.writeText(link);
        setSaid({ text: "Link copied.", bad: false });
      }
    } catch (error) {
      // Closing the share sheet isn't a problem; anything else is said.
      if ((error as Error)?.name !== "AbortError") setSaid({ text: "Couldn't share the link. Copy it from the address bar instead.", bad: true });
    }
  }

  return (
    <div className="po-screen po-page">
      <Loaded state={page} shapes={<CardShapes count={2} label="Opening this porch" />}>
        {(data) => {
          if (!data.ok) return <EmptyNote title="This porch can't be shown">{data.error}</EmptyNote>;
          const porch = data.porch;
          return (
            <>
              <header className={`ui-card po-head-card${porch.photoUrl ? " has-cover" : ""}`}>
                {porch.photoUrl ? <img src={porch.photoUrl} alt="" className="po-cover" /> : null}
                <div className="po-head-row">
                  <span className="po-head-circle">
                    <PorchBadge name={porch.name} accent={porch.accent} size={72} />
                  </span>
                  <div className="po-head-words">
                    <h1 className="po-head-name">
                      <span>{porch.name}</span>
                      {porch.verified ? <Verified /> : null}
                    </h1>
                    <p className="po-head-facts">{[porch.typeName, porch.country].filter(Boolean).join(" · ")}</p>
                    {porch.mainId ? (
                      <p className="po-head-facts">
                        Branch of{" "}
                        <Link to="/porch/$porchId" params={{ porchId: String(porch.mainId) }}>
                          {porch.mainName}
                        </Link>
                      </p>
                    ) : null}
                    <p className="po-head-facts">
                      <b>{porch.followers}</b> {porch.followers === 1 ? "follower" : "followers"}
                      {data.branches.length ? ` · ${data.branches.length} ${data.branches.length === 1 ? "branch" : "branches"}` : ""}
                    </p>
                  </div>
                </div>
                <div className="ui-row-start po-head-actions">
                  <FollowButton porch={porch} />
                  <button type="button" className="ui-btn is-quiet" onClick={() => void share(porch.name)}>
                    Share
                  </button>
                  {porch.canAskToJoin ? (
                    <button
                      type="button"
                      className="ui-btn is-quiet"
                      onClick={() => {
                        keepJoinPorch(porch.id);
                        void navigate({ to: "/", search: { room: "all" } as never });
                      }}
                    >
                      Ask to join
                    </button>
                  ) : null}
                </div>
                <Said text={said.text} bad={said.bad} />
                <About text={porch.description || (porch.kind === "church" ? "This church hasn't written a welcome yet." : "This ministry hasn't described itself yet.")} />
                {!porch.approved ? <p className="po-quiet">Only you (its admins) can see this page until Porchbook approves the porch.</p> : null}
              </header>
              <section aria-label="Public posts">
                <p className="po-section">Public posts</p>
                {data.posts.length ? (
                  <ul className="po-list">
                    {data.posts.map((post) => (
                      <li key={post.id}>
                        <PublicPostCard post={post} canShare={member} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyNote title="No public posts yet">When {porch.name} posts on the public porch, it shows here.</EmptyNote>
                )}
              </section>
              {data.branches.length ? (
                <section aria-label="Branches">
                  <p className="po-section">Branches</p>
                  <ul className="ui-card po-branches">
                    {data.branches.map((branch) => (
                      <li key={branch.id}>
                        <Link to="/porch/$porchId" params={{ porchId: String(branch.id) }}>
                          <b>{branch.name}</b>
                          <small>{branch.place}</small>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

// ---------------- One public post ----------------

export function PublicPostPage({ postId }: { postId: number }) {
  const post = usePublicPost(postId);
  return (
    <div className="po-screen">
      <h1 className="po-title">From the public porch</h1>
      <Loaded state={post} shapes={<CardShapes count={1} label="Opening the post" />}>
        {(data) => (data.ok ? <PublicPostCard post={data.post} canShare={false} commentsOpen /> : <EmptyNote title="This post isn't here">{data.error}</EmptyNote>)}
      </Loaded>
      <Link to="/" search={{ room: "all", view: "public" } as never} className="po-link is-strong">
        Go to the public porch →
      </Link>
    </div>
  );
}

// ---------------- The posting desk (Manage → Public page) ----------------

export function PublicDesk({
  porchId,
  porchName,
  approved,
  description,
  country,
  onDescription,
  direct = false,
}: {
  porchId: number;
  porchName: string;
  approved: boolean;
  description: string;
  country: string;
  onDescription: (description: string) => void;
  /** From Manage → Public page, without "Continue as" (the server checks the admin level). */
  direct?: boolean;
}) {
  const forPorch = direct ? { porchId } : {};
  const desk = useDesk(porchId, direct);
  const [body, setBody] = useState("");
  const [toBranches, setToBranches] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(description);
  const [aboutSaid, setAboutSaid] = useState({ text: "", bad: false });
  useEffect(() => setDraft(description), [description]);
  const branchCount = desk.data?.ok ? desk.data.branchCount : 0;

  async function post() {
    setBusy(true);
    const result = await act("porch:public-post", () => createPublicPost({ data: { body, toBranches: toBranches && branchCount > 0, ...forPorch } }), "That didn't post. Try again.");
    setBusy(false);
    if (!result.ok) {
      setSaid({ text: result.error, bad: true });
      return;
    }
    setBody("");
    setToBranches(false);
    setSaid({ text: "Posted on the public porch.", bad: false });
    await freshenPublic();
  }

  async function saveAbout() {
    const result = await act("porch:about", () => saveDescription({ data: { description: draft, ...forPorch } }), "That didn't save. Try again.");
    if (!result.ok) {
      setAboutSaid({ text: result.error, bad: true });
      return;
    }
    onDescription(draft.trim());
    setEditing(false);
    setAboutSaid({ text: "Saved.", bad: false });
    await freshenPublic();
  }

  async function switchComments(postId: number, off: boolean) {
    const result = await act("porch:comments-switch", () => setPostComments({ data: { postId, off } }), "That didn't change. Try again.");
    setSaid(result.ok ? { text: off ? "Comments are off for that post." : "Comments are on again for that post.", bad: false } : { text: result.error, bad: true });
    if (result.ok) await freshenPublic();
  }

  async function takeDown(postId: number) {
    const result = await act("porch:public-remove", () => removePublicPost({ data: { postId, ...forPorch } }), "It wasn't taken down. Try again.");
    setSaid(result.ok ? { text: "Taken down.", bad: false } : { text: result.error, bad: true });
    if (result.ok) await freshenPublic();
  }

  return (
    <div className="po-desk">
      <div className="ui-card po-desk-card">
        <p className="po-label">Post on the public porch for {porchName}</p>
        {approved ? (
          <>
            <label className="sr-only" htmlFor="po-public-words">
              What to post
            </label>
            <textarea
              id="po-public-words"
              className="ui-field"
              rows={4}
              value={body}
              maxLength={1500}
              placeholder="Share news, an invitation or a word with everyone who follows this porch"
              onChange={(event) => setBody(event.target.value)}
            />
            {branchCount ? (
              <label className="po-check">
                <input type="checkbox" checked={toBranches} onChange={(event) => setToBranches(event.target.checked)} />
                <span>Also show it to the followers of our {branchCount === 1 ? "branch" : `${branchCount} branches`}</span>
              </label>
            ) : null}
            <button type="button" className="ui-btn" disabled={busy || !body.trim()} onClick={() => void post()}>
              {busy ? "Posting…" : "Post publicly"}
            </button>
            <Said text={said.text} bad={said.bad} />
            <p className="po-quiet">Everyone who follows {porchName} sees it. People react, and church members who follow it can comment.</p>
          </>
        ) : (
          <p className="po-quiet">{porchName} can post publicly once Porchbook approves it. Until then, its public page is only visible to its admins.</p>
        )}
      </div>
      <div className="ui-card po-desk-card">
        <p className="po-label">About {porchName} (on its public page)</p>
        {editing ? (
          <>
            <label className="sr-only" htmlFor="po-about">
              About {porchName}
            </label>
            <textarea id="po-about" className="ui-field" rows={4} value={draft} maxLength={400} onChange={(event) => setDraft(event.target.value)} />
            <div className="ui-row-start">
              <button type="button" className="ui-btn" onClick={() => void saveAbout()}>
                Save
              </button>
              <button type="button" className="ui-btn is-quiet" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="ui-text">{description || "Nothing written yet."}</p>
            <p className="po-quiet">{[country, approved ? "Shown on the public porch" : "Waiting for Porchbook's approval"].filter(Boolean).join(" · ")}</p>
            <div className="ui-row-start">
              <button type="button" className="ui-btn is-quiet" onClick={() => setEditing(true)}>
                Edit
              </button>
              <Link to="/porch/$porchId" params={{ porchId: String(porchId) }} className="ui-btn is-quiet">
                Public page
              </Link>
            </div>
          </>
        )}
        <Said text={aboutSaid.text} bad={aboutSaid.bad} />
      </div>
      <Loaded state={desk} shapes={<CardShapes count={1} label="Loading its public posts" />}>
        {(data) =>
          data.ok && data.posts.length ? (
            <div className="ui-card po-desk-card">
              <p className="po-label">Its public posts</p>
              <ul className="po-list po-desk-posts">
                {data.posts.map((item) => (
                  <li key={item.id}>
                    <PublicPostCard
                      post={item}
                      canShare={false}
                      extra={
                        <div className="po-actions is-small po-desk-tools">
                          <button type="button" className="po-link" onClick={() => void switchComments(item.id, !item.commentsOff)}>
                            {item.commentsOff ? "Turn comments on" : "Turn comments off"}
                          </button>
                          <button type="button" className="po-link" onClick={() => void takeDown(item.id)}>
                            Take down
                          </button>
                        </div>
                      }
                    />
                  </li>
                ))}
              </ul>
            </div>
          ) : null
        }
      </Loaded>
    </div>
  );
}
