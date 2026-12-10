// 10 Dec 2026 (chat rebuild): a group's conversation, like a messaging app.
// - Header: Back, the group's face and name (tap it for Group info), member count.
// - Bubbles with the writer's name, times and day labels; the typing box stays above the keyboard.
// - Group info: name, members, leave; the leader adds or removes people (the existing group page).
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, Send, Users } from "lucide-react";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { addGroupNote, getGroup, type GroupPage } from "@/lib/porch/groups";
import { PbAvatar, useConversationOpen } from "@/components/porch/pb-shell";
import { GroupHomeView } from "@/components/porch/groups-plain";
import { useBackLayer } from "@/lib/porch/back-stack";
import { useVisibleScreen } from "@/lib/porch/shrink-picture";
import { LinkText } from "@/components/porch/bits";
import { Fault } from "@/components/porch/trouble";

function dayLabel(iso: string) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const start = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(new Date(t))) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
const clock = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
};

export function GroupChat({ groupId }: { groupId: string }) {
  const user = useCurrentUser();
  const navigate = useNavigate();
  useConversationOpen();
  const [page, setPage] = useState<GroupPage | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing">("loading");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const [info, setInfo] = useState(false);
  useBackLayer(info, () => setInfo(false), "group:info");
  const screen = useVisibleScreen();
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const id = Number(groupId);
  const seed = { displayName: user?.displayName ?? "", email: user?.primaryEmail ?? null, imageUrl: null };

  useEffect(() => {
    if (!user?.id || !Number.isInteger(id)) return;
    let cancel = false;
    const load = () =>
      getGroup({ data: { id, ...seed } })
        .then((next) => {
          if (cancel) return;
          if (!next) setStatus("missing");
          else {
            setPage((old) => (old && old.notes.length === next.notes.length && old.members.length === next.members.length && old.notes.at(-1)?.id === next.notes.at(-1)?.id ? old : next));
            setStatus("ready");
          }
        })
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(load, 3000);
    return () => {
      cancel = true;
      window.clearInterval(timer);
    };
  }, [user?.id, id, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [page?.notes]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || busy || !page) return;
    setBusy(true);
    setError("");
    setDraft("");
    stick.current = true;
    const result = await addGroupNote({ data: { groupId: id, body, ...seed } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) {
      setDraft(body);
      setError(result && !result.ok ? result.error : "Couldn't send. Check your data.");
      return;
    }
    setTick((n) => n + 1);
  }

  if (status === "missing") {
    return (
      <div className="pb">
        <div className="pb-card" style={{ padding: "28px 20px", textAlign: "center" }}>
          <h1 className="pb-ttl">That group isn&apos;t yours</h1>
          <p className="pb-quiet">Only people the leader added can open it.</p>
          <Link to="/messages" className="pb-btn" style={{ marginTop: 12 }}>
            Back to Chat
          </Link>
        </div>
      </div>
    );
  }

  let lastDay = "";
  const back = () => (window.history.length > 1 ? window.history.back() : void navigate({ to: "/messages" }));

  return (
    <div
      className="pb pb-convo pc-thread pb-convo-full flex flex-col lg:relative lg:h-[calc(100dvh-8.5rem)] lg:overflow-hidden lg:rounded-3xl"
      style={screen ? ({ ["--convo-h" as string]: `${screen.height}px`, ["--convo-top" as string]: `${screen.top}px` }) : undefined}
    >
      <header className="pb-convo-head">
        <button type="button" aria-label="Back" className="pb-iconbtn" onClick={back}>
          <ChevronLeft className="size-5" aria-hidden="true" />
        </button>
        <button type="button" className="pb-convo-who" onClick={() => setInfo(true)} aria-label="Group info">
          <PbAvatar name={page?.name ?? "Group"} size={40} />
          <span className="min-w-0">
            <span className="block truncate" style={{ fontWeight: 700, fontSize: 16 }}>
              {page?.name ?? "Group"}
            </span>
            <span className="block truncate" style={{ fontSize: 13, color: "var(--pb-quiet)" }}>
              {page ? `${page.members.length} ${page.members.length === 1 ? "member" : "members"} · tap for group info` : "Opening…"}
            </span>
          </span>
        </button>
        <button type="button" aria-label="Group info" className="pb-iconbtn pb-iconbtn-plain" onClick={() => setInfo(true)}>
          <Users className="size-5" />
        </button>
      </header>
      <div
        ref={scroller}
        className="pb-convo-notes"
        onScroll={(event) => {
          const el = event.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {!page ? (
          <div className="bv-skeleton" style={{ padding: 16 }} aria-label="Opening">
            {[60, 45, 70].map((w) => (
              <span key={w} style={{ width: `${w}%`, height: 36, borderRadius: 14 }} />
            ))}
          </div>
        ) : page.notes.length === 0 ? (
          <p className="pb-quiet" style={{ paddingTop: 40, textAlign: "center", fontSize: 14 }}>
            No messages yet. Say hello to the group.
          </p>
        ) : (
          page.notes.map((note) => {
            const day = dayLabel(note.createdAt);
            const showDay = day !== lastDay;
            lastDay = day;
            const mine = note.authorId === user?.id;
            return (
              <div key={note.id}>
                {showDay ? <p className="pb-convo-day">{day}</p> : null}
                <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div className={`ofc-bubble${mine ? " is-mine" : ""}`}>
                    {mine ? null : <p className="pb-convo-author">{note.authorName}</p>}
                    <LinkText text={note.body} linkClass="underline underline-offset-2" />
                    <p className="ofc-bubble-meta" style={{ textAlign: mine ? "right" : "left" }}>
                      <time dateTime={note.createdAt}>{clock(note.createdAt)}</time>
                    </p>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
      <form onSubmit={send} className="ofc-compose pb-convo-compose">
        <label className="sr-only" htmlFor="group-note">
          Message
        </label>
        <textarea
          id="group-note"
          className="ofc-compose-box"
          rows={1}
          maxLength={800}
          value={draft}
          placeholder={page ? `Message ${page.name}…` : "Message…"}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button type="submit" aria-label="Send" className="ofc-send" disabled={busy || !draft.trim()}>
          <Send className="size-5" aria-hidden="true" />
        </button>
      </form>
      <Fault text={error} className="px-3 pb-2" />
      {info ? (
        <div className="pb-group-info" role="dialog" aria-label="Group info">
          <header className="pb-convo-head">
            <button type="button" aria-label="Back" className="pb-iconbtn" onClick={() => window.history.back()}>
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <span style={{ fontWeight: 700, fontSize: 17, flex: 1 }}>Group info</span>
          </header>
          <div className="pb-group-info-body">
            <div className="pb-group-info-face">
              <PbAvatar name={page?.name ?? "Group"} size={84} />
            </div>
            <GroupHomeView groupId={groupId} onBack={() => window.history.back()} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
