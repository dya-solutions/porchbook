// R2 (16 Dec 2026): the Porch tab (design-reference/Porch.dc.html and Public.dc.html, brand look).
// My porch: people waiting to join (admins), "on the porch now", the post box, the rooms, and the feed.
// Public porch: posts from the porches you follow (public.tsx).

import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { PbIcon } from "@/components/porch/pb-shell";
import { choosePresence, usePorch } from "@/lib/porch/presence-store";
import { ROOMS, ROOM_META, type FeedFilter, type Post } from "@/lib/porch/model";
import type { Seed } from "@/frame/frame-data";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Face, Loaded, Said } from "@/ui/parts";
import { mineChoice, olderPosts, useCanModerate, useFeed, useMe, useWaitingToJoin } from "./porch-data";
import { PostBox } from "./post-box";
import { PostCard, ROOM_ICON } from "./post-card";
import { PublicPorch } from "./public";

export function PorchScreen({ room, view }: { room: FeedFilter; view: "mine" | "public" }) {
  const { id: me, seed } = useMe();
  return (
    <div className="po-screen">
      <nav className="po-switch" aria-label="Which porch">
        <Link to="/" search={{ room: "all" } as never} aria-current={view === "mine" ? "page" : undefined} className={view === "mine" ? "is-on" : undefined}>
          <PbIcon name="porch" size={18} />
          My porch
        </Link>
        <Link to="/" search={{ room: "all", view: "public" } as never} aria-current={view === "public" ? "page" : undefined} className={view === "public" ? "is-on" : undefined}>
          <PbIcon name="globe" size={18} />
          Public porch
        </Link>
      </nav>
      {view === "public" ? (
        <PublicPorch />
      ) : (
        <>
          <WaitingToJoin me={me} />
          <OnThePorch />
          <PostBox me={me} seed={seed} filter={room} />
          <Feed me={me} seed={seed} filter={room} />
        </>
      )}
    </div>
  );
}

/** Admins: people asking to join, one tap from the list. */
function WaitingToJoin({ me }: { me: string }) {
  const count = useWaitingToJoin(me);
  if (!count) return null;
  return (
    <Link to="/manage" search={{ s: "members", f: "waiting" } as never} className="ui-card po-waiting">
      <span className="po-waiting-count" aria-hidden="true">
        {count > 99 ? "99+" : count}
      </span>
      <span className="po-grow">
        <strong>
          {count} {count === 1 ? "person" : "people"} waiting to join
        </strong>
        <small>They're asking to join your church</small>
      </span>
      <span className="po-waiting-go">Review</span>
    </Link>
  );
}

/** Asked once: show yourself on the porch? Afterwards, how many are on the porch now. */
function OnThePorch() {
  const porch = usePorch();
  const [said, setSaid] = useState({ text: "", bad: false });
  if (!porch.loaded) return null;
  if (!porch.chose) {
    const choose = async (status: "online" | "hidden") => {
      const result = await act("porch:presence", async () => {
        await choosePresence(status);
        return { ok: true as const };
      }, "That didn't save. Try again.");
      setSaid(result.ok ? { text: status === "online" ? "Your church can see you're here." : "You're hidden. Change it any time in Who's here.", bad: false } : { text: result.error, bad: true });
    };
    return (
      <div className="ui-card po-ask-show" role="group" aria-label="Show you're on the porch">
        <p>Show your church you're on the Porch now?</p>
        <div className="ui-row">
          <button type="button" className="ui-btn" onClick={() => void choose("online")}>
            Show me
          </button>
          <button type="button" className="ui-btn is-quiet" onClick={() => void choose("hidden")}>
            Not now
          </button>
        </div>
        <Said text={said.text} bad={said.bad} />
      </div>
    );
  }
  const hidden = porch.status === "hidden";
  return (
    <>
      <Link to="/presence" className="ui-card po-here" aria-label="Who is on the porch">
        {porch.people.length ? (
          <span className="po-faces">
            {porch.people.slice(0, 3).map((person) => (
              <Face key={person.userId} id={person.userId} name={person.name} imageUrl={person.imageUrl} size={30} />
            ))}
          </span>
        ) : null}
        <span className="po-grow">
          <span className={`po-dot${hidden ? " is-off" : ""}`} aria-hidden="true" />
          {hidden ? (
            "You're hidden from the porch"
          ) : (
            <>
              <b>{porch.count}</b> on the porch now
            </>
          )}
        </span>
        <span className="po-here-go">{hidden ? "Show me" : "Who's here"} ›</span>
      </Link>
      <Said text={said.text} bad={said.bad} />
    </>
  );
}

