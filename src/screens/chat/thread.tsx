// R3 (17 Dec 2026): a one-to-one conversation, like a messaging app.
// - Header: Back, face (with the online dot), name, "is responding…" / "On the porch now"; calls; More.
// - Day labels, bubbles with replies, photos (signed, short-lived links: only these two people see them),
//   links, reactions, Edited, the time and ticks (sending, sent, seen).
// - Press and hold a message (or right-click) for its menu: react, reply, copy, edit, star, pin, delete.
//   Swipe a message right to reply.
// - The typing box with a camera, riding just above the keyboard.
// Everything loads through chat-data.ts (live on the shared clock); every action goes through `act`.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Camera, Check, CheckCheck, Clock, Copy, MoreVertical, Pencil, Pin, Reply, Search, Star, Trash2, User, X } from "lucide-react";
import { CallButton } from "@/screens/calls/call-button";
import { PhotoViewer } from "@/components/porch/photo-viewer";
import { after } from "@/lib/data/live";
import { reportProblem } from "@/lib/data/problems";
import { sendMessage, setResponding } from "@/lib/porch/api";
import { deleteMessage, editMessage, pinMessage, reactMessage, starMessage } from "@/lib/porch/chat";
import { pingInbox } from "@/lib/porch/inbox-events";
import { CHAT_REACTS, type DirectMessage, type ThreadPage } from "@/lib/porch/model";
import { onlineState, usePorch } from "@/lib/porch/presence-store";
import { shrinkPicture } from "@/lib/porch/shrink-picture";
import { act } from "@/ui/act";
import { Face, LinkedText, Loaded, Said } from "@/ui/parts";
import { Sheet } from "@/ui/sheet";
import { useMe } from "@/screens/porch/porch-data";
import { freshenThread, markThreadRead, useThread } from "./chat-data";
import { BackToChat, Compose, Convo, Messages } from "./convo-parts";
import { clock, dayLabel } from "./when";

const PHOTO_ONLY = "📷 Photo";
const HOLD_MS = 420;

/** A message on its way: shown at once, until the server's copy of it arrives. */
type Sending = { tempId: number; message: DirectMessage; sentAt: number; failed: boolean };

/** The server's copy of a message I just sent (same words, mine, written around then). */
function arrived(page: ThreadPage, item: Sending) {
  return page.messages.some((message) => message.mine && message.body === item.message.body && Date.parse(message.createdAt) >= item.sentAt - 120_000);
}

export function ThreadScreen({ userId }: { userId: string }) {
  const me = useMe();
  const thread = useThread(me.id, userId, me.seed);
  return (
    <Loaded
      state={thread}
      shapes={
        <Convo label="Conversation" head={<BackToChat />} compose={null}>
          <div className="ch-messages" role="status" aria-label="Opening the conversation">
            <span className="ui-shape ch-shape-bubble" />
            <span className="ui-shape ch-shape-bubble is-mine" />
            <span className="ui-shape ch-shape-bubble" />
          </div>
        </Convo>
      }
    >
      {(page) => {
        if (!page.profile) {
          return (
            <div className="ch-note-card">
              <h1>Nobody here yet</h1>
              <p>That person isn't in your church on Porchbook.</p>
              <Link to="/messages" className="ui-btn">
                Back to Chat
              </Link>
            </div>
          );
        }
        if (page.isSelf) {
          // My Space is off: its notes were copied into My notebook ("From My Space").
          return (
            <div className="ch-note-card">
              <h1>Your notes moved</h1>
              <p>Everything you wrote in My Space is now in My notebook, in a note called "From My Space".</p>
              <div className="ch-note-actions">
                <a href="/read/notebook" className="ui-btn">
                  Open My notebook
                </a>
                <Link to="/messages" className="ui-btn is-quiet">
                  Back to Chat
                </Link>
              </div>
            </div>
          );
        }
        return <Conversation userId={userId} page={page} />;
      }}
    </Loaded>
  );
}

