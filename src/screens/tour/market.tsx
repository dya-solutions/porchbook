// 24 Dec 2026 (JT): Porch Market, a Tour door where the members of ONE church support each other.
// Four tabs (Who does what · For sale · Looking for · Jobs) with search and simple categories, plus
// My posts and, for the office the church chose, Market reports. Each post has its own address
// (/market?post=), so the phone's Back goes back a step; on a wide screen the list stays beside it.
// Every rule is checked on the server (lib/porch/market.ts); the screens only show what it allows.

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Briefcase, Camera, Flag, HandHelping, MessageCircle, Plus, Search, Tag, Wrench, X } from "lucide-react";
import {
  CONDITIONS,
  JOB_TYPES,
  MARKET_CATEGORIES,
  MARKET_KINDS,
  MAX_PHOTOS,
  REPORT_REASONS,
  marketAgree,
  marketChange,
  marketContact,
  marketHide,
  marketReport,
  marketSave,
  marketSettle,
  type MarketHome,
  type MarketKind,
  type MarketPost,
  type MarketReport,
} from "@/lib/porch/market";
import { shrinkPicture } from "@/lib/porch/shrink-picture";
import { act } from "@/ui/act";
import { CardShapes, Chip, EmptyNote, Face, LinkedText, Loaded, Said } from "@/ui/parts";
import { PhotoViewer } from "@/ui/photo-viewer";
import { useMe } from "@/screens/porch/porch-data";
import { freshenMarket, useMarketHome, useMarketList, useMarketMine, useMarketPost, useMarketReports, useMarketServices } from "./market-data";

export type MarketTab = MarketKind | "mine" | "reports";
type Where = { tab?: MarketTab; post?: number; add?: MarketKind; edit?: number };

const KIND_ICON: Record<MarketKind, ReactNode> = {
  service: <Wrench size={20} aria-hidden="true" />,
  sale: <Tag size={20} aria-hidden="true" />,
  wanted: <Search size={20} aria-hidden="true" />,
  job: <Briefcase size={20} aria-hidden="true" />,
};
const ADD_WORDS: Record<MarketKind, string> = { service: "Add your service", sale: "Sell or offer something", wanted: "Ask for something", job: "Post a job" };
const CLOSE_WORDS: Record<MarketKind, string> = { service: "Take it off the directory", sale: "Mark as sold", wanted: "Found it", job: "Mark as filled" };
const EMPTY_WORDS: Record<MarketKind, string> = {
  service: "Nobody has added a service yet. Are you an electrician, a tailor or a photographer? Add yours so your church family can find you.",
  sale: "Nothing for sale or on offer yet.",
  wanted: "Nobody is looking for anything just now.",
  job: "No jobs just now.",
};

export function priceText(post: Pick<MarketPost, "priceKind" | "price">) {
  return post.priceKind === "free" ? "Free" : post.priceKind === "offer" ? "Make an offer" : post.price;
}
function shortDate(iso: string) {
  if (!iso) return "";
  const date = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}
function daysLeft(iso: string) {
  return iso ? Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000) : 0;
}
/** One short line under a post's title. */
function summary(post: MarketPost) {
  if (post.kind === "sale") return [priceText(post), post.condition, post.location].filter(Boolean).join(" · ");
  if (post.kind === "job") return [post.jobType, post.remote ? "Remote" : post.location, post.pay || "Pay: discuss"].filter(Boolean).join(" · ");
  if (post.kind === "wanted") return [post.neededBy ? `Needed by ${shortDate(post.neededBy)}` : "", post.location].filter(Boolean).join(" · ");
  return [post.category, post.location].filter(Boolean).join(" · ");
}

export function MarketScreen(where: Where) {
  const me = useMe();
  const home = useMarketHome(me.id);
  return (
    <div className="mk-page">
      <Loaded state={home} shapes={<CardShapes count={3} label="Opening Porch Market" />}>
        {(data) => (!data.ok ? <NoMarket words={data.error} /> : !data.on ? <MarketOff home={data} /> : <Market home={data} where={where} />)}
      </Loaded>
    </div>
  );
}

function NoMarket({ words }: { words: string }) {
  return (
    <div className="pp-column">
      <h1 className="pp-h1">Porch Market</h1>
      <EmptyNote title="Porch Market isn't here for you" action={<Link to="/" search={{ room: "all" } as never} className="ui-btn is-quiet">Back to the porch</Link>}>
        {words}
      </EmptyNote>
    </div>
  );
}