function Rooms({ filter, mine, onMine }: { filter: FeedFilter; mine: boolean; onMine: () => void }) {
  return (
    <nav className="ui-chips" aria-label="Rooms">
      {(["all", ...ROOMS] as FeedFilter[]).map((item) => (
        <Link key={item} to="/" search={{ room: item } as never} aria-current={filter === item ? "page" : undefined} className={`ui-chip${filter === item ? " is-on" : ""}`}>
          {item === "all" ? null : <PbIcon name={ROOM_ICON[item]} size={15} />}
          {item === "all" ? "All" : ROOM_META[item].label}
        </Link>
      ))}
      <button type="button" aria-pressed={mine} className={`ui-chip${mine ? " is-on" : ""}`} onClick={onMine}>
        <PbIcon name="person" size={15} />
        Mine
      </button>
    </nav>
  );
}

function Feed({ me, seed, filter }: { me: string; seed: Seed; filter: FeedFilter }) {
  const [mine, setMine] = useState(() => mineChoice.get());
  const feed = useFeed(me, seed, filter, mine);
  const moderator = useCanModerate(me);
  const [older, setOlder] = useState<Post[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [paging, setPaging] = useState(false);
  const [said, setSaid] = useState("");
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);

  // A different room (or Mine) starts from its first page.
  useEffect(() => {
    setOlder([]);
    setMore(null);
    setSaid("");
  }, [filter, mine]);
  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const first = feed.data?.posts ?? [];
  const posts = [...first, ...older.filter((post) => !first.some((p) => p.id === post.id))];
  const hasMore = more ?? feed.data?.hasMore ?? false;

  async function loadOlder() {
    const last = posts.at(-1);
    if (!last || paging) return;
    setPaging(true);
    setSaid("");
    const result = await act("porch:older", async () => ({ ok: true as const, page: await olderPosts(filter, mine, last.createdAt, seed) }), "Older posts didn't load. Try again.");
    setPaging(false);
    if (!result.ok) {
      setSaid(result.error);
      return;
    }
    setOlder((list) => [...list, ...result.page.posts]);
    setMore(result.page.hasMore);
  }

  const swap = (id: number) => (post: Post | null) =>
    setOlder((list) => (post ? list.map((item) => (item.id === id ? post : item)) : list.filter((item) => item.id !== id)));

  return (
    <section className="po-feed" aria-label="Posts">
      <Rooms
        filter={filter}
        mine={mine}
        onMine={() => {
          mineChoice.set(!mine);
          setMine(!mine);
        }}
      />
      {offline && posts.length ? <p className="po-offline" role="status">No data: showing the posts saved on this phone. Posting, reactions and replies wait for data.</p> : null}
      <Loaded state={feed} shapes={<CardShapes label="Loading the posts" />}>
        {() =>
          posts.length === 0 ? (
            <EmptyNote title="The Porch is quiet">
              {mine ? "You haven't posted here yet. Tap Share with your porch to write something." : filter === "all" ? "Inspire them, inform them, or inquire. Tap Share with your porch to write the first post." : `Nothing in ${ROOM_META[filter].label} yet. Be the first.`}
            </EmptyNote>
          ) : (
            <ul className="po-list">
              {posts.map((post, index) => (
                <li key={post.id}>
                  {mine && index === 0 && post.afloat ? <p className="po-section">Your posts</p> : null}
                  {mine && index > 0 && posts[index - 1].afloat && !post.afloat ? <p className="po-section">Everyone else</p> : null}
                  <PostCard post={post} me={me} seed={seed} moderator={moderator} onFresh={older.some((item) => item.id === post.id) ? swap(post.id) : undefined} />
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {posts.length && hasMore ? (
        <button type="button" className="ui-btn is-quiet po-older" disabled={paging} onClick={() => void loadOlder()}>
          {paging ? "Loading…" : "Older posts"}
        </button>
      ) : null}
      <Said text={said} bad />
    </section>
  );
}
