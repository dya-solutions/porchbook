// R6 (18 Dec 2026): Offices, written fresh on the shared data layer (office-desk.ts, OFFICES.md).
//   OfficesHome (/offices): each office with its one line, its head's name and photo.
//   OfficePage (/offices/<key>): the team's names, what the office offers, my own requests with their
//     one status. The office's team also gets its private part (office-team.tsx). Every view has its own
//     address (?room=, ?mine=, ?request=, ?team=1, ?v=docs|people|settings, ?doc=), so the phone's Back
//     goes back one step.

import { useState, type FormEvent } from "react";
import { Link, useNavigate, Navigate } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { refreshData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { DESK_ACTIONS, apptTime, deskAcceptTime, deskCounterTime, deskHome, deskMine, deskOffice, deskSend, requestTitle, type Position } from "@/lib/porch/office-desk";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Face, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { OfficeHead, StatusTag, Steps, Thread, TimePick, WriteBox, nothingSaid, useWritingPage } from "./office-parts";
import { DocComments, Documents, OfficeSettings, TeamChat, TeamInbox, TeamPeople, TeamRequest } from "./office-team";

export type OfficeSearch = { member: string; room: string; request?: number; mine?: number; team?: boolean; v?: "docs" | "people" | "settings"; doc?: string };
export type OfficeData = Extract<Awaited<ReturnType<typeof deskOffice>>, { ok: true }>;
export type OfficeHome = { to: string; params: Record<string, string>; search: Record<string, unknown> };

// ---- the Offices tab ---------------------------------------------------------------------------------
export function OfficesHome() {
  const me = useMe();
  const home = useData(me.id ? `offices:home:${me.id}` : null, () => deskHome(), { phone: true, what: "the offices" });
  return (
    <div className="pp-column of-home">
      <h1 className="pp-h1">Offices</h1>
      <p className="pp-lead">Reach the right people in your church.</p>
      <Loaded state={home} shapes={<CardShapes count={4} label="Opening the offices" />}>
        {(data) => (
          <>
            {data.offices.length ? (
              <div className="of-cards">
                {data.offices.map((office) => (
                  <Link key={office.key} to="/offices/$officeKey" params={{ officeKey: office.key }} search={{ member: "", room: "" } as never} className="ui-card of-card">
                    <Face name={office.headName ?? office.name} imageUrl={office.headImage} id={office.headId ?? office.key} size={48} />
                    <span className="pp-row-words">
                      <span className="pp-row-name">{office.name}</span>
                      {office.description ? <span className="pp-row-sub">{office.description}</span> : null}
                      <span className="of-card-head">{office.headName ? `Head: ${office.headName}` : "No head yet"}</span>
                      {office.myPosition ? (
                        <span className="of-tags">
                          <span className="of-tag is-accent">Your team · {office.myPosition}</span>
                          {office.openCount ? <span className="of-tag is-done">{office.openCount} new</span> : null}
                        </span>
                      ) : null}
                    </span>
                    <ChevronRight size={18} className="pp-menu-go" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyNote title="No offices yet">{data.isAdmin ? "Create your church's offices in Manage → Offices." : "Your church hasn't set up its offices yet."}</EmptyNote>
            )}
            {data.isAdmin ? (
              <Link to="/manage" search={{ s: "offices" } as never} className="ui-btn is-quiet of-start">
                Manage offices
              </Link>
            ) : null}
          </>
        )}
      </Loaded>
    </div>
  );
}

// ---- an office page ---------------------------------------------------------------------------------
export function OfficePage({ officeKey, search }: { officeKey: string; search: OfficeSearch }) {
  const me = useMe();
  const page = useData(me.id ? `offices:page:${me.id}:${officeKey}` : null, () => deskOffice({ data: { key: officeKey } }), { what: "the office" });
  return (
    <div className="pp-column of-page">
      <Loaded state={page} shapes={<CardShapes count={3} label="Opening the office" />}>
        {(result) =>
          // Old Phaneroo links to /offices/prayer: that office became the pastor's office (8 Dec 2026). A
          // church's own "Prayer" office (from the template) still opens at its own address.
          !result.ok && officeKey === "prayer" ? (
            <Navigate to="/offices/$officeKey" params={{ officeKey: "pastor" }} search={search as never} replace />
          ) : result.ok ? (
            <OfficeView page={result} search={search} />
          ) : (
            <>
              <OfficeHead title="Office" back={{ to: "/offices" }} />
              <EmptyNote title="This office can't open" action={<Link to="/offices" className="ui-btn is-quiet">Back to Offices</Link>}>
                {result.error}
              </EmptyNote>
            </>
          )
        }
      </Loaded>
    </div>
  );
}

function OfficeView({ page, search }: { page: OfficeData; search: OfficeSearch }) {
  const key = page.office.key;
  const home = { to: "/offices/$officeKey", params: { officeKey: key }, search: { member: "", room: "" } };
  const team = page.can.team;
  if (search.room) return <ActionForm page={page} room={search.room} home={home} />;
  if (search.mine) return <MyRequest page={page} id={search.mine} home={home} />;
  if (search.request && team) return <TeamRequest officeKey={key} id={search.request} home={home} />;
  if (search.team && team) return <TeamChat officeKey={key} name={page.office.name} home={home} />;
  if (search.v === "docs" && team) {
    return search.doc ? <DocComments officeKey={key} part={search.doc} back={{ ...home, search: { ...home.search, v: "docs" } }} /> : <Documents officeKey={key} name={page.office.name} home={home} />;
  }
  if (search.v === "people" && (team || page.can.manageTeam)) return <TeamPeople page={page} home={home} />;
  if (search.v === "settings" && page.can.settings) return <OfficeSettings page={page} home={home} />;

  const offers = page.office.actions.filter((a) => a !== "calendar");
  return (
    <>
      <OfficeHead title={page.office.name} back={{ to: "/offices" }}>
        {page.office.description ? <p className="pp-lead">{page.office.description}</p> : null}
      </OfficeHead>
      <section className="ui-card of-people" aria-label="The team">
        {page.team.length ? (
          page.team.map((person) => (
            <span key={person.userId} className="of-person">
              <Face name={person.name} imageUrl={person.image} id={person.userId} size={40} />
              <span className="pp-row-words">
                <span className="pp-row-name">{person.name}</span>
                <span className="pp-row-sub">{person.positionName}</span>
              </span>
            </span>
          ))
        ) : (
          <p className="pp-quiet">No team yet.</p>
        )}
      </section>
      {offers.length ? <p className="ui-label pp-group">How can we help?</p> : null}
      {offers.length ? (
        <div className="ui-card pp-menu">
          {offers.map((room) => {
            const action = DESK_ACTIONS.find((a) => a.key === room);
            if (!action) return null;
            return (
              <Link key={room} to="/offices/$officeKey" params={{ officeKey: page.office.key }} search={{ member: "", room } as never} className="pp-menu-row">
                <span className="pp-menu-words">
                  <span className="pp-menu-name">{action.name}</span>
                  <span className="pp-menu-hint">{action.hint}</span>
                </span>
                <ChevronRight size={18} className="pp-menu-go" aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      ) : null}
      {page.office.actions.includes("calendar") ? (
        <>
          <p className="ui-label pp-group">Weekly programme</p>
          <div className="ui-card pp-card of-programme">{page.programme ? page.programme : <span className="pp-quiet">The office hasn&apos;t added its weekly programme yet.</span>}</div>
        </>
      ) : null}
      {page.myRequests.length ? (
        <>
          <p className="ui-label pp-group">Your requests</p>
          <div className="ui-card pp-menu">
            {page.myRequests.map((r) => (
              <Link key={r.id} to="/offices/$officeKey" params={{ officeKey: page.office.key }} search={{ member: "", room: "", mine: r.id } as never} className="pp-menu-row">
                <span className="pp-menu-words">
                  <span className="pp-menu-name">{r.roomName}</span>
                  <span className="pp-menu-hint of-clip">{r.lastBody}</span>
                </span>
                <StatusTag status={r.status} />
              </Link>
            ))}
          </div>
        </>
      ) : null}
      {team ? (
        <section className="of-team" aria-label="Office team">
          <p className="ui-label pp-group">
            Office team <span className="of-tag is-accent">You: {page.positionNames[page.myPosition as Position] ?? "Member"}</span>
          </p>
          <p className="pp-hint">Only the team sees this part: members never see the requests inbox, notes, documents or team chat.</p>
          <TeamInbox officeKey={page.office.key} />
          <div className="of-tiles">
            <Tile to={{ ...home.search, v: "docs" }} officeKey={page.office.key} name="Documents" hint="The office's private folder" />
            <Tile to={{ ...home.search, team: 1 }} officeKey={page.office.key} name="Team chat" hint="Just the team" />
            <Tile to={{ ...home.search, v: "people" }} officeKey={page.office.key} name="The team" hint={page.can.manageTeam ? "Add people and positions" : "Who's on it"} />
            {page.can.settings ? <Tile to={{ ...home.search, v: "settings" }} officeKey={page.office.key} name="Settings" hint="What it offers, programme, position names" /> : null}
          </div>
        </section>
      ) : page.isLead ? (
        <section className="ui-card pp-card of-team">
          <p className="pp-hint">As a Lead admin you can set this office&apos;s team. Its requests, documents and team chat are only for the team.</p>
          <Link to="/offices/$officeKey" params={{ officeKey: page.office.key }} search={{ ...home.search, v: "people" } as never} className="ui-btn is-quiet">
            Office team
          </Link>
        </section>
      ) : null}
    </>
  );
}

function Tile({ officeKey, to, name, hint }: { officeKey: string; to: Record<string, unknown>; name: string; hint: string }) {
  return (
    <Link to="/offices/$officeKey" params={{ officeKey }} search={to as never} className="ui-card of-tile">
      <span className="pp-row-name">{name}</span>
      <span className="pp-row-sub">{hint}</span>
    </Link>
  );
}

type Home = OfficeHome;

/** A member's form for one of the office's actions. */
function ActionForm({ page, room, home }: { page: OfficeData; room: string; home: Home }) {
  useWritingPage();
  const navigate = useNavigate();
  const action = DESK_ACTIONS.find((a) => a.key === room);
  const [body, setBody] = useState("");
  const [subject, setSubject] = useState("");
  const [prefTime, setPrefTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState(nothingSaid);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (room === "appoint" && !prefTime) return setSaid({ text: "Choose a preferred day and time.", bad: true });
    setBusy(true);
    setSaid(nothingSaid);
    const result = await act("offices:send", () => deskSend({ data: { key: page.office.key, room, body, subject, prefTime } }), "That didn't send. Check the connection and try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    void refreshData("offices:");
    void navigate({ to: "/offices/$officeKey", params: { officeKey: page.office.key }, search: { member: "", room: "", mine: result.id } as never, replace: true });
  }
  if (!action) {
    return (
      <>
        <OfficeHead title={page.office.name} back={home} />
        <EmptyNote title="The office doesn't offer that">Go back and choose one of the things it offers.</EmptyNote>
      </>
    );
  }
  return (
    <>
      <OfficeHead title={action.name} back={home}>
        <p className="pp-lead">To {page.office.name}. Only the office&apos;s team reads it.</p>
      </OfficeHead>
      <form className="ui-card pp-card pp-form" onSubmit={(event) => void send(event)}>
        {room === "appoint" ? (
          <>
            <TimePick value={prefTime} onChange={setPrefTime} dayLabel="Preferred day" timeLabel="Preferred time" />
            <label className="pp-field">
              <span className="ui-label">Reason</span>
              <input className="ui-field" required maxLength={120} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="What would you like to talk about?" />
            </label>
          </>
        ) : null}
        {room === "letter" ? (
          <label className="pp-field">
            <span className="ui-label">Which letter or document?</span>
            <input className="ui-field" required maxLength={120} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="For example: a membership letter" />
          </label>
        ) : null}
        <label className="pp-field">
          <span className="ui-label">{room === "thanks" ? "Your testimony" : room === "chat" ? "Your message" : "Anything else (optional)"}</span>
          <textarea className="ui-field of-area" required={room === "chat" || room === "thanks"} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <Said text={said.text} bad={said.bad} />
        <span className="tr-actions">
          <button type="submit" className="ui-btn" disabled={busy}>
            {busy ? "Sending…" : room === "appoint" ? "Ask for this time" : room === "letter" ? "Send the request" : "Send"}
          </button>
          <Link to={home.to as never} params={home.params as never} search={home.search as never} className="ui-btn is-quiet">
            Cancel
          </Link>
        </span>
      </form>
    </>
  );
}

/** My own request: my messages and the office's answers (never the team's notes). */
function MyRequest({ page, id, home }: { page: OfficeData; id: number; home: Home }) {
  useWritingPage();
  const me = useMe();
  const key = page.office.key;
  const mine = useData(me.id ? `offices:mine:${me.id}:${key}:${id}` : null, () => deskMine({ data: { key, id } }), { live: 30_000, liveHidden: 0, what: "your request" });
  const [counter, setCounter] = useState<null | { time: string; note: string }>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState(nothingSaid);

  async function run(where: string, work: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(true);
    setSaid(nothingSaid);
    const result = await act(where, work as () => Promise<{ ok: true } | { ok: false; error: string }>, "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setCounter(null);
    setSaid({ text: done, bad: false });
    void refreshData("offices:");
  }

  return (
    <Loaded state={mine} shapes={<CardShapes count={2} label="Opening your request" />}>
      {(data) => {
        if (!data.ok) {
          return (
            <>
              <OfficeHead title="Your request" back={home} />
              <EmptyNote title="This request can't open">{data.error}</EmptyNote>
            </>
          );
        }
        const r = data.request;
        const isAppt = r.room === "appoint";
        return (
          <>
            <OfficeHead title={requestTitle(r.room)} back={home}>
              <p className="pp-lead">
                {data.officeName}
                {r.subject ? ` · ${r.subject}` : ""}
              </p>
            </OfficeHead>
            <Steps status={r.status} room={r.room} />
            {isAppt && r.status === "confirmed" ? (
              <p className="ui-card of-note is-done" role="status">
                Confirmed: <b>{apptTime(r.prefTime)}</b>
              </p>
            ) : null}
            {isAppt && r.status !== "confirmed" && !r.offerTime && r.prefTime ? <p className="pp-hint">You asked for {apptTime(r.prefTime)}. The office will confirm it or suggest another time.</p> : null}
            {isAppt && r.offerTime && r.status !== "confirmed" ? (
              <div className="ui-card pp-card">
                <p className="pp-words">
                  The office suggests: <b>{apptTime(r.offerTime)}</b>
                </p>
                {counter ? (
                  <>
                    <TimePick value={counter.time} onChange={(time) => setCounter({ ...counter, time })} />
                    <label className="pp-field">
                      <span className="ui-label">Note (optional)</span>
                      <input className="ui-field" maxLength={300} value={counter.note} onChange={(e) => setCounter({ ...counter, note: e.target.value })} />
                    </label>
                    <span className="tr-actions">
                      <button type="button" className="ui-btn" disabled={busy || !counter.time} onClick={() => void run("offices:counter", () => deskCounterTime({ data: { key, id, time: counter.time, body: counter.note } }), "Sent. The office will answer.")}>
                        Suggest this time
                      </button>
                      <button type="button" className="ui-btn is-quiet" onClick={() => setCounter(null)}>
                        Cancel
                      </button>
                    </span>
                  </>
                ) : (
                  <span className="tr-actions">
                    <button type="button" className="ui-btn" disabled={busy} onClick={() => void run("offices:accept", () => deskAcceptTime({ data: { key, id } }), "Confirmed. The office is told.")}>
                      That time works
                    </button>
                    <button type="button" className="ui-btn is-quiet" onClick={() => setCounter({ time: "", note: "" })}>
                      Suggest another
                    </button>
                  </span>
                )}
              </div>
            ) : null}
            <Said text={said.text} bad={said.bad} />
            <Thread messages={data.messages.map((m) => ({ id: m.id, name: m.authorName, body: m.body, at: m.at, mine: m.mine }))} empty="No messages yet." />
            <WriteBox
              label="Write more"
              placeholder="Write more…"
              send={async (body) => {
                const result = await act("offices:more", () => deskSend({ data: { key, room: r.room, body } }), "That didn't send. Try again.");
                if (!result.ok) return result.error;
                void refreshData("offices:");
                return "";
              }}
            />
          </>
        );
      }}
    </Loaded>
  );
}
