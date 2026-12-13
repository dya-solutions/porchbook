// 12 Dec 2026 (JT, Part B): Offices, one clear experience (office-desk.ts, OFFICES.md).
//   DeskHome: the Offices tab (each office: name, one line, its head's name and photo).
//   DeskOffice: an office page with Back. Members: the team's names and the office's actions, and
//     their own requests with one status (Sent → Seen → Confirmed/Answered). The office team also
//     gets the "Office team" section: Requests (New / Assigned to me / All open / Done), Documents,
//     Team chat, the team itself, and (the head) Settings.
//   ManageOffices: Manage → Offices for admins (templates, edit, reorder, remove, teams, open counts).
import { loadProblem } from "@/lib/auth/connection";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { PbAvatar, useConversationOpen } from "@/components/porch/pb-shell";
import { removeOffice, updateOffice } from "@/lib/porch/offices";
import { uploadDirect } from "@/lib/porch/direct-upload";
import {
  DESK_ACTIONS,
  POSITIONS,
  POSITION_DOES,
  POSITION_NAMES,
  STATUS_NAMES,
  TEMPLATES,
  apptTime,
  deskAcceptTime,
  deskCounterTime,
  requestTitle,
  deskAdmin,
  deskAnswer,
  deskAssign,
  deskComments,
  deskCreate,
  deskDocDelete,
  deskDocs,
  deskHome,
  deskInbox,
  deskMine,
  deskMove,
  deskOffice,
  deskPeople,
  deskRequest,
  deskSend,
  deskSetTeam,
  deskSettings,
  deskTeamChat,
  leadersChat,
  type DeskCard,
  type DeskStatus,
  type InboxFilter,
  type OfficeDoc,
  type Position,
} from "@/lib/porch/office-desk";

const when = (iso: string) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};
const sizeOf = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** One status, the same everywhere: Sent → Seen → Confirmed/Answered. */
export function DeskStatusTag({ status }: { status: DeskStatus }) {
  return <span className={`pb-tag ${status === "sent" ? "is-quiet" : "is-green"}`}>{STATUS_NAMES[status]}</span>;
}
/** Sent → Seen → Confirmed (appointments and letters) or Answered: finished steps filled, the current
 *  one highlighted, the ones still to come outlined. */
function DeskSteps({ status, room }: { status: DeskStatus; room: string }) {
  const last = room === "appoint" || room === "letter" ? "Confirmed" : "Answered";
  const at = status === "sent" ? 0 : status === "seen" ? 1 : 2;
  return (
    <ol className="dsk-steps" aria-label={`Status: ${STATUS_NAMES[status]}`}>
      {["Sent", "Seen", last].map((step, index) => (
        <li key={step} className={index < at ? "is-done" : index === at ? (index === 2 ? "is-done is-now" : "is-now") : "is-next"} aria-current={index === at ? "step" : undefined}>
          {index < at || index === 2 && at === 2 ? "✓ " : ""}
          {step}
        </li>
      ))}
    </ol>
  );
}

/** The phone's own date and time pickers; gives "YYYY-MM-DDTHH:MM" once both are chosen. */
function TimePick({ value, onChange, dayLabel = "Day", timeLabel = "Time" }: { value: string; onChange: (value: string) => void; dayLabel?: string; timeLabel?: string }) {
  const [day, setDay] = useState(value.slice(0, 10));
  const [time, setTime] = useState(value.slice(11, 16));
  const today = new Date();
  const min = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const set = (d: string, t: string) => {
    setDay(d);
    setTime(t);
    onChange(d && t ? `${d}T${t}` : "");
  };
  return (
    <span className="dsk-row2">
      <label className="ofc-lbl">
        {dayLabel}
        <input className="ofc-input" type="date" required value={day} min={min} onChange={(e) => set(e.target.value, time)} />
      </label>
      <label className="ofc-lbl">
        {timeLabel}
        <input className="ofc-input" type="time" required value={time} step={300} onChange={(e) => set(day, e.target.value)} />
      </label>
    </span>
  );
}

function Shell({ title, back, children, wide }: { title: string; back: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`pb ofc dsk${wide ? " is-wide" : ""}`}>
      <header className="dsk-head">
        {back}
        <h1 className="pb-ttl dsk-h1">{title}</h1>
      </header>
      {children}
    </div>
  );
}
const BackLink = ({ to, label = "Back" }: { to: string; label?: string }) => (
  <a href={to} className="pb-iconbtn" aria-label={label}>
    <ChevronLeft className="size-5" aria-hidden="true" />
  </a>
);
const BackButton = ({ onClick, label = "Back" }: { onClick: () => void; label?: string }) => (
  <button type="button" className="pb-iconbtn" aria-label={label} onClick={onClick}>
    <ChevronLeft className="size-5" aria-hidden="true" />
  </button>
);
const Problem = ({ text }: { text: string }) =>
  text ? (
    <p className="mbk-error" role="alert">
      {text}
    </p>
  ) : null;

// ---- the Offices tab ---------------------------------------------------------------------------
let homeMemory: { offices: DeskCard[]; isAdmin: boolean } | null = null;

export function DeskHome() {
  const [data, setData] = useState(homeMemory);
  const [error, setError] = useState("");
  useEffect(() => {
    deskHome()
      .then((result) => {
        homeMemory = { offices: result.offices, isAdmin: result.isAdmin };
        setData(homeMemory);
      })
      .catch(() => setError("Couldn't open the offices. Check the connection."));
  }, []);
  return (
    <div className="pb ofc dsk">
      <div>
        <h1 className="pb-ttl" style={{ fontSize: 28 }}>
          Offices
        </h1>
        <p className="pb-quiet" style={{ margin: "4px 0 0", fontSize: 15 }}>
          Reach the right people in your church.
        </p>
      </div>
      {error ? <p className="text-danger">{error}</p> : null}
      {!data && !error ? <p className="pb-quiet">Opening…</p> : null}
      {data?.offices.map((office) => (
        <a key={office.key} href={`/offices/${office.key}`} className="pb-card ofc-row dsk-card">
          <PbAvatar name={office.headName ?? office.name} imageUrl={office.headImage} id={office.headId ?? office.key} size={48} />
          <span className="ofc-words">
            <span className="ofc-name">{office.name}</span>
            {office.description ? <span className="ofc-hint">{office.description}</span> : null}
            <span className="dsk-head-line">{office.headName ? `Head: ${office.headName}` : "No head yet"}</span>
            {office.myPosition ? (
              <span className="dsk-mine">
                <span className="pb-tag is-accent">Your team · {office.myPosition}</span>
                {office.openCount ? <span className="pb-tag is-green">{office.openCount} new</span> : null}
              </span>
            ) : null}
          </span>
          <span className="pb-quiet" aria-hidden="true">
            ›
          </span>
        </a>
      ))}
      {data && !data.offices.length ? (
        <div className="pb-card" style={{ padding: 16 }}>
          <p style={{ margin: 0, fontWeight: 700 }}>No offices yet</p>
          <p className="pb-quiet" style={{ margin: "4px 0 0", fontSize: 14 }}>
            {data.isAdmin ? "Create your church's offices in Manage → Offices." : "Your church hasn't set up its offices yet."}
          </p>
        </div>
      ) : null}
      {data?.isAdmin ? (
        <Link to="/manage" search={{ s: "offices" } as never} className="pb-btn2" style={{ textDecoration: "none", alignSelf: "flex-start" }}>
          Manage offices
        </Link>
      ) : null}
    </div>
  );
}