function MarketOff({ home }: { home: MarketHome }) {
  return (
    <div className="pp-column">
      <h1 className="pp-h1">Porch Market</h1>
      <EmptyNote
        title={`Porch Market isn't switched on in ${home.churchName}`}
        action={home.lead ? <Link to="/manage" search={{ s: "tour", f: "market" } as never} className="ui-btn">Switch it on</Link> : undefined}
      >
        {home.lead ? "Choose the office that handles Market problems, check the rules, and switch it on in Manage → Tour → Porch Market." : "Your church's Lead admin can switch it on."}
      </EmptyNote>
    </div>
  );
}

function useGo() {
  const navigate = useNavigate();
  return (where: Where, replace = false) =>
    void navigate({
      to: "/market" as never,
      search: Object.fromEntries(Object.entries(where).filter(([, value]) => value !== undefined && value !== 0)) as never,
      replace,
    });
}

function Market({ home, where }: { home: MarketHome; where: Where }) {
  const go = useGo();
  const tab: MarketTab = where.tab ?? "service";
  const adding = where.add ?? null;
  if (adding || where.edit) {
    return (
      <div className="pp-column">
        {home.agreed ? <PostForm home={home} kind={adding} editId={where.edit ?? 0} onDone={(id) => go({ tab: adding ?? tab, post: id }, true)} onCancel={() => window.history.back()} /> : <RulesAgree home={home} onCancel={() => window.history.back()} />}
      </div>
    );
  }
  const tabs: [MarketTab, string][] = [...MARKET_KINDS.map((k) => [k.key, k.short] as [MarketTab, string]), ["mine", "My posts"]];
  if (home.officeTeam) tabs.push(["reports", home.openReports ? `Reports (${home.openReports})` : "Reports"]);
  return (
    <div className={`mk-split${where.post ? " has-post" : ""}`}>
      <section className="mk-list-pane" aria-label="Porch Market">
        <div className="mk-head">
          <h1 className="pp-h1">Porch Market</h1>
          <p className="pp-lead">{home.churchName}&apos;s members supporting each other. Only your church family sees it.</p>
        </div>
        <nav className="mk-tabs" aria-label="Show">
          {tabs.map(([key, label]) => (
            <Chip key={key} on={tab === key} onClick={() => go({ tab: key }, true)}>
              {label}
            </Chip>
          ))}
        </nav>
        {tab === "mine" ? <Mine home={home} open={where.post ?? 0} /> : tab === "reports" ? <ReportsList /> : <KindList kind={tab} open={where.post ?? 0} />}
      </section>
      {where.post ? (
        <section className="mk-post-pane" aria-label="The post">
          <PostView id={where.post} home={home} onBack={() => go({ tab }, true)} />
        </section>
      ) : null}
    </div>
  );
}