function Conversation({ userId, page }: { userId: string; page: ThreadPage }) {
  const me = useMe();
  usePorch(); // draws the "on the porch now" dot again when it changes
  const profile = page.profile!;
  const first = profile.displayName.split(/\s+/)[0] || profile.displayName;
  const [draft, setDraft] = useState("");
  const [photo, setPhoto] = useState("");
  const [reply, setReply] = useState<DirectMessage | null>(null);
  const [editing, setEditing] = useState<DirectMessage | null>(null);
  const [menu, setMenu] = useState<DirectMessage | null>(null);
  const [more, setMore] = useState(false);
  const [searching, setSearching] = useState(false);
  const [find, setFind] = useState("");
  const [starsOnly, setStarsOnly] = useState(false);
  const [bigPhoto, setBigPhoto] = useState("");
  const [sending, setSending] = useState<Sending[]>([]);
  const [said, setSaid] = useState({ text: "", bad: false });
  const [follow, setFollow] = useState(0);
  const press = useRef<{ id: number; at: number; x: number; y: number; swiped: boolean } | null>(null);

  // Open means read: the list's unread count for this person goes at once, and stays gone while it's open
  // (each refresh of the conversation marks it read on the server too).
  useEffect(() => {
    markThreadRead(me.id, userId);
  }, [page, me.id, userId]);
  // The chat list and the Chat tab's count catch up when something new arrives here.
  const newestId = page.messages.at(-1)?.id ?? 0;
  useEffect(() => {
    if (newestId) pingInbox();
  }, [newestId]);

  // "is responding…": tell the other person only when it changes (not on every key), and stop on leaving.
  const responding = draft.trim().length > 0 && !editing;
  const told = useRef(false);
  useEffect(() => {
    if (responding === told.current) return;
    told.current = responding;
    void act("chat:responding", () => setResponding({ data: { userId, on: responding, ...me.seed } }).then(() => ({ ok: true as const })), "");
  }, [responding, userId, me.seed]);
  useEffect(
    () => () => {
      if (told.current) void act("chat:responding", () => setResponding({ data: { userId, on: false, ...me.seed } }).then(() => ({ ok: true as const })), "");
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId],
  );

  // Messages on their way leave once the server has them.
  useEffect(() => {
    setSending((list) => (list.some((item) => !item.failed && arrived(page, item)) ? list.filter((item) => item.failed || !arrived(page, item)) : list));
  }, [page]);

  function tell(text: string, bad = false) {
    setSaid({ text, bad });
    if (text && !bad) after("chat:said", 2000, () => setSaid({ text: "", bad: false }));
  }

  async function run(where: string, task: () => Promise<{ ok: boolean; error?: string }>, fallback: string) {
    tell("");
    setMenu(null);
    const result = await act(where, async () => {
      const answer = await task();
      return answer.ok ? { ok: true as const } : { ok: false as const, error: answer.error ?? fallback };
    }, fallback);
    if (!result.ok) tell(result.error, true);
    freshenThread(me.id, userId);
    return result.ok;
  }

  async function send() {
    const body = draft.trim();
    if (!body && !photo) return;
    if (editing) {
      const done = await run("chat:edit", () => editMessage({ data: { messageId: editing.id, body, ...me.seed } }), "Couldn't save that change. Try again.");
      if (done) {
        setEditing(null);
        setDraft("");
      }
      return;
    }
    const tempId = -Date.now();
    const item: Sending = {
      tempId,
      sentAt: Date.now(),
      failed: false,
      message: {
        id: tempId,
        authorId: me.id,
        body: body || PHOTO_ONLY,
        photo: photo || "",
        createdAt: new Date().toISOString(),
        mine: true,
        edited: false,
        deleted: false,
        replyTo: reply?.id ?? null,
        replyBody: reply ? (reply.deleted ? "Deleted message" : reply.body) : "",
        starred: false,
        reactions: [],
        canEdit: false,
        canDeleteAll: false,
      },
    };
    const answering = reply;
    const picture = photo;
    setSending((list) => [...list, item]);
    setDraft("");
    setPhoto("");
    setReply(null);
    setFollow((n) => n + 1);
    tell("");
    const result = await act("chat:send", () => sendMessage({ data: { userId, body, photo: picture || undefined, replyTo: answering?.id ?? null, ...me.seed } as never }), "Couldn't send that. Check your connection and try again.");
    if (!result.ok) {
      // Nothing is lost: the words, photo and reply come back to the typing box.
      setSending((list) => list.filter((one) => one.tempId !== tempId));
      setDraft(body);
      setPhoto(picture);
      setReply(answering);
      tell(result.error, true);
      return;
    }
    freshenThread(me.id, userId);
  }

  // Press and hold opens the menu when you let go (no timers); a right-click or the phone's own
  // long-press menu opens it too. A swipe right starts a reply.
  function pressStart(message: DirectMessage, event: ReactPointerEvent) {
    if (message.deleted || message.id < 0) return;
    press.current = { id: message.id, at: event.timeStamp, x: event.clientX, y: event.clientY, swiped: false };
  }
  function pressMove(message: DirectMessage, event: ReactPointerEvent) {
    const p = press.current;
    if (!p || p.id !== message.id) return;
    const dx = event.clientX - p.x;
    const dy = event.clientY - p.y;
    if (Math.abs(dy) > 24) press.current = null;
    else if (!p.swiped && dx > 64 && Math.abs(dy) < 40) {
      p.swiped = true;
      setReply(message);
      setEditing(null);
    }
  }
  function pressEnd(message: DirectMessage, event: ReactPointerEvent) {
    const p = press.current;
    press.current = null;
    if (!p || p.id !== message.id || p.swiped) return;
    if (event.timeStamp - p.at >= HOLD_MS && Math.abs(event.clientX - p.x) < 12 && Math.abs(event.clientY - p.y) < 12) setMenu(message);
  }

  const here = onlineState(profile.userId) !== null;
  const meta = [profile.role, profile.team].filter(Boolean).join(" · ");
  const needle = find.trim().toLowerCase();
  const shown = [...page.messages, ...sending.map((item) => item.message)].filter((message) => {
    if (starsOnly && !message.starred) return false;
    return !needle || message.body.toLowerCase().includes(needle) || message.replyBody.toLowerCase().includes(needle);
  });
  let lastDay = "";

  const head = (
    <>
      <BackToChat />
      <Link to="/people/$userId" params={{ userId: profile.userId }} className="ch-who">
        <span className="ch-face">
          <Face name={profile.displayName} imageUrl={profile.imageUrl} id={profile.userId} size={40} />
          {here ? <span className="ch-dot" aria-hidden="true" /> : null}
        </span>
        <span className="ch-who-words">
          <span className="ch-who-name">{profile.displayName}</span>
          <span className={`ch-who-line${here && !page.responding ? " is-here" : ""}`}>{page.responding ? `${first} is responding…` : here ? "On the porch now" : meta || "Private"}</span>
        </span>
      </Link>
      <CallButton userId={profile.userId} name={profile.displayName} />
      <CallButton video userId={profile.userId} name={profile.displayName} />
      <button type="button" className="ui-iconbtn" aria-label="More" onClick={() => setMore(true)}>
        <MoreVertical size={20} aria-hidden="true" />
      </button>
    </>
  );

  const bars = (
    <>
      {searching ? (
        <div className="ch-bar">
          <button
            type="button"
            className="ui-iconbtn"
            aria-label="Close search"
            onClick={() => {
              setSearching(false);
              setFind("");
              setStarsOnly(false);
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
          <label className="ch-bar-search">
            <span className="sr-only">Search this chat</span>
            <input autoFocus type="search" value={find} onChange={(event) => setFind(event.target.value)} placeholder="Search this chat" />
          </label>
          <button type="button" className={`ui-chip${starsOnly ? " is-on" : ""}`} aria-pressed={starsOnly} onClick={() => setStarsOnly((on) => !on)}>
            Starred
          </button>
        </div>
      ) : null}
      {page.pinned ? (
        <button type="button" className="ch-bar ch-pinned" onClick={() => document.getElementById(`msg-${page.pinned?.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}>
          <Pin size={16} aria-hidden="true" />
          <span>Pinned · {page.pinned.body}</span>
        </button>
      ) : null}
    </>
  );

  const compose = (
    <div className="ch-bottom">
      {photo ? (
        <div className="ch-bar ch-ready">
          <img src={photo} alt="" className="ch-thumb" />
          <span>Photo ready · add a caption or tap Send</span>
          <button type="button" className="ui-iconbtn" aria-label="Remove the photo" onClick={() => setPhoto("")}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      {reply ? (
        <div className="ch-bar ch-ready">
          <Reply size={16} aria-hidden="true" />
          <span>Reply · {reply.deleted ? "Deleted message" : reply.body}</span>
          <button type="button" className="ui-iconbtn" aria-label="Cancel reply" onClick={() => setReply(null)}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      {editing ? (
        <div className="ch-bar ch-ready">
          <Pencil size={16} aria-hidden="true" />
          <span>Editing</span>
          <button
            type="button"
            className="ui-iconbtn"
            aria-label="Cancel edit"
            onClick={() => {
              setEditing(null);
              setDraft("");
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <Said text={said.text} bad={said.bad} />
      <Compose
        id="private-note"
        value={draft}
        onChange={setDraft}
        onSend={() => void send()}
        placeholder={editing ? "Edit message" : `Message ${first}…`}
        maxLength={2000}
        canSend={Boolean(draft.trim() || photo)}
        extra={
          editing ? null : (
            <label className="ch-cam" aria-label="Send a photo">
              <Camera size={20} aria-hidden="true" />
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  shrinkPicture(file).then(
                    (small) => (small ? setPhoto(small) : tell("That photo is too large. Try another.", true)),
                    (error: unknown) => {
                      tell("Couldn't use that photo. Try another.", true);
                      reportProblem("chat:photo", error);
                    },
                  );
                }}
              />
            </label>
          )
        }
      />
    </div>
  );

  return (
    <Convo label={`Conversation with ${profile.displayName}`} head={head} bars={bars} compose={compose}>
      <Messages newest={String(shown.at(-1)?.id ?? "")} follow={follow}>
        {shown.length === 0 ? (
          <p className="ch-hello">{needle || starsOnly ? "Nothing matches." : "Say hello. Swipe a message right to reply, or press and hold it for more."}</p>
        ) : (
          shown.map((message) => {
            const day = dayLabel(message.createdAt);
            const showDay = day !== lastDay;
            lastDay = day;
            const photoOnly = Boolean(message.photo) && message.body === PHOTO_ONLY;
            return (
              <div key={message.id} id={`msg-${message.id}`} className={`ch-line${message.mine ? " is-mine" : ""}`}>
                {showDay ? <p className="ch-day">{day}</p> : null}
                <div
                  className={`ch-bubble${message.mine ? " is-mine" : ""}${message.deleted ? " is-deleted" : ""}`}
                  onPointerDown={(event) => pressStart(message, event)}
                  onPointerMove={(event) => pressMove(message, event)}
                  onPointerUp={(event) => pressEnd(message, event)}
                  onPointerCancel={() => (press.current = null)}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    if (!message.deleted && message.id > 0) setMenu(message);
                  }}
                >
                  {message.replyTo ? <p className="ch-quote">{message.replyBody || "Message"}</p> : null}
                  {message.photo && !message.deleted ? (
                    <button type="button" className="ch-photo" onPointerDown={(event) => event.stopPropagation()} onClick={() => setBigPhoto(message.photo ?? "")} aria-label="Open the photo">
                      <img src={message.photo} alt="Photo" loading="lazy" />
                    </button>
                  ) : null}
                  {message.deleted ? <p className="ch-gone">Message deleted</p> : photoOnly ? null : <LinkedText text={message.body} />}
                  {message.reactions.length ? (
                    <span className="ch-reacts">
                      {message.reactions.map((reaction) => (
                        <button
                          key={reaction.emoji}
                          type="button"
                          className={`ch-react${reaction.mine ? " is-mine" : ""}`}
                          aria-label={`${reaction.emoji} ${reaction.count}${reaction.mine ? ", yours: tap to take it back" : ""}`}
                          onPointerDown={(event) => event.stopPropagation()}
                          onClick={() => void run("chat:react", () => reactMessage({ data: { messageId: message.id, emoji: reaction.emoji, ...me.seed } }), "Couldn't react just now.")}
                        >
                          {reaction.emoji} {reaction.count}
                        </button>
                      ))}
                    </span>
                  ) : null}
                  <span className="ch-meta">
                    {message.starred ? <Star size={12} aria-label="Starred" /> : null}
                    {message.edited ? <span>Edited</span> : null}
                    <time dateTime={message.createdAt}>{clock(message.createdAt)}</time>
                    {message.mine && !message.deleted ? (
                      message.id < 0 ? (
                        <Clock size={12} aria-label="Sending" />
                      ) : message.seen ? (
                        <CheckCheck size={15} className="ch-seen" aria-label="Seen" />
                      ) : (
                        <Check size={15} aria-label="Sent" />
                      )
                    ) : null}
                  </span>
                </div>
              </div>
            );
          })
        )}
        {page.responding ? (
          <div className="ch-line">
            <p className="ch-bubble ch-typing">{first} is responding…</p>
          </div>
        ) : null}
      </Messages>

      <Sheet open={more} onClose={() => setMore(false)} title={profile.displayName} tag="chat:more">
        <div className="ch-actions">
          <button
            type="button"
            onClick={() => {
              setMore(false);
              setStarsOnly(false);
              setSearching(true);
            }}
          >
            <Search size={20} aria-hidden="true" /> Search this chat
          </button>
          <button
            type="button"
            onClick={() => {
              setMore(false);
              setSearching(true);
              setStarsOnly(true);
            }}
          >
            <Star size={20} aria-hidden="true" /> Starred messages
          </button>
          <Link to="/people/$userId" params={{ userId: profile.userId }} onClick={() => setMore(false)}>
            <User size={20} aria-hidden="true" /> View {first}'s page
          </Link>
        </div>
      </Sheet>

      <Sheet open={Boolean(menu)} onClose={() => setMenu(null)} title="Message" tag="chat:menu">
        {menu ? (
          <>
            <div className="ch-react-row">
              {CHAT_REACTS.map((emoji) => (
                <button key={emoji} type="button" className="ch-react-big" aria-label={`React ${emoji}`} onClick={() => void run("chat:react", () => reactMessage({ data: { messageId: menu.id, emoji, ...me.seed } }), "Couldn't react just now.")}>
                  {emoji}
                </button>
              ))}
            </div>
            <div className="ch-actions">
              <button
                type="button"
                onClick={() => {
                  setReply(menu);
                  setEditing(null);
                  setMenu(null);
                }}
              >
                <Reply size={20} aria-hidden="true" /> Reply
              </button>
              {menu.body && !(menu.photo && menu.body === PHOTO_ONLY) ? (
                <button
                  type="button"
                  onClick={() => {
                    const words = menu.body;
                    setMenu(null);
                    void act("chat:copy", () => navigator.clipboard.writeText(words).then(() => ({ ok: true as const })), "Couldn't copy.").then((result) => tell(result.ok ? "Copied" : result.error, !result.ok));
                  }}
                >
                  <Copy size={20} aria-hidden="true" /> Copy
                </button>
              ) : null}
              {menu.canEdit && !menu.photo ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(menu);
                    setReply(null);
                    setDraft(menu.body);
                    setMenu(null);
                  }}
                >
                  <Pencil size={20} aria-hidden="true" /> Edit
                </button>
              ) : null}
              <button type="button" onClick={() => void run("chat:star", () => starMessage({ data: { messageId: menu.id, ...me.seed } }), "Couldn't star that.")}>
                <Star size={20} aria-hidden="true" /> {menu.starred ? "Unstar" : "Star"}
              </button>
              <button type="button" onClick={() => void run("chat:pin", () => pinMessage({ data: { messageId: menu.id, ...me.seed } }), "Couldn't pin that.")}>
                <Pin size={20} aria-hidden="true" /> {page.pinned?.id === menu.id ? "Unpin" : "Pin"}
              </button>
              <button type="button" className="is-danger" onClick={() => void run("chat:delete", () => deleteMessage({ data: { messageId: menu.id, everyone: false, ...me.seed } }), "Couldn't delete that.")}>
                <Trash2 size={20} aria-hidden="true" /> Delete for me
              </button>
              {menu.canDeleteAll ? (
                <button type="button" className="is-danger" onClick={() => void run("chat:delete", () => deleteMessage({ data: { messageId: menu.id, everyone: true, ...me.seed } }), "Couldn't delete that.")}>
                  <Trash2 size={20} aria-hidden="true" /> Delete for everyone
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </Sheet>

      {bigPhoto ? <PhotoViewer src={bigPhoto} title="Photo" onClose={() => setBigPhoto("")} /> : null}
    </Convo>
  );
}