// ---- an office page -------------------------------------------------------------------------------
type Page = Extract<Awaited<ReturnType<typeof deskOffice>>, { ok: true }>;
type View = { kind: "home" } | { kind: "action"; room: string } | { kind: "mine"; id: number } | { kind: "request"; id: number } | { kind: "team-chat" } | { kind: "docs" } | { kind: "team" } | { kind: "settings" };

export function DeskOffice({ officeKey, start }: { officeKey: string; start?: { request?: number; mine?: number; team?: boolean } }) {
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>(() =>
    start?.request ? { kind: "request", id: start.request } : start?.mine ? { kind: "mine", id: start.mine } : start?.team ? { kind: "team-chat" } : { kind: "home" },
  );
  const [said, setSaid] = useState("");
  const load = useCallback(
    () =>
      deskOffice({ data: { key: officeKey } })
        .then((result) => (result.ok ? setPage(result) : setError(result.error)))
        .catch(() => setError("Couldn't open the office. Check the connection.")),
    [officeKey],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const home = () => {
    setView({ kind: "home" });
    void load();
    window.scrollTo({ top: 0 });
  };

  if (error) return <Shell title="Office" back={<BackLink to="/offices" />}>{<p className="text-danger">{error}</p>}</Shell>;
  if (!page) return <Shell title="Office" back={<BackLink to="/offices" />}>{<p className="pb-quiet">Opening…</p>}</Shell>;

  const back = <BackButton onClick={home} label={`Back to ${page.office.name}`} />;
  if (view.kind === "action") return <ActionForm page={page} room={view.room} back={back} onSent={(id) => { setSaid("Sent. You'll see the office's answer here and in Chat."); setView({ kind: "mine", id }); }} />;
  if (view.kind === "mine") return <MyRequest officeKey={officeKey} id={view.id} back={back} said={said} />;
  if (view.kind === "request" && page.can.team) return <TeamRequest officeKey={officeKey} id={view.id} back={back} />;
  if (view.kind === "team-chat" && page.can.team) return <TeamChat officeKey={officeKey} name={page.office.name} back={back} />;
  if (view.kind === "docs" && page.can.team) return <Documents officeKey={officeKey} name={page.office.name} back={back} />;
  if (view.kind === "team" && (page.can.team || page.can.manageTeam)) return <TeamPeople page={page} back={back} onChanged={load} />;
  if (view.kind === "settings" && page.can.settings) return <Settings page={page} back={back} onSaved={home} />;

  const offers = page.office.actions.filter((a) => a !== "calendar");
  return (
    <Shell title={page.office.name} back={<BackLink to="/offices" label="Back to Offices" />}>
      {page.office.description ? <p className="dsk-desc">{page.office.description}</p> : null}
      <section className="pb-card dsk-team-names" aria-label="The team">
        {page.team.length ? (
          page.team.map((person) => (
            <span key={person.userId} className="dsk-person">
              <PbAvatar name={person.name} imageUrl={person.image} id={person.userId} size={40} />
              <span>
                <b>{person.name}</b>
                <small>{person.positionName}</small>
              </span>
            </span>
          ))
        ) : (
          <p className="pb-quiet" style={{ margin: 0 }}>
            No team yet.
          </p>
        )}
      </section>
      {offers.length ? <p className="ofc-sec">How can we help?</p> : null}
      {offers.map((room) => {
        const action = DESK_ACTIONS.find((a) => a.key === room);
        if (!action) return null;
        return (
          <button key={room} type="button" className="pb-card ofc-row dsk-action" onClick={() => setView({ kind: "action", room })}>
            <span className="ofc-words">
              <span className="ofc-name">{action.name}</span>
              <span className="ofc-hint">{action.hint}</span>
            </span>
            <span className="pb-quiet" aria-hidden="true">
              ›
            </span>
          </button>
        );
      })}
      {page.office.actions.includes("calendar") ? (
        <>
          <p className="ofc-sec">Weekly programme</p>
          <div className="pb-card dsk-programme">{page.programme ? page.programme : <span className="pb-quiet">The office hasn&apos;t added its weekly programme yet.</span>}</div>
        </>
      ) : null}
      {page.myRequests.length ? (
        <>
          <p className="ofc-sec">Your requests</p>
          {page.myRequests.map((r) => (
            <button key={r.id} type="button" className="pb-card ofc-row dsk-action" onClick={() => setView({ kind: "mine", id: r.id })}>
              <span className="ofc-words">
                <span className="ofc-name">{r.roomName}</span>
                <span className="ofc-hint">{r.lastBody}</span>
              </span>
              <DeskStatusTag status={r.status} />
            </button>
          ))}
        </>
      ) : null}
      {page.can.team ? (
        <section className="dsk-teamzone" aria-label="Office team">
          <p className="ofc-sec">
            Office team <span className="pb-tag is-accent">You: {page.positionNames[page.myPosition as Position] ?? "Member"}</span>
          </p>
          <p className="pb-quiet dsk-small">Only the team sees this part: members never see the inbox, notes, documents or team chat.</p>
          <TeamInbox officeKey={officeKey} onOpen={(id) => setView({ kind: "request", id })} />
          <div className="dsk-tiles">
            <button type="button" className="pb-card dsk-tile" onClick={() => setView({ kind: "docs" })}>
              <b>Documents</b>
              <small>The office&apos;s private folder</small>
            </button>
            <button type="button" className="pb-card dsk-tile" onClick={() => setView({ kind: "team-chat" })}>
              <b>Team chat</b>
              <small>Just the team</small>
            </button>
            <button type="button" className="pb-card dsk-tile" onClick={() => setView({ kind: "team" })}>
              <b>The team</b>
              <small>{page.can.manageTeam ? "Add people and positions" : "Who's on it"}</small>
            </button>
            {page.can.settings ? (
              <button type="button" className="pb-card dsk-tile" onClick={() => setView({ kind: "settings" })}>
                <b>Settings</b>
                <small>Actions, programme, position names</small>
              </button>
            ) : null}
          </div>
        </section>
      ) : page.isLead ? (
        <section className="dsk-teamzone">
          <p className="pb-quiet dsk-small">As a Lead admin you can set this office&apos;s team. Its requests, documents and team chat are only for the team.</p>
          <button type="button" className="pb-btn2" onClick={() => setView({ kind: "team" })}>
            Office team
          </button>
        </section>
      ) : null}
    </Shell>
  );
}

/** A member's form for one action. */
function ActionForm({ page, room, back, onSent }: { page: Page; room: string; back: ReactNode; onSent: (id: number) => void }) {
  const action = DESK_ACTIONS.find((a) => a.key === room);
  const [body, setBody] = useState("");
  const [subject, setSubject] = useState("");
  const [prefTime, setPrefTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useConversationOpen(true);
  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (room === "appoint" && !prefTime) return setError("Choose a preferred day and time.");
    setBusy(true);
    setError("");
    const result = await deskSend({ data: { key: page.office.key, room, body, subject, prefTime } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) return setError(result?.error ?? "That didn't send. Check the connection and try again.");
    onSent(result.id);
  }
  return (
    <Shell title={action?.name ?? "Message"} back={back}>
      <p className="dsk-desc">To {page.office.name}. Only the office&apos;s team reads it.</p>
      <form className="pb-card dsk-form" onSubmit={(event) => void send(event)}>
        {room === "appoint" ? (
          <>
            <TimePick value={prefTime} onChange={setPrefTime} dayLabel="Preferred day" timeLabel="Preferred time" />
            <label className="ofc-lbl">
              Reason
              <input className="ofc-input" required maxLength={120} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="What would you like to talk about?" />
            </label>
          </>
        ) : null}
        {room === "letter" ? (
          <label className="ofc-lbl">
            Which letter or document?
            <input className="ofc-input" required maxLength={120} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="For example: a membership letter" />
          </label>
        ) : null}
        <label className="ofc-lbl">
          {room === "thanks" ? "Your testimony" : room === "chat" ? "Your message" : "Anything else (optional)"}
          <textarea className="ofc-input dvo-area is-short" required={room === "chat" || room === "thanks"} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <Problem text={error} />
        <button type="submit" className="pb-btn" disabled={busy}>
          {busy ? "Sending…" : room === "appoint" ? "Ask for this time" : room === "letter" ? "Send the request" : "Send"}
        </button>
      </form>
    </Shell>
  );
}

function Messages({ messages, me }: { messages: { id: number; authorName: string; body: string; at: string; mine?: boolean; internal?: boolean }[]; me?: string }) {
  return (
    <div className="dsk-msgs">
      {messages.map((m) => (
        <div key={m.id} className={`dsk-msg${m.mine ? " is-mine" : ""}${m.internal ? " is-note" : ""}`}>
          <small>
            {m.internal ? "Internal note · " : ""}
            {m.mine ? me ?? "You" : m.authorName} · {when(m.at)}
          </small>
          <p>{m.body}</p>
        </div>
      ))}
    </div>
  );
}

/** A member's own request: their messages and the office's answers (never internal notes). */
function MyRequest({ officeKey, id, back, said }: { officeKey: string; id: number; back: ReactNode; said: string }) {
  const [data, setData] = useState<Extract<Awaited<ReturnType<typeof deskMine>>, { ok: true }> | null>(null);
  const [error, setError] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [counter, setCounter] = useState<null | { time: string; note: string }>(null);
  useConversationOpen(true);
  const load = useCallback(() => deskMine({ data: { key: officeKey, id } }).then((r) => (r.ok ? setData(r) : setError(r.error))).catch(() => setError("Couldn't open it.")), [officeKey, id]);
  useEffect(() => {
    void load();
  }, [load]);
  if (!data) return <Shell title="Your request" back={back}>{error ? <p className="text-danger">{error}</p> : <p className="pb-quiet">Opening…</p>}</Shell>;
  const r = data.request;
  async function more() {
    if (!body.trim()) return;
    setBusy(true);
    const result = await deskSend({ data: { key: officeKey, room: r.room, body } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) return setError(result?.error ?? "That didn't send.");
    setBody("");
    void load();
  }
  async function sendCounter() {
    if (!counter?.time) return setError("Choose a day and time.");
    setBusy(true);
    const result = await deskCounterTime({ data: { key: officeKey, id, time: counter.time, body: counter.note } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) return setError(result?.error ?? "That didn't send.");
    setCounter(null);
    setError("");
    void load();
  }
  const isAppt = r.room === "appoint";
  return (
    <Shell title={requestTitle(r.room)} back={back}>
      <p className="dsk-desc">
        {data.officeName}
        {r.subject ? ` · ${r.subject}` : ""}
      </p>
      <DeskSteps status={r.status} room={r.room} />
      {isAppt && r.status === "confirmed" ? (
        <p className="pb-card dsk-confirmed" role="status">
          Confirmed: <b>{apptTime(r.prefTime)}</b>
        </p>
      ) : null}
      {isAppt && r.status !== "confirmed" && !r.offerTime && r.prefTime ? <p className="pb-quiet dsk-small">You asked for {apptTime(r.prefTime)}. The office will confirm it or suggest another time.</p> : null}
      {said ? (
        <p className="dvo-note" role="status">
          {said}
        </p>
      ) : null}
      {isAppt && r.offerTime && r.status !== "confirmed" ? (
        <div className="pb-card dsk-offer">
          <p>
            The office suggests: <b>{apptTime(r.offerTime)}</b>
          </p>
          {counter ? (
            <>
              <TimePick value={counter.time} onChange={(time) => setCounter({ ...counter, time })} />
              <label className="ofc-lbl">
                Note (optional)
                <input className="ofc-input" maxLength={300} value={counter.note} onChange={(e) => setCounter({ ...counter, note: e.target.value })} />
              </label>
              <span className="dsk-keys">
                <button type="button" className="pb-btn" disabled={busy || !counter.time} onClick={() => void sendCounter()}>
                  Suggest this time
                </button>
                <button type="button" className="pb-btn2" onClick={() => setCounter(null)}>
                  Cancel
                </button>
              </span>
            </>
          ) : (
            <span className="dsk-keys">
              <button
                type="button"
                className="pb-btn"
                disabled={busy}
                onClick={() =>
                  void deskAcceptTime({ data: { key: officeKey, id } }).then((res) => {
                    if (res.ok) void load();
                    else setError(res.error);
                  })
                }
              >
                That time works
              </button>
              <button type="button" className="pb-btn2" onClick={() => setCounter({ time: "", note: "" })}>
                Suggest another
              </button>
            </span>
          )}
        </div>
      ) : null}
      <Messages messages={data.messages} />
      <div className="pb-card dsk-reply">
        <textarea className="ofc-input dvo-area is-short" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write more…" aria-label="Write more" />
        <Problem text={error} />
        <button type="button" className="pb-btn" disabled={busy || !body.trim()} onClick={() => void more()}>
          {busy ? "Sending…" : "Send"}
        </button>
      </div>
    </Shell>
  );
}

// ---- the office team -----------------------------------------------------------------------------------
const FILTERS: { key: InboxFilter; name: string }[] = [
  { key: "new", name: "New" },
  { key: "mine", name: "Assigned to me" },
  { key: "open", name: "All open" },
  { key: "done", name: "Done" },
];

function TeamInbox({ officeKey, onOpen }: { officeKey: string; onOpen: (id: number) => void }) {
  const [filter, setFilter] = useState<InboxFilter>("new");
  const [data, setData] = useState<Extract<Awaited<ReturnType<typeof deskInbox>>, { ok: true }> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    deskInbox({ data: { key: officeKey, filter } })
      .then((r) => (r.ok ? setData(r) : setError(r.error)))
      .catch(() => setError("Couldn't open the requests."));
  }, [officeKey, filter]);
  return (
    <div className="pb-card dsk-inbox">
      <div className="dsk-inbox-top">
        <b>Requests</b>
        <span className="dsk-filters" role="tablist" aria-label="Requests">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" role="tab" aria-selected={filter === f.key} className={`dsk-filter${filter === f.key ? " is-on" : ""}`} onClick={() => setFilter(f.key)}>
              {f.name}
              {data ? ` ${data.counts[f.key]}` : ""}
            </button>
          ))}
        </span>
      </div>
      {error ? <p className="text-danger">{error}</p> : null}
      {data && !data.requests.length ? <p className="pb-quiet dsk-small">Nothing here.</p> : null}
      {data?.requests.map((r) => (
        <button key={r.id} type="button" className="dsk-req" onClick={() => onOpen(r.id)}>
          <span className="dsk-req-top">
            <b>{r.memberName}</b>
            <small>{when(r.lastAt)}</small>
          </span>
          <span className="dsk-req-mid">
            {r.roomName}
            {r.subject ? ` · ${r.subject}` : ""}
            {r.prefTime ? ` · ${apptTime(r.prefTime)}` : ""}
          </span>
          <span className="dsk-req-low">
            <span className="dsk-req-last">{r.lastBody}</span>
            {r.assignedName ? <span className="pb-tag is-quiet">{r.assignedName} is handling this</span> : null}
            <DeskStatusTag status={r.status} />
          </span>
        </button>
      ))}
    </div>
  );
}