/* ---------------- The lists ---------------- */
function KindList({ kind, open }: { kind: MarketKind; open: number }) {
  const me = useMe();
  const go = useGo();
  const list = useMarketList(me.id, kind);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (list.data ?? []).filter((post) => {
      if (category && post.category !== category) return false;
      const hay = [post.title, post.body, post.category, post.location, post.jobType, post.author.name, post.office?.name ?? ""].join(" ").toLowerCase();
      return words.every((word) => hay.includes(word));
    });
  }, [list.data, query, category]);
  const kindName = MARKET_KINDS.find((k) => k.key === kind)?.name ?? "";
  return (
    <>
      <div className="mk-tools">
        <label className="pp-search mk-search">
          <Search size={18} aria-hidden="true" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={kind === "service" ? "Search: electrician, Mbarara…" : "Search"} aria-label={`Search ${kindName}`} enterKeyHint="search" />
        </label>
        <select className="ui-field mk-category" value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Category">
          <option value="">All kinds</option>
          {MARKET_CATEGORIES[kind].map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
        <button type="button" className="ui-btn mk-add" onClick={() => go({ tab: kind, add: kind })}>
          <Plus size={18} aria-hidden="true" />
          {ADD_WORDS[kind]}
        </button>
      </div>
      {kind === "job" ? <p className="mk-never-pay">Applicants never pay to apply.</p> : null}
      <Loaded state={list} shapes={<CardShapes count={3} label="Loading the Market" />}>
        {() =>
          shown.length ? (
            <ul className="mk-list">
              {shown.map((post) => (
                <li key={post.id}>
                  <PostRow post={post} open={open === post.id} onOpen={() => go({ tab: kind, post: post.id })} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyNote title={query || category ? "Nothing matches" : `Nothing in ${kindName} yet`}>{query || category ? "Try other words, or All kinds." : EMPTY_WORDS[kind]}</EmptyNote>
          )
        }
      </Loaded>
    </>
  );
}

function PostRow({ post, open, onOpen, mine = false }: { post: MarketPost; open: boolean; onOpen: () => void; mine?: boolean }) {
  const photo = post.photos[0]?.url;
  const left = daysLeft(post.expiresAt);
  return (
    <button type="button" className={`ui-card mk-row${open ? " is-open" : ""}`} aria-current={open || undefined} onClick={onOpen}>
      <span className={`mk-thumb${photo ? "" : " is-icon"}`} aria-hidden="true">
        {photo ? <img src={photo} alt="" loading="lazy" draggable={false} /> : KIND_ICON[post.kind]}
      </span>
      <span className="mk-row-words">
        <span className="mk-row-title">{post.title}</span>
        <span className="mk-row-line">{summary(post)}</span>
        <span className="mk-row-who">
          {mine
            ? post.status === "closed"
              ? post.closedWord
              : post.status === "ended"
                ? "Ended · renew to put it back"
                : post.kind === "service"
                  ? "In the directory"
                  : `Up for ${left} more ${left === 1 ? "day" : "days"}`
            : post.office
              ? post.office.name
              : post.author.name}
          {mine && post.contacts ? ` · ${post.contacts} ${post.contacts === 1 ? "person" : "people"} messaged you` : ""}
        </span>
      </span>
      {post.hidden ? <span className="of-tag is-urgent">Hidden</span> : null}
    </button>
  );
}

function Mine({ home, open }: { home: MarketHome; open: number }) {
  const me = useMe();
  const go = useGo();
  const mine = useMarketMine(me.id, home.on);
  return (
    <>
      <div className="mk-add-row">
        {MARKET_KINDS.map((kind) => (
          <button key={kind.key} type="button" className="ui-btn is-quiet mk-add-kind" onClick={() => go({ tab: "mine", add: kind.key })}>
            <Plus size={16} aria-hidden="true" />
            {ADD_WORDS[kind.key]}
          </button>
        ))}
      </div>
      <Loaded state={mine} shapes={<CardShapes count={2} label="Loading your posts" />}>
        {(posts) =>
          posts.length ? (
            <ul className="mk-list">
              {posts.map((post) => (
                <li key={post.id}>
                  <PostRow post={post} mine open={open === post.id} onOpen={() => go({ tab: "mine", post: post.id })} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyNote title="You haven't posted yet">Add your service, sell something, ask for something or post a job. Only {home.churchName}&apos;s members see it.</EmptyNote>
          )
        }
      </Loaded>
    </>
  );
}

/* ---------------- One post ---------------- */
function PostView({ id, home, onBack }: { id: number; home: MarketHome; onBack: () => void }) {
  const me = useMe();
  const state = useMarketPost(me.id, id);
  return (
    <div className="mk-post">
      <button type="button" className="po-link is-strong mk-back" onClick={onBack}>
        ‹ Back to the list
      </button>
      <Loaded state={state} shapes={<CardShapes count={1} label="Opening the post" />}>
        {(data) => (data.ok ? <PostBody data={data} home={home} onGone={onBack} /> : <EmptyNote title="This post isn't here">{data.error}</EmptyNote>)}
      </Loaded>
    </div>
  );
}

type PostData = Extract<Awaited<ReturnType<typeof import("@/lib/porch/market").marketPost>>, { ok: true }>;

function PostBody({ data, home, onGone }: { data: PostData; home: MarketHome; onGone: () => void }) {
  const { post, can, officeName } = data;
  const navigate = useNavigate();
  const go = useGo();
  const [photo, setPhoto] = useState("");
  const [said, setSaid] = useState({ text: "", bad: false });
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [sure, setSure] = useState(false);
  const left = daysLeft(post.expiresAt);

  async function run(where: string, task: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string, fail: string) {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act(where, task, fail);
    setBusy(false);
    if (!result.ok) {
      setSaid({ text: result.error, bad: true });
      return false;
    }
    freshenMarket();
    if (done) setSaid({ text: done, bad: false });
    return true;
  }
  async function contact() {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("market:contact", () => marketContact({ data: { id: post.id } }), "Couldn't open the chat. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    freshenMarket();
    void navigate({ to: "/messages/$userId", params: { userId: result.userId } });
  }

  const facts: [string, string][] = [
    ["Kind", post.category],
    ["Price", post.kind === "sale" ? priceText(post) : ""],
    ["Condition", post.condition],
    ["Job", post.jobType],
    ["Where", post.remote ? `Remote${post.location ? ` · ${post.location}` : ""}` : post.location],
    ["Pay", post.kind === "job" ? post.pay || "Discuss" : ""],
    ["Needed by", post.neededBy ? shortDate(post.neededBy) : ""],
  ].filter(([, value]) => value) as [string, string][];

  return (
    <article className="ui-card pp-card mk-post-card">
      {post.hidden ? <p className="ui-said is-bad">This post is hidden: only you{can.hide ? ", Moderators and the market office" : " and the church"} can see it.</p> : null}
      {post.status !== "open" ? <p className="ui-said">{post.status === "closed" ? `${post.closedWord}. It's off the Market.` : "This post has ended. Renew it to put it back."}</p> : null}
      {post.photos.length ? (
        <div className={`mk-gallery is-${Math.min(post.photos.length, 4)}`}>
          {post.photos.map((item, index) => (
            <button key={item.id} type="button" className="mk-photo" aria-label={`Photo ${index + 1} of ${post.photos.length}, bigger`} onClick={() => setPhoto(item.url)}>
              <img src={item.url} alt="" draggable={false} />
            </button>
          ))}
        </div>
      ) : null}
      {photo ? <PhotoViewer src={photo} title={post.title} onClose={() => setPhoto("")} /> : null}
      <span className="mk-kind">
        {KIND_ICON[post.kind]}
        {MARKET_KINDS.find((k) => k.key === post.kind)?.name}
      </span>
      <h2 className="pp-h2 mk-title">{post.title}</h2>
      {post.kind === "sale" ? <p className="mk-price">{priceText(post)}</p> : null}
      {facts.length ? (
        <dl className="mk-facts">
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {post.body ? <LinkedText text={post.body} className="mk-body" /> : null}
      {post.requirements ? (
        <>
          <p className="ui-label">What you need</p>
          <LinkedText text={post.requirements} className="mk-body" />
        </>
      ) : null}
      {post.kind === "job" ? <p className="mk-never-pay">Applicants never pay to apply. If anyone asks you for money to apply, report it.</p> : null}

      <div className="mk-poster">
        <Face id={post.author.id} name={post.author.name} imageUrl={post.author.image} size={48} />
        <span className="mk-poster-words">
          <span className="mk-poster-name">{post.office ? `${post.office.name}` : post.author.name}</span>
          <span className="pp-hint">
            {post.office ? `Posted by ${post.author.name} · ` : ""}
            {post.author.since ? `Member since ${post.author.since}` : "Member"} · posted {shortDate(post.createdAt)}
          </span>
        </span>
      </div>

      {can.contact ? (
        <button type="button" className="ui-btn mk-contact" disabled={busy} onClick={() => void contact()}>
          <MessageCircle size={18} aria-hidden="true" />
          {post.kind === "job" ? "I'm interested" : "Message"}
        </button>
      ) : null}

      {post.mine ? (
        <div className="mk-owner">
          {post.status === "open" ? (
            <p className="pp-hint">
              {post.kind === "service" ? "In the directory until you take it off." : `Up for ${left} more ${left === 1 ? "day" : "days"}.`}
              {post.contacts ? ` ${post.contacts} ${post.contacts === 1 ? "person has" : "people have"} messaged you about it.` : ""}
            </p>
          ) : null}
          <div className="pp-actions">
            <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => go({ tab: "mine", edit: post.id })}>
              Edit
            </button>
            {post.status === "open" ? (
              <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => void run("market:close", () => marketChange({ data: { id: post.id, how: "close" } }), "Done. It's off the Market.", "That didn't save. Try again.")}>
                {CLOSE_WORDS[post.kind]}
              </button>
            ) : null}
            {post.status !== "open" || (post.kind !== "service" && left <= 7) ? (
              <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => void run("market:renew", () => marketChange({ data: { id: post.id, how: "renew" } }), post.kind === "service" ? "It's back in the directory." : "Renewed for 30 days.", "That didn't save. Try again.")}>
                {post.kind === "service" ? "Put it back" : "Renew for 30 days"}
              </button>
            ) : null}
            {sure ? (
              <button
                type="button"
                className="ui-btn is-danger"
                disabled={busy}
                onClick={() => void run("market:delete", () => marketChange({ data: { id: post.id, how: "delete" } }), "", "That didn't delete. Try again.").then((ok) => ok && onGone())}
              >
                Yes, delete it and its photos
              </button>
            ) : (
              <button type="button" className="ui-btn is-danger-text" disabled={busy} onClick={() => setSure(true)}>
                Delete
              </button>
            )}
          </div>
        </div>
      ) : null}

      {can.hide ? (
        <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => void run("market:hide", () => marketHide({ data: { id: post.id, hide: !post.hidden } }), post.hidden ? "It's back on the Market." : "Hidden. The poster was told.", "That didn't save. Try again.")}>
          {post.hidden ? "Show it again" : "Hide this post"}
        </button>
      ) : null}

      <Said text={said.text} bad={said.bad} />

      <p className="mk-deal-note">Deals are between members. Porchbook and the church are not part of the deal; the {officeName} can help if something goes wrong. Never pay inside a chat before you have agreed and met.</p>

      {can.report ? (
        reporting ? (
          <ReportForm postId={post.id} officeName={officeName} onClose={() => setReporting(false)} />
        ) : (
          <button type="button" className="po-link mk-report-open" onClick={() => setReporting(true)}>
            <Flag size={16} aria-hidden="true" /> Report a problem with this post or deal
          </button>
        )
      ) : null}

      {can.office && data.reports.length ? (
        <section className="mk-office" aria-label="Reports about this post">
          <p className="ui-label">Reports about this post ({home.officeName})</p>
          {data.reports.map((report) => (
            <ReportCard key={report.id} report={{ ...report, postId: post.id, postTitle: post.title, posterId: post.author.id, posterName: post.author.name, postHidden: post.hidden }} inPost />
          ))}
        </section>
      ) : null}
    </article>
  );
}

function ReportForm({ postId, officeName, onClose }: { postId: number; officeName: string; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [said, setSaid] = useState({ text: "", bad: false });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  async function send(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("market:report", () => marketReport({ data: { id: postId, reason, details } }), "The report didn't send. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setSent(true);
    setSaid({ text: `Sent to the ${result.officeName}. They can contact both of you, and you'll see their answer in Offices.`, bad: false });
  }
  return (
    <form className="mk-report" onSubmit={(event) => void send(event)}>
      <p className="ui-label">What went wrong? It goes to the {officeName}.</p>
      <div className="tr-chips" role="group" aria-label="What went wrong">
        {REPORT_REASONS.map((item) => (
          <Chip key={item.key} on={reason === item.key} onClick={() => setReason(item.key)}>
            {item.name}
          </Chip>
        ))}
      </div>
      <textarea className="ui-field" rows={3} maxLength={600} value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Anything they should know (optional)" aria-label="Anything they should know" disabled={sent} />
      <Said text={said.text} bad={said.bad} />
      <div className="pp-actions">
        {sent ? null : (
          <button type="submit" className="ui-btn" disabled={busy || !reason}>
            {busy ? "Sending…" : "Send the report"}
          </button>
        )}
        <button type="button" className="ui-btn is-quiet" onClick={onClose}>
          {sent ? "Close" : "Cancel"}
        </button>
      </div>
    </form>
  );
}

/* ---------------- Reports (the market office) ---------------- */
type FullReport = MarketReport & { postId: number; postTitle: string; posterId: string; posterName: string; postHidden: boolean };

export function ReportsList({ inManage = false }: { inManage?: boolean }) {
  const me = useMe();
  const reports = useMarketReports(me.id, true);
  return (
    <Loaded state={reports} shapes={<CardShapes count={2} label="Loading the Market reports" />}>
      {(data) => {
        if (!data.office) return inManage ? null : <EmptyNote title="Market reports are for the market office">Only the team of the office your church chose sees them.</EmptyNote>;
        const open = data.reports.filter((r) => !r.settled);
        const settled = data.reports.filter((r) => r.settled);
        return (
          <section className="mk-reports" aria-label="Porch Market reports">
            {inManage ? <p className="ui-label pp-group">Porch Market ({data.officeName})</p> : <p className="pp-lead">Problems members reported with Market posts or deals. Contact both people, hide the post if needed, and mark it settled.</p>}
            {open.length ? open.map((report) => <ReportCard key={report.id} report={report} />) : <EmptyNote title="No open Market reports">Everything reported is settled.</EmptyNote>}
            {settled.length && !inManage ? (
              <>
                <p className="ui-label pp-group">Settled</p>
                {settled.slice(0, 20).map((report) => (
                  <ReportCard key={report.id} report={report} />
                ))}
              </>
            ) : null}
          </section>
        );
      }}
    </Loaded>
  );
}

function ReportCard({ report, inPost = false }: { report: FullReport; inPost?: boolean }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  async function settle() {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("market:settle", () => marketSettle({ data: { id: report.id, note } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    freshenMarket();
  }
  async function hide() {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("market:hide", () => marketHide({ data: { id: report.postId, hide: !report.postHidden } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    freshenMarket();
  }
  return (
    <article className={`ui-card pp-card mk-report-card${report.settled ? " is-settled" : ""}`}>
      <span className="mg-report-top">
        <span className={`of-tag${report.reason === "pay-to-apply" || report.reason === "money-first" ? " is-urgent" : ""}`}>{report.reasonName}</span>
        <span className="pp-hint">{shortDate(report.at)}</span>
      </span>
      {inPost ? null : (
        <Link to={"/market" as never} search={{ tab: "reports", post: report.postId } as never} className="mk-report-post">
          “{report.postTitle}”{report.postHidden ? " (hidden)" : ""}
        </Link>
      )}
      {report.details ? <p className="pp-words">{report.details}</p> : null}
      <p className="pp-hint">
        Reported by {report.reporterName} · posted by {report.posterName}
      </p>
      <div className="pp-actions">
        <Link to="/messages/$userId" params={{ userId: report.reporterId }} className="ui-btn is-quiet pp-small">
          Message {report.reporterName.split(" ")[0]}
        </Link>
        <Link to="/messages/$userId" params={{ userId: report.posterId }} className="ui-btn is-quiet pp-small">
          Message {report.posterName.split(" ")[0]}
        </Link>
        <button type="button" className="ui-btn is-quiet pp-small" disabled={busy} onClick={() => void hide()}>
          {report.postHidden ? "Show the post" : "Hide the post"}
        </button>
      </div>
      {report.settled ? (
        <p className="mg-handled">Settled{report.settledNote ? `: "${report.settledNote}"` : ""}</p>
      ) : (
        <>
          <input className="ui-field" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="A line for the person who reported it (optional)" aria-label="A line for the person who reported it (optional)" />
          <button type="button" className="ui-btn" disabled={busy} onClick={() => void settle()}>
            {busy ? "Saving…" : "Mark settled"}
          </button>
        </>
      )}
      <Said text={said.text} bad={said.bad} />
    </article>
  );
}

/* ---------------- Rules, and adding or changing a post ---------------- */
function RulesAgree({ home, onCancel }: { home: MarketHome; onCancel: () => void }) {
  const [ticked, setTicked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  async function agree() {
    setBusy(true);
    setSaid("");
    const result = await act("market:agree", () => marketAgree(), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    freshenMarket();
  }
  return (
    <section className="ui-card pp-card mk-rules" aria-label="The Market rules">
      <h1 className="pp-h2">{home.churchName}&apos;s Market rules</h1>
      <p className="pp-words mk-rules-text">{home.rules}</p>
      <p className="pp-hint">Problems go to the {home.officeName}.</p>
      <label className="mk-agree">
        <input type="checkbox" checked={ticked} onChange={(event) => setTicked(event.target.checked)} />
        <span>I agree to the Market rules</span>
      </label>
      <Said text={said} bad />
      <div className="pp-actions">
        <button type="button" className="ui-btn" disabled={!ticked || busy} onClick={() => void agree()}>
          {busy ? "Saving…" : "Continue"}
        </button>
        <button type="button" className="ui-btn is-quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}

type Draft = {
  title: string;
  body: string;
  category: string;
  priceKind: string;
  price: string;
  condition: string;
  location: string;
  neededBy: string;
  jobType: string;
  remote: boolean;
  pay: string;
  requirements: string;
  asOffice: string;
};
const BLANK: Draft = { title: "", body: "", category: "", priceKind: "price", price: "", condition: "", location: "", neededBy: "", jobType: "", remote: false, pay: "", requirements: "", asOffice: "" };

function PostForm({ home, kind: asked, editId, onDone, onCancel }: { home: MarketHome; kind: MarketKind | null; editId: number; onDone: (id: number) => void; onCancel: () => void }) {
  const me = useMe();
  const existing = useMarketPost(me.id, editId);
  if (editId) {
    return (
      <Loaded state={existing} shapes={<CardShapes count={2} label="Opening the post" />}>
        {(data) => (data.ok && data.post.mine ? <FormBody home={home} kind={data.post.kind} post={data.post} onDone={onDone} onCancel={onCancel} /> : <EmptyNote title="You can't change this post">{data.ok ? "Only the person who posted it can change it." : data.error}</EmptyNote>)}
      </Loaded>
    );
  }
  return <FormBody home={home} kind={asked ?? "sale"} post={null} onDone={onDone} onCancel={onCancel} />;
}

function FormBody({ home, kind, post, onDone, onCancel }: { home: MarketHome; kind: MarketKind; post: MarketPost | null; onDone: (id: number) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<Draft>(() =>
    post
      ? { title: post.title, body: post.body, category: post.category, priceKind: post.priceKind || "price", price: post.price, condition: post.condition, location: post.location, neededBy: post.neededBy, jobType: post.jobType, remote: post.remote, pay: post.pay, requirements: post.requirements, asOffice: post.office?.key ?? "" }
      : BLANK,
  );
  const [keep, setKeep] = useState<{ id: number; url: string }[]>(post?.photos ?? []);
  const [fresh, setFresh] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((now) => ({ ...now, [key]: value }));
  const photosOk = kind !== "job";
  const room = MAX_PHOTOS - keep.length - fresh.length;

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setSaid({ text: "", bad: false });
    const picked = [...files].slice(0, room);
    const made: string[] = [];
    for (const file of picked) {
      try {
        const small = await shrinkPicture(file, 1024, 300_000);
        if (small) made.push(small);
        else setSaid({ text: "One photo was too big even after shrinking. Try another.", bad: true });
      } catch {
        setSaid({ text: "That file isn't a photo Porchbook can use. Try another.", bad: true });
      }
    }
    setFresh((now) => [...now, ...made].slice(0, MAX_PHOTOS - keep.length));
    if (files.length > picked.length) setSaid({ text: `Up to ${MAX_PHOTOS} photos.`, bad: true });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act(
      "market:save",
      () => marketSave({ data: { id: post?.id ?? 0, kind, ...draft, photos: fresh, keep: keep.map((p) => p.id) } }),
      "That didn't save. Try again.",
    );
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    freshenMarket();
    onDone(result.id);
  }

  const kindName = MARKET_KINDS.find((k) => k.key === kind)?.name ?? "";
  return (
    <form className="ui-card pp-card tr-form mk-form" onSubmit={(event) => void save(event)}>
      <h1 className="pp-h2">{post ? "Change your post" : ADD_WORDS[kind]}</h1>
      <p className="pp-hint">
        {kindName} · only {home.churchName}&apos;s members see it.{kind === "service" ? " It also shows on your profile." : " It stays up for 30 days; you can renew it."}
      </p>
      {kind === "job" && home.postAs.length ? (
        <Field label="Post as">
          <select className="ui-field" value={draft.asOffice} onChange={(e) => set("asOffice", e.target.value)}>
            <option value="">Myself</option>
            {home.postAs.map((office) => (
              <option key={office.key} value={office.key}>
                {office.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field label={kind === "service" ? "What you do" : kind === "job" ? "Job title" : kind === "wanted" ? "What you need" : "What it is"}>
        <input
          className="ui-field"
          value={draft.title}
          maxLength={80}
          required
          onChange={(e) => set("title", e.target.value)}
          placeholder={kind === "service" ? "e.g. Electrician, Wedding photography" : kind === "job" ? "e.g. Shop assistant" : kind === "wanted" ? "e.g. A second-hand school desk" : "e.g. Gas cooker, two burners"}
        />
      </Field>
      <Field label="Kind">
        <select className="ui-field" value={draft.category} onChange={(e) => set("category", e.target.value)}>
          <option value="">Choose</option>
          {MARKET_CATEGORIES[kind].map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </Field>
      {kind === "sale" ? (
        <>
          <Field label="Price">
            <div className="tr-chips" role="group" aria-label="Price">
              <Chip on={draft.priceKind === "price"} onClick={() => set("priceKind", "price")}>
                A price
              </Chip>
              <Chip on={draft.priceKind === "free"} onClick={() => set("priceKind", "free")}>
                Free
              </Chip>
              <Chip on={draft.priceKind === "offer"} onClick={() => set("priceKind", "offer")}>
                Make an offer
              </Chip>
            </div>
          </Field>
          {draft.priceKind === "price" ? (
            <Field label="How much">
              <input className="ui-field" value={draft.price} maxLength={30} onChange={(e) => set("price", e.target.value)} placeholder="e.g. UGX 150,000" />
            </Field>
          ) : null}
          <Field label="Condition">
            <select className="ui-field" value={draft.condition} onChange={(e) => set("condition", e.target.value)}>
              <option value="">Choose</option>
              {CONDITIONS.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </Field>
        </>
      ) : null}
      {kind === "job" ? (
        <>
          <Field label="Kind of job">
            <select className="ui-field" value={draft.jobType} required onChange={(e) => set("jobType", e.target.value)}>
              <option value="">Choose</option>
              {JOB_TYPES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </Field>
          <label className="mk-agree">
            <input type="checkbox" checked={draft.remote} onChange={(e) => set("remote", e.target.checked)} />
            <span>Can be done remotely</span>
          </label>
          <Field label="Pay (optional)">
            <input className="ui-field" value={draft.pay} maxLength={60} onChange={(e) => set("pay", e.target.value)} placeholder="e.g. UGX 400,000–600,000 a month. Leave empty for “Discuss”" />
          </Field>
        </>
      ) : null}
      {kind === "wanted" ? (
        <Field label="Needed by (optional)">
          <input className="ui-field" type="date" value={draft.neededBy} onChange={(e) => set("neededBy", e.target.value)} />
        </Field>
      ) : null}
      <Field label={kind === "service" ? "Where you work (town or area)" : "Where"}>
        <input className="ui-field" value={draft.location} maxLength={80} onChange={(e) => set("location", e.target.value)} placeholder="e.g. Mbarara" />
      </Field>
      <Field label={kind === "job" ? "About the job" : kind === "service" ? "A short description" : "More about it"}>
        <textarea className="ui-field" rows={4} maxLength={1500} value={draft.body} onChange={(e) => set("body", e.target.value)} />
      </Field>
      {kind === "job" ? (
        <>
          <Field label="What applicants need (optional)">
            <textarea className="ui-field" rows={3} maxLength={1000} value={draft.requirements} onChange={(e) => set("requirements", e.target.value)} />
          </Field>
          <p className="mk-never-pay">Applicants never pay to apply. Porchbook shows this on every job.</p>
        </>
      ) : null}
      {photosOk ? (
        <Field label={`Photos (up to ${MAX_PHOTOS})`}>
          <div className="mk-photo-pick">
            {keep.map((item) => (
              <span key={item.id} className="mk-pick">
                <img src={item.url} alt="" />
                <button type="button" className="ui-iconbtn" aria-label="Remove this photo" onClick={() => setKeep((now) => now.filter((p) => p.id !== item.id))}>
                  <X size={16} aria-hidden="true" />
                </button>
              </span>
            ))}
            {fresh.map((url, index) => (
              <span key={url.slice(-24) + index} className="mk-pick">
                <img src={url} alt="" />
                <button type="button" className="ui-iconbtn" aria-label="Remove this photo" onClick={() => setFresh((now) => now.filter((_, i) => i !== index))}>
                  <X size={16} aria-hidden="true" />
                </button>
              </span>
            ))}
            {room > 0 ? (
              <label className="mk-pick is-add">
                <Camera size={22} aria-hidden="true" />
                <span>Add</span>
                <input type="file" accept="image/*" multiple onChange={(e) => void addPhotos(e.target.files).then(() => (e.target.value = ""))} />
              </label>
            ) : null}
          </div>
        </Field>
      ) : null}
      <p className="pp-hint">People contact you only through Porchbook. You don&apos;t need to share a phone number.</p>
      <Said text={said.text} bad={said.bad} />
      <div className="pp-actions">
        <button type="submit" className="ui-btn" disabled={busy}>
          {busy ? "Saving…" : post ? "Save" : "Post it"}
        </button>
        <button type="button" className="ui-btn is-quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="pp-field">
      <span className="ui-label">{label}</span>
      {children}
    </label>
  );
}

/* ---------------- On a member's profile ---------------- */
/** "Services" on a member's profile (their church only, while the Market is on). */
export function ProfileServices({ userId }: { userId: string }) {
  const me = useMe();
  const services = useMarketServices(me.id, userId);
  const data = services.data;
  if (!data || !data.on || !data.services.length) return services.problem && !data ? <Said text={services.problem} bad /> : null;
  return (
    <section className="mk-profile" aria-label="Services">
      <p className="ui-label pp-group">
        <HandHelping size={16} aria-hidden="true" /> Services
      </p>
      <ul className="mk-list">
        {data.services.map((post) => (
          <li key={post.id}>
            <Link to={"/market" as never} search={{ tab: "service", post: post.id } as never} className="ui-card mk-row">
              <span className="mk-thumb is-icon" aria-hidden="true">
                {KIND_ICON.service}
              </span>
              <span className="mk-row-words">
                <span className="mk-row-title">{post.title}</span>
                <span className="mk-row-line">{[post.category, post.location].filter(Boolean).join(" · ")}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