function TeamRequest({ officeKey, id, back }: { officeKey: string; id: number; back: ReactNode }) {
  const [data, setData] = useState<Extract<Awaited<ReturnType<typeof deskRequest>>, { ok: true }> | null>(null);
  const [error, setError] = useState("");
  const [body, setBody] = useState("");
  const [time, setTime] = useState("");
  const [suggesting, setSuggesting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  useConversationOpen(true);
  const load = useCallback(() => deskRequest({ data: { key: officeKey, id } }).then((r) => (r.ok ? setData(r) : setError(r.error))).catch(() => setError("Couldn't open it.")), [officeKey, id]);
  useEffect(() => {
    void load();
  }, [load]);
  if (!data) return <Shell title="Request" back={back}>{error ? <p className="text-danger">{error}</p> : <p className="pb-quiet">Opening…</p>}</Shell>;
  const r = data.request;
  async function answer(how: "reply" | "note" | "confirm" | "suggest") {
    setBusy(true);
    setError("");
    const result = await deskAnswer({ data: { key: officeKey, id, body, how, time } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) return setError(result?.error ?? "That didn't go through.");
    setBody("");
    setTime("");
    setSuggesting(false);
    setNote(how === "note" ? "Note added: only the team sees it." : how === "confirm" ? "Confirmed. The member is told." : how === "suggest" ? "Suggested. The member can accept it." : "Sent to the member.");
    void load();
  }
  const assigned = data.team.find((t) => t.userId === r.assignedTo);
  return (
    <Shell title={r.memberName} back={back}>
      <p className="dsk-desc">
        {requestTitle(r.room)}
        {r.subject ? ` · ${r.subject}` : ""}
      </p>
      <DeskSteps status={r.status} room={r.room} />
      {r.room === "appoint" ? (
        r.status === "confirmed" ? (
          <p className="pb-card dsk-confirmed" role="status">
            Confirmed: <b>{apptTime(r.prefTime)}</b>
          </p>
        ) : r.offerTime ? (
          <p className="pb-card dsk-confirmed" role="status">
            <span>
              You suggested <b>{apptTime(r.offerTime)}</b>. Waiting for {r.memberName.split(" ")[0]} to answer.
            </span>
          </p>
        ) : (
          <p className="pb-card dsk-confirmed" role="status">
            <span>
              {r.memberName.split(" ")[0]} asks for <b>{apptTime(r.prefTime)}</b>.
            </span>
          </p>
        )
      ) : null}
      <div className="pb-card dsk-assign">
        {data.can.assign ? (
          <label className="ofc-lbl">
            Who&apos;s handling it
            <select
              className="ofc-input"
              value={r.assignedTo ?? ""}
              onChange={(e) =>
                void deskAssign({ data: { key: officeKey, id, to: e.target.value } }).then((res) => {
                  if (res.ok) void load();
                  else setError(res.error);
                })
              }
            >
              <option value="">Nobody yet</option>
              {data.team.map((t) => (
                <option key={t.userId} value={t.userId}>
                  {t.name} ({t.positionName})
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p style={{ margin: 0 }}>{assigned ? `${assigned.name} is handling this.` : "Not assigned yet."}</p>
        )}
      </div>
      {note ? (
        <p className="dvo-note" role="status">
          {note}
        </p>
      ) : null}
      <Messages messages={data.messages.map((m) => ({ ...m, mine: false }))} />
      {data.can.answer ? (
        <div className="pb-card dsk-reply">
          <textarea className="ofc-input dvo-area is-short" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={suggesting ? "Note for the member (optional)…" : "Write a reply, or a note for the team…"} aria-label="Your answer" />
          {suggesting ? <TimePick value={time} onChange={setTime} dayLabel="Suggested day" timeLabel="Suggested time" /> : null}
          <Problem text={error} />
          <span className="dsk-keys">
            <button type="button" className="pb-btn" disabled={busy || !body.trim()} onClick={() => void answer("reply")}>
              Reply to {r.memberName.split(" ")[0]}
            </button>
            {r.status !== "confirmed" && !suggesting && (r.room === "letter" || (r.room === "appoint" && !r.offerTime)) ? (
              <button type="button" className="pb-btn" disabled={busy} onClick={() => void answer("confirm")}>
                {r.room === "appoint" ? `Confirm ${apptTime(r.prefTime)}` : "Confirm"}
              </button>
            ) : null}
            {r.room === "appoint" && r.status !== "confirmed" && !r.offerTime ? (
              suggesting ? (
                <>
                  <button type="button" className="pb-btn" disabled={busy || !time} onClick={() => void answer("suggest")}>
                    Suggest this time
                  </button>
                  <button type="button" className="pb-btn2" onClick={() => (setSuggesting(false), setTime(""))}>
                    Cancel
                  </button>
                </>
              ) : (
                <button type="button" className="pb-btn2" disabled={busy} onClick={() => setSuggesting(true)}>
                  Suggest another time
                </button>
              )
            ) : null}
            <button type="button" className="pb-btn2" disabled={busy || !body.trim()} onClick={() => void answer("note")}>
              Add internal note
            </button>
          </span>
          <p className="pb-quiet dsk-small">Internal notes are only for the team; the member never sees them.</p>
        </div>
      ) : (
        <p className="pb-quiet dsk-small">You can read this request. Answering is for the head, deputy and secretary, or whoever it&apos;s assigned to.</p>
      )}
    </Shell>
  );
}

function TeamChat({ officeKey, name, back }: { officeKey: string; name: string; back: ReactNode }) {
  const [data, setData] = useState<Extract<Awaited<ReturnType<typeof deskTeamChat>>, { ok: true }> | null>(null);
  const [error, setError] = useState("");
  const [body, setBody] = useState("");
  const end = useRef<HTMLDivElement | null>(null);
  useConversationOpen(true);
  const load = useCallback(
    (say = "") =>
      deskTeamChat({ data: { key: officeKey, body: say } })
        .then((r) => (r.ok ? setData(r) : setError(r.error)))
        .catch(() => setError("Couldn't open the team chat.")),
    [officeKey],
  );
  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(t);
  }, [load]);
  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [data?.messages.length]);
  return (
    <Shell title={`${name} · Team`} back={back}>
      <p className="pb-quiet dsk-small">A private chat for the office team only.</p>
      {error ? <p className="text-danger">{error}</p> : null}
      <div className="dsk-msgs">
        {data?.messages.map((m) => (
          <div key={m.id} className={`dsk-msg${m.mine ? " is-mine" : ""}`}>
            <small>
              {m.mine ? "You" : m.name} · {when(m.at)}
            </small>
            <p>{m.body}</p>
          </div>
        ))}
        {data && !data.messages.length ? <p className="pb-quiet dsk-small">No messages yet. Say hello to the team.</p> : null}
        <div ref={end} />
      </div>
      <form
        className="pb-card dsk-reply"
        onSubmit={(event) => {
          event.preventDefault();
          if (!body.trim()) return;
          const say = body;
          setBody("");
          void load(say);
        }}
      >
        <textarea className="ofc-input dvo-area is-short" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message the team…" aria-label="Message the team" />
        <button type="submit" className="pb-btn" disabled={!body.trim()}>
          Send
        </button>
      </form>
    </Shell>
  );
}

function Documents({ officeKey, name, back }: { officeKey: string; name: string; back: ReactNode }) {
  const [data, setData] = useState<Extract<Awaited<ReturnType<typeof deskDocs>>, { ok: true }> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [asking, setAsking] = useState("");
  const [open, setOpen] = useState<OfficeDoc | null>(null);
  const picker = useRef<HTMLInputElement | null>(null);
  const load = useCallback(() => deskDocs({ data: { key: officeKey } }).then((r) => (r.ok ? setData(r) : setError(r.error))).catch(() => setError("Couldn't open the documents.")), [officeKey]);
  useEffect(() => {
    void load();
  }, [load]);
  async function upload(file: File) {
    setError("");
    setBusy(`Uploading ${file.name}… 0%`);
    const result = await uploadDirect("/api/office-doc", file, { key: officeKey }, (percent) => setBusy(`Uploading ${file.name}… ${percent}%`));
    setBusy("");
    if (!result.ok) return setError(result.error ?? "That didn't upload.");
    void load();
  }
  if (open) return <DocComments officeKey={officeKey} doc={open} back={<BackButton onClick={() => { setOpen(null); void load(); }} label="Back to the documents" />} />;
  return (
    <Shell title={`${name} · Documents`} back={back}>
      <p className="pb-quiet dsk-small">The office&apos;s private folder: only the team can see, open and comment. Files count towards your church&apos;s storage.</p>
      {data?.canUpload ? (
        <>
          <input
            ref={picker}
            type="file"
            hidden
            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void upload(file);
            }}
          />
          <button type="button" className="pb-btn" style={{ alignSelf: "flex-start" }} disabled={Boolean(busy)} onClick={() => picker.current?.click()}>
            + Upload a document
          </button>
          <small className="pb-quiet">PDF, Word or a picture, 25 MB at most.</small>
        </>
      ) : null}
      {busy ? <p role="status">{busy}</p> : null}
      <Problem text={error} />
      <div className="pb-card dsk-docs">
        {data?.docs.map((doc) => (
          <div key={doc.part} className="st-file">
            <span>
              <a className="dsk-doc-name" href={`/api/office-doc?key=${encodeURIComponent(officeKey)}&part=${encodeURIComponent(doc.part)}`} target="_blank" rel="noreferrer">
                {doc.name}
              </a>
              <small className="pb-quiet" style={{ display: "block" }}>
                {[doc.size ? sizeOf(doc.size) : "", doc.by, when(doc.at)].filter(Boolean).join(" · ")}
              </small>
              {asking === doc.part ? (
                <span role="alert" style={{ display: "block", marginTop: 4 }}>
                  Delete this document? This can&apos;t be undone.{" "}
                  <button
                    type="button"
                    className="pb-btn mbk-key is-danger-fill"
                    onClick={() =>
                      void deskDocDelete({ data: { key: officeKey, part: doc.part } }).then((r) => {
                        setAsking("");
                        if (!r.ok) setError(r.error);
                        void load();
                      })
                    }
                  >
                    Yes, delete
                  </button>{" "}
                  <button type="button" className="pb-btn2 mbk-key" onClick={() => setAsking("")}>
                    Keep it
                  </button>
                </span>
              ) : null}
            </span>
            {asking === doc.part ? null : (
              <span className="dvo-row-keys">
                <button type="button" className="pb-btn2 mbk-key" onClick={() => setOpen(doc)}>
                  Comments{doc.comments ? ` (${doc.comments})` : ""}
                </button>
                {data.canDeleteAll || (data.canUpload && doc.mine) ? (
                  <button type="button" className="pb-btn2 mbk-key is-danger" aria-label={`Delete ${doc.name}`} onClick={() => setAsking(doc.part)}>
                    Delete
                  </button>
                ) : null}
              </span>
            )}
          </div>
        ))}
        {data && !data.docs.length ? <p className="pb-quiet dsk-small">No documents yet.</p> : null}
      </div>
    </Shell>
  );
}

function DocComments({ officeKey, doc, back }: { officeKey: string; doc: OfficeDoc; back: ReactNode }) {
  const [list, setList] = useState<{ id: number; name: string; body: string; at: string }[] | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(
    (say = "") =>
      deskComments({ data: { key: officeKey, part: doc.part, body: say } })
        .then((r) => (r.ok ? setList(r.comments) : setError(r.error)))
        .catch(() => setError(loadProblem("the comments"))),
    [officeKey, doc.part],
  );
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <Shell title={doc.name} back={back}>
      <a className="pb-btn2" style={{ alignSelf: "flex-start", textDecoration: "none" }} href={`/api/office-doc?key=${encodeURIComponent(officeKey)}&part=${encodeURIComponent(doc.part)}`} target="_blank" rel="noreferrer">
        Open the document
      </a>
      <Problem text={error} />
      <div className="dsk-msgs">
        {list?.map((c) => (
          <div key={c.id} className="dsk-msg">
            <small>
              {c.name} · {when(c.at)}
            </small>
            <p>{c.body}</p>
          </div>
        ))}
        {list && !list.length ? <p className="pb-quiet dsk-small">No comments yet.</p> : null}
      </div>
      <form
        className="pb-card dsk-reply"
        onSubmit={(e) => {
          e.preventDefault();
          if (!body.trim()) return;
          const say = body;
          setBody("");
          void load(say);
        }}
      >
        <textarea className="ofc-input dvo-area is-short" maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Comment for the team…" aria-label="Comment" />
        <button type="submit" className="pb-btn" disabled={!body.trim()}>
          Comment
        </button>
      </form>
    </Shell>
  );
}

/** The team: names and positions; the head (or a Lead admin) adds people and changes positions. */
function TeamPeople({ page, back, onChanged }: { page: Page; back: ReactNode; onChanged: () => Promise<unknown> | void }) {
  const [people, setPeople] = useState<{ userId: string; name: string }[]>([]);
  const [pick, setPick] = useState("");
  const [position, setPosition] = useState<Position>("member");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const can = page.can.manageTeam;
  useEffect(() => {
    if (can) void deskPeople({ data: { key: page.office.key } }).then((r) => r.ok && setPeople(r.people));
  }, [can, page.office.key]);
  async function set(userId: string, next: Position | "remove") {
    setBusy(true);
    setError("");
    const result = await deskSetTeam({ data: next === "remove" ? { key: page.office.key, userId, remove: true } : { key: page.office.key, userId, position: next } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) return setError(result?.error ?? "That didn't go through.");
    setPick("");
    await onChanged();
  }
  const onTeam = new Set(page.team.map((t) => t.userId));
  return (
    <Shell title={`${page.office.name} · Team`} back={back}>
      <div className="pb-card dsk-docs">
        {page.team.map((t) => (
          <div key={t.userId} className="st-file">
            <span className="dsk-person">
              <PbAvatar name={t.name} imageUrl={t.image} id={t.userId} size={36} />
              <span>
                <b>{t.name}</b>
                <small>{t.positionName}</small>
              </span>
            </span>
            {can ? (
              <span className="dvo-row-keys">
                <select className="ofc-input dsk-select" aria-label={`${t.name}'s position`} value={t.position} disabled={busy} onChange={(e) => void set(t.userId, e.target.value as Position)}>
                  {POSITIONS.map((p) => (
                    <option key={p} value={p}>
                      {page.positionNames[p]}
                    </option>
                  ))}
                </select>
                <button type="button" className="pb-btn2 mbk-key is-danger" disabled={busy} onClick={() => void set(t.userId, "remove")}>
                  Remove
                </button>
              </span>
            ) : null}
          </div>
        ))}
        {!page.team.length ? <p className="pb-quiet dsk-small">No one yet.</p> : null}
      </div>
      {can ? (
        <div className="pb-card dsk-form">
          <b>Add someone</b>
          <label className="ofc-lbl">
            Church member
            <select className="ofc-input" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Choose a person…</option>
              {people
                .filter((p) => !onTeam.has(p.userId))
                .map((p) => (
                  <option key={p.userId} value={p.userId}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="ofc-lbl">
            Position
            <select className="ofc-input" value={position} onChange={(e) => setPosition(e.target.value as Position)}>
              {POSITIONS.map((p) => (
                <option key={p} value={p}>
                  {page.positionNames[p]}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="pb-btn" disabled={!pick || busy} onClick={() => void set(pick, position)}>
            Add to the team
          </button>
        </div>
      ) : null}
      <Problem text={error} />
      <div className="pb-card dsk-docs">
        {POSITIONS.map((p) => (
          <p key={p} className="dsk-small" style={{ margin: "4px 0" }}>
            <b>{page.positionNames[p]}</b>: {POSITION_DOES[p]}
          </p>
        ))}
      </div>
    </Shell>
  );
}

function Settings({ page, back, onSaved }: { page: Page; back: ReactNode; onSaved: () => void }) {
  const [names, setNames] = useState<Record<Position, string>>({ ...page.positionNames });
  const [programme, setProgramme] = useState(page.programme);
  const [actions, setActions] = useState<string[]>(page.office.actions);
  const [description, setDescription] = useState(page.office.description);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    setError("");
    const positionNames = Object.fromEntries(POSITIONS.map((p) => [p, names[p] === POSITION_NAMES[p] ? "" : names[p]]));
    const result = await deskSettings({ data: { key: page.office.key, positionNames, programme, actions, description } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) return setError(result?.error ?? "That didn't save.");
    onSaved();
  }
  return (
    <Shell title={`${page.office.name} · Settings`} back={back}>
      <div className="pb-card dsk-form">
        <label className="ofc-lbl">
          One-line description
          <input className="ofc-input" maxLength={120} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <fieldset className="dsk-fieldset">
          <legend>What members can do</legend>
          {DESK_ACTIONS.map((a) => (
            <label key={a.key} className="dsk-check">
              <input type="checkbox" checked={actions.includes(a.key)} onChange={(e) => setActions((list) => (e.target.checked ? [...list, a.key] : list.filter((x) => x !== a.key)))} />
              {a.name}
            </label>
          ))}
        </fieldset>
        {actions.includes("calendar") ? (
          <label className="ofc-lbl">
            Weekly programme (members read it)
            <textarea className="ofc-input dvo-area" maxLength={3000} value={programme} onChange={(e) => setProgramme(e.target.value)} placeholder={"Monday: closed\nTuesday: 12 pm onwards\nSunday: after the service"} />
          </label>
        ) : null}
        <fieldset className="dsk-fieldset">
          <legend>Position names in this office</legend>
          {POSITIONS.map((p) => (
            <label key={p} className="ofc-lbl">
              {POSITION_NAMES[p]}
              <input className="ofc-input" maxLength={30} value={names[p]} onChange={(e) => setNames((n) => ({ ...n, [p]: e.target.value }))} />
            </label>
          ))}
        </fieldset>
        <Problem text={error} />
        <button type="button" className="pb-btn" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save settings"}
        </button>
      </div>
    </Shell>
  );
}

// ---- Manage → Offices (admins) ---------------------------------------------------------------------------
export function ManageOffices() {
  const [data, setData] = useState<Extract<Awaited<ReturnType<typeof deskAdmin>>, { ok: true }> | null>(null);
  const [error, setError] = useState("");
  const [making, setMaking] = useState(false);
  const [editing, setEditing] = useState("");
  const [asking, setAsking] = useState("");
  const [note, setNote] = useState("");
  const load = useCallback(() => deskAdmin().then((r) => (r.ok ? setData(r) : setError(r.error))).catch(() => setError("Couldn't load the offices.")), []);
  useEffect(() => {
    void load();
  }, [load]);
  if (error) return <p className="text-danger">{error}</p>;
  if (!data) return <p className="pb-quiet">Loading…</p>;
  return (
    <div className="pb ofc dsk">
      <p className="pb-quiet" style={{ margin: 0, fontSize: 15 }}>
        Each office has a team and offers members a few plain actions. Requests, documents and team chat are only for each office&apos;s team.
      </p>
      {note ? (
        <p className="dvo-note" role="status">
          {note}
        </p>
      ) : null}
      {making ? (
        <NewOffice
          onDone={(name) => {
            setMaking(false);
            if (name) setNote(`${name} created.`);
            void load();
          }}
        />
      ) : (
        <button type="button" className="pb-btn" style={{ alignSelf: "flex-start" }} onClick={() => setMaking(true)}>
          + New office
        </button>
      )}
      {data.offices.map((office, index) =>
        editing === office.key ? (
          <EditOffice
            key={office.key}
            office={office}
            onDone={() => {
              setEditing("");
              void load();
            }}
          />
        ) : (
          <div key={office.key} className="pb-card dsk-admin-row">
            <div className="dsk-admin-top">
              <a href={`/offices/${office.key}`} className="ofc-name">
                {office.name}
              </a>
              <span className={`pb-tag ${office.open ? "is-green" : "is-quiet"}`}>{office.open} open</span>
            </div>
            {office.description ? <p className="pb-quiet dsk-small">{office.description}</p> : null}
            <p className="dsk-small">
              <b>Team:</b> {office.team.length ? office.team.map((t) => `${t.name} (${t.positionName})`).join(", ") : "nobody yet"}
            </p>
            <p className="dsk-small pb-quiet">Offers: {DESK_ACTIONS.filter((a) => office.actions.includes(a.key)).map((a) => a.name).join(" · ") || "nothing yet"}</p>
            {asking === office.key ? (
              <p role="alert" className="dsk-small">
                Remove {office.name}? Members stop seeing it; its conversations and documents stay saved.{" "}
                <button
                  type="button"
                  className="pb-btn mbk-key is-danger-fill"
                  onClick={() =>
                    void removeOffice({ data: { key: office.key } }).then((r) => {
                      setAsking("");
                      setNote(r.ok ? `${office.name} removed.` : r.error);
                      void load();
                    })
                  }
                >
                  Yes, remove
                </button>{" "}
                <button type="button" className="pb-btn2 mbk-key" onClick={() => setAsking("")}>
                  Keep it
                </button>
              </p>
            ) : (
              <span className="dsk-keys">
                <a href={`/offices/${office.key}`} className="pb-btn2 mbk-key" style={{ textDecoration: "none" }}>
                  {data.isLead ? "Open (team)" : "Open"}
                </a>
                <button type="button" className="pb-btn2 mbk-key" onClick={() => setEditing(office.key)}>
                  Edit
                </button>
                <button type="button" className="pb-btn2 mbk-key" aria-label={`Move ${office.name} up`} disabled={index === 0} onClick={() => void deskMove({ data: { key: office.key, up: true } }).then(() => load())}>
                  ↑
                </button>
                <button type="button" className="pb-btn2 mbk-key" aria-label={`Move ${office.name} down`} disabled={index === data.offices.length - 1} onClick={() => void deskMove({ data: { key: office.key, up: false } }).then(() => load())}>
                  ↓
                </button>
                <button type="button" className="pb-btn2 mbk-key is-danger" onClick={() => setAsking(office.key)}>
                  Remove
                </button>
              </span>
            )}
          </div>
        ),
      )}
      {!data.offices.length && !making ? <p className="pb-quiet">No offices yet. Create your church&apos;s first office.</p> : null}
    </div>
  );
}

function ActionsPicker({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  return (
    <fieldset className="dsk-fieldset">
      <legend>What members can do</legend>
      {DESK_ACTIONS.map((a) => (
        <label key={a.key} className="dsk-check">
          <input type="checkbox" checked={value.includes(a.key)} onChange={(e) => onChange(e.target.checked ? [...value, a.key] : value.filter((x) => x !== a.key))} />
          {a.name}
        </label>
      ))}
    </fieldset>
  );
}

function NewOffice({ onDone }: { onDone: (name: string) => void }) {
  const [template, setTemplate] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [actions, setActions] = useState<string[]>([]);
  const [head, setHead] = useState("");
  const [people, setPeople] = useState<{ userId: string; name: string }[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void deskPeople({ data: { key: "" } }).then((r) => r.ok && setPeople(r.people));
  }, []);
  const choose = (key: string) => {
    const t = TEMPLATES.find((x) => x.key === key);
    setTemplate(key);
    setName(t?.name ?? "");
    setDescription(t?.description ?? "");
    setActions([...(t?.actions ?? ["chat"])]);
  };
  async function create() {
    setBusy(true);
    setError("");
    const result = await deskCreate({ data: { template, name, description, actions, head } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) return setError(result?.error ?? "That didn't save.");
    onDone(name);
  }
  return (
    <div className="pb-card dsk-form">
      <b>New office</b>
      <div className="dsk-templates" role="radiogroup" aria-label="Start from">
        {TEMPLATES.map((t) => (
          <button key={t.key} type="button" role="radio" aria-checked={template === t.key} className={`dsk-template${template === t.key ? " is-on" : ""}`} onClick={() => choose(t.key)}>
            {t.key === "custom" ? "Custom" : t.name}
          </button>
        ))}
      </div>
      {template ? (
        <>
          <label className="ofc-lbl">
            Name
            <input className="ofc-input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: Youth office" />
          </label>
          <label className="ofc-lbl">
            One-line description
            <input className="ofc-input" maxLength={120} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <ActionsPicker value={actions} onChange={setActions} />
          <label className="ofc-lbl">
            Head of the office
            <select className="ofc-input" value={head} onChange={(e) => setHead(e.target.value)}>
              <option value="">Choose later</option>
              {people.map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <p className="pb-quiet dsk-small">Start from a template; you can change everything.</p>
      )}
      <Problem text={error} />
      <span className="dsk-keys">
        <button type="button" className="pb-btn" disabled={busy || !template} onClick={() => void create()}>
          {busy ? "Creating…" : "Create office"}
        </button>
        <button type="button" className="pb-btn2" onClick={() => onDone("")}>
          Cancel
        </button>
      </span>
    </div>
  );
}

function EditOffice({ office, onDone }: { office: { key: string; name: string; description: string; actions: string[] }; onDone: () => void }) {
  const [name, setName] = useState(office.name);
  const [description, setDescription] = useState(office.description);
  const [actions, setActions] = useState<string[]>(office.actions);
  const [error, setError] = useState("");
  async function save() {
    const result = await updateOffice({ data: { key: office.key, name, description, actions } }).catch(() => null);
    if (!result?.ok) return setError(result?.error ?? "That didn't save.");
    onDone();
  }
  return (
    <div className="pb-card dsk-form">
      <label className="ofc-lbl">
        Name
        <input className="ofc-input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="ofc-lbl">
        One-line description
        <input className="ofc-input" maxLength={120} value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <ActionsPicker value={actions} onChange={setActions} />
      <p className="pb-quiet dsk-small">The team (head, deputy, secretary, members) is set on the office&apos;s own page.</p>
      <Problem text={error} />
      <span className="dsk-keys">
        <button type="button" className="pb-btn" onClick={() => void save()}>
          Save
        </button>
        <button type="button" className="pb-btn2" onClick={onDone}>
          Cancel
        </button>
      </span>
    </div>
  );
}

/** 13 Dec 2026: the Church leaders chat (/leaders): every office Head and the Lead admins, kept up to date by itself. */
export function LeadersChat() {
  const [data, setData] = useState<Extract<Awaited<ReturnType<typeof leadersChat>>, { ok: true }> | null>(null);
  const [error, setError] = useState("");
  const [body, setBody] = useState("");
  const [showPeople, setShowPeople] = useState(false);
  const end = useRef<HTMLDivElement | null>(null);
  useConversationOpen(true);
  const load = useCallback(
    (say = "") =>
      leadersChat({ data: { body: say } })
        .then((r) => (r.ok ? (setData(r), setError("")) : setError(r.error)))
        .catch(() => setError("Couldn't open the Church leaders chat.")),
    [],
  );
  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(t);
  }, [load]);
  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [data?.messages.length]);
  return (
    <Shell title="Church leaders" back={<BackLink to="/messages" label="Back to Chat" />}>
      <p className="pb-quiet dsk-small">
        A private chat for the heads of every office and the Lead admins. People join when they become a head and leave when they stop, by themselves.{" "}
        {data ? (
          <button type="button" className="pb-link" onClick={() => setShowPeople(!showPeople)}>
            {showPeople ? "Hide who's here" : `Who's here (${data.leaders.length})`}
          </button>
        ) : null}
      </p>
      {showPeople && data ? (
        <div className="pb-card dsk-team-names" style={{ marginBottom: 12 }}>
          {data.leaders.map((l) => (
            <div key={l.userId} className="dsk-person">
              <PbAvatar name={l.name} id={l.userId} imageUrl={l.image} size={36} />
              <span>
                <b>{l.name}</b>
                <small>{l.roles.join(" · ")}</small>
              </span>
            </div>
          ))}
        </div>
      ) : null}
      {error ? <p className="text-danger">{error}</p> : null}
      {data ? (
        <>
          <div className="dsk-msgs">
            {data.messages.map((m) => (
              <div key={m.id} className={`dsk-msg${m.mine ? " is-mine" : ""}`}>
                <small>
                  {m.mine ? "You" : m.name} · {when(m.at)}
                </small>
                <p>{m.body}</p>
              </div>
            ))}
            {!data.messages.length ? <p className="pb-quiet dsk-small">No messages yet. Say hello to the other leaders.</p> : null}
            <div ref={end} />
          </div>
          <form
            className="pb-card dsk-reply"
            onSubmit={(event) => {
              event.preventDefault();
              if (!body.trim()) return;
              const say = body;
              setBody("");
              void load(say);
            }}
          >
            <textarea className="ofc-input dvo-area is-short" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message the leaders…" aria-label="Message the leaders" />
            <button type="submit" className="pb-btn" disabled={!body.trim()}>
              Send
            </button>
          </form>
        </>
      ) : null}
    </Shell>
  );
}
