// 31 Dec 2026 (JT): Connections, contacting Porchbook members outside your own church.
// Four tabs: Connections (your conversations), Requests, Find people, and Privacy (who can send you
// requests, your full name, video calls, your date of birth, blocked people). Only approved church
// members of 18 and over can use it; the server decides, and this page says why when someone can't.
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { answerRequest, cancelRequest, dismissWarning, saveConnectSettings, unblockPerson, type ConnectHome } from "@/lib/porch/connections";
import { formatWhen } from "@/lib/porch/model";
import { act } from "@/ui/act";
import { CardShapes, Chip, EmptyNote, Face, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { freshenConnections, useConnectHome, useFindPeople } from "./connect-data";

export type ConnectTab = "connections" | "requests" | "find" | "privacy";

const ALLOW: { value: "everyone" | "followed" | "nobody"; name: string; hint: string }[] = [
  { value: "everyone", name: "Everyone in a church", hint: "Any member of a church on Porchbook" },
  { value: "followed", name: "People in churches I follow", hint: "Only churches you follow on the Public porch" },
  { value: "nobody", name: "Nobody", hint: "Nobody can send you requests" },
];

export function ConnectionsScreen({ tab = "connections" }: { tab?: ConnectTab }) {
  const me = useMe();
  const navigate = useNavigate();
  const home = useConnectHome(me.id);
  const go = (next: ConnectTab) => void navigate({ to: "/connections", search: next === "connections" ? {} : { tab: next }, replace: true });
  return (
    <div className="pf-page cx-page">
      <h1 className="pp-h2">Connections</h1>
      <p className="pp-hint">Members of other churches on Porchbook. They see your username and church, never your church&apos;s posts, offices or members.</p>
      <Loaded state={home} shapes={<CardShapes count={3} label="Opening your connections" />}>
        {(data) => {
          const waiting = data.incoming.length;
          return (
            <>
              <div className="ui-chips cx-tabs" role="group" aria-label="Show">
                <Chip on={tab === "connections"} onClick={() => go("connections")}>
                  Connections
                </Chip>
                <Chip on={tab === "requests"} onClick={() => go("requests")}>
                  {waiting ? `Requests (${waiting})` : "Requests"}
                </Chip>
                <Chip on={tab === "find"} onClick={() => go("find")}>
                  Find people
                </Chip>
                <Chip on={tab === "privacy"} onClick={() => go("privacy")}>
                  Privacy
                </Chip>
              </div>
              {data.warned ? <Warning words={data.warned} /> : null}
              {tab === "privacy" ? (
                <PrivacyTab data={data} />
              ) : data.why ? (
                <Paused data={data} />
              ) : tab === "requests" ? (
                <RequestsTab data={data} />
              ) : tab === "find" ? (
                <FindTab />
              ) : (
                <ListTab data={data} onFind={() => go("find")} />
              )}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

/** Why Connections are closed for this person now, and what to do. */
function Paused({ data }: { data: ConnectHome }) {
  if (data.why === "no-church") {
    return (
      <EmptyNote
        title="Join a church to connect with others"
        action={
          <Link to="/find" className="ui-btn">
            Find porches
          </Link>
        }
      >
        Connections are for members of a church on Porchbook. If you had connections, they come back when you join a church again.
      </EmptyNote>
    );
  }
  if (data.why === "no-username") {
    return (
      <EmptyNote
        title="Pick a username"
        action={
          <Link to="/my-details" className="ui-btn">
            Pick a username
          </Link>
        }
      >
        {data.whyWords}
      </EmptyNote>
    );
  }
  if (data.why === "no-age") return <BornOn />;
  return <EmptyNote title="Connections aren't open to you">{data.whyWords}</EmptyNote>;
}

/** The date of birth, said once (only to keep Connections for adults; nobody sees it). */
function BornOn() {
  const [born, setBorn] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaid("");
    const result = await act("connect:born", () => saveConnectSettings({ data: { bornOn: born } }), "Couldn't save it just now. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    freshenConnections();
  }
  return (
    <form className="ui-card cx-card" onSubmit={(event) => void save(event)}>
      <p className="ui-empty-title">Your date of birth</p>
      <p className="pp-hint">Connections are for people 18 and over. Nobody sees your date of birth, and it can&apos;t be changed later.</p>
      <label className="cx-field">
        <span>Date of birth</span>
        <input type="date" value={born} onChange={(event) => setBorn(event.target.value)} required />
      </label>
      <button type="submit" className="ui-btn" disabled={busy || !born}>
        {busy ? "Saving…" : "Save"}
      </button>
      <Said text={said} bad />
    </form>
  );
}

function Warning({ words }: { words: string }) {
  const [said, setSaid] = useState("");
  return (
    <div className="ui-card cx-warn" role="alert">
      <p>{words}</p>
      <button
        type="button"
        className="ui-btn is-quiet"
        onClick={() =>
          void act("connect:warned", () => dismissWarning(), "Couldn't save that just now.").then((result) => {
            if (!result.ok) setSaid(result.error);
            else freshenConnections();
          })
        }
      >
        I understand
      </button>
      <Said text={said} bad />
    </div>
  );
}

function PersonLink({ username, name, church, line, unread = 0, at = "" }: { username: string; name: string; church: string; line: string; unread?: number; at?: string }) {
  return (
    <Link to="/connections/$username" params={{ username }} className="ch-item cx-item">
      <Face name={name.replace(/^@/, "")} id={`cx-${username}`} size={44} />
      <span className="ch-words">
        <span className="ch-name">
          <span className="ch-title">{name}</span>
        </span>
        <span className={`ch-last${unread ? " is-unread" : ""}`}>{[church, line].filter(Boolean).join(" · ")}</span>
      </span>
      <span className="ch-side">
        {at ? <time dateTime={at}>{formatWhen(at)}</time> : null}
        {unread ? (
          <span className="ch-count" aria-label={`${unread} unread`}>
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </span>
    </Link>
  );
}

function ListTab({ data, onFind }: { data: ConnectHome; onFind: () => void }) {
  if (!data.connections.length) {
    return (
      <EmptyNote
        title="No connections yet"
        action={
          <button type="button" className="ui-btn" onClick={onFind}>
            Find people
          </button>
        }
      >
        Find someone by their username, or tap a @username on the Public porch.
      </EmptyNote>
    );
  }
  return (
    <nav className="ch-rows cx-rows" aria-label="Your connections">
      {data.connections.map((row) => (
        <PersonLink
          key={row.username}
          username={row.username}
          name={row.name}
          church={row.church}
          line={row.available ? (row.lastBody ? `${row.lastMine ? "You: " : ""}${row.lastBody}` : "Say hello") : "Unavailable for now"}
          unread={row.unread}
          at={row.lastAt}
        />
      ))}
    </nav>
  );
}

function RequestsTab({ data }: { data: ConnectHome }) {
  const [said, setSaid] = useState({ text: "", bad: false });
  const [busy, setBusy] = useState("");
  async function answer(username: string, value: "accept" | "decline" | "block") {
    setBusy(username);
    const result = await act("connect:answer", () => answerRequest({ data: { username, answer: value } }), "That didn't go through. Try again.");
    setBusy("");
    setSaid(result.ok ? { text: value === "accept" ? "Connected" : value === "decline" ? "Declined" : "Blocked", bad: false } : { text: result.error, bad: true });
    freshenConnections();
  }
  async function cancel(username: string) {
    setBusy(username);
    const result = await act("connect:cancel", () => cancelRequest({ data: { username } }), "That didn't go through. Try again.");
    setBusy("");
    setSaid(result.ok ? { text: "Request cancelled", bad: false } : { text: result.error, bad: true });
    freshenConnections();
  }
  return (
    <>
      <Said text={said.text} bad={said.bad} />
      <p className="ui-label pp-group">Asking to connect with you</p>
      {data.incoming.length ? (
        <ul className="cx-requests">
          {data.incoming.map((row) => (
            <li key={row.username} className="ui-card cx-card">
              <Link to="/connections/$username" params={{ username: row.username }} className="cx-who">
                <b>{row.name}</b>
                <small>{row.church}</small>
              </Link>
              {row.note ? <p className="cx-note">&ldquo;{row.note}&rdquo;</p> : null}
              <div className="cx-buttons">
                <button type="button" className="ui-btn" disabled={busy === row.username} onClick={() => void answer(row.username, "accept")}>
                  Accept
                </button>
                <button type="button" className="ui-btn is-quiet" disabled={busy === row.username} onClick={() => void answer(row.username, "decline")}>
                  Decline
                </button>
                <button type="button" className="ui-btn is-quiet is-danger" disabled={busy === row.username} onClick={() => void answer(row.username, "block")}>
                  Block
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pp-hint">Nobody is waiting for an answer.</p>
      )}
      <p className="ui-label pp-group">Sent by you</p>
      {data.outgoing.length ? (
        <ul className="cx-requests">
          {data.outgoing.map((row) => (
            <li key={row.username} className="ui-card cx-card">
              <div className="cx-who">
                <b>{row.name}</b>
                <small>{row.church}</small>
              </div>
              <p className="pp-hint">Request sent</p>
              <div className="cx-buttons">
                <button type="button" className="ui-btn is-quiet" disabled={busy === row.username} onClick={() => void cancel(row.username)}>
                  Cancel request
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pp-hint">You haven&apos;t sent any requests.</p>
      )}
    </>
  );
}

function FindTab() {
  const me = useMe();
  const [q, setQ] = useState("");
  const found = useFindPeople(me.id, q);
  const typed = q.trim().replace(/^@/, "").length >= 2;
  return (
    <>
      <label className="ch-search cx-search">
        <span className="sr-only">Search by username</span>
        <Search size={18} aria-hidden="true" />
        <input type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search by username" autoCapitalize="none" autoCorrect="off" />
      </label>
      {!typed ? (
        <p className="pp-hint">Type at least two letters of someone&apos;s username. People in your own church are in Chat.</p>
      ) : (
        <Loaded state={found} shapes={<CardShapes count={2} label="Looking for that username" />}>
          {(result) =>
            !result.ok ? (
              <Said text={result.error} bad />
            ) : result.people.length ? (
              <nav className="ch-rows cx-rows" aria-label="People found">
                {result.people.map((person) => (
                  <PersonLink
                    key={person.username}
                    username={person.username}
                    name={`@${person.username}`}
                    church={person.church}
                    line={
                      person.relation === "connected"
                        ? "Connected"
                        : person.relation === "sent"
                          ? "Request sent"
                          : person.relation === "asked"
                            ? "Asked to connect with you"
                            : person.takes
                              ? "Not taking requests from you"
                              : "Connect"
                    }
                  />
                ))}
              </nav>
            ) : (
              <p className="pp-hint">Nobody with that username can be reached in Connections.</p>
            )
          }
        </Loaded>
      )}
    </>
  );
}

function PrivacyTab({ data }: { data: ConnectHome }) {
  const [said, setSaid] = useState({ text: "", bad: false });
  const settings = data.settings;
  async function save(change: { allow?: string; shareName?: boolean; video?: boolean }) {
    setSaid({ text: "", bad: false });
    const result = await act("connect:settings", () => saveConnectSettings({ data: change }), "Couldn't save that just now. Try again.");
    setSaid(result.ok ? { text: "Saved", bad: false } : { text: result.error, bad: true });
    freshenConnections();
  }
  async function unblock(username: string) {
    const result = await act("connect:unblock", () => unblockPerson({ data: { username } }), "Couldn't unblock just now. Try again.");
    setSaid(result.ok ? { text: "Unblocked", bad: false } : { text: result.error, bad: true });
    freshenConnections();
  }
  return (
    <>
      <fieldset className="ui-card cx-card cx-choices" disabled={settings.minor}>
        <legend className="ui-empty-title">Who can send me requests</legend>
        {settings.minor ? <p className="pp-hint">You&apos;re under 18, so nobody can send you requests or find you in Connections.</p> : null}
        {ALLOW.map((choice) => (
          <label key={choice.value} className="cx-choice">
            <input type="radio" name="cx-allow" checked={settings.allow === choice.value} onChange={() => void save({ allow: choice.value })} />
            <span>
              <b>{choice.name}</b>
              <small>{choice.hint}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="ui-card cx-card">
        <label className="cx-switch">
          <span>
            <b>Share my full name with connections</b>
            <small>Off: connections see only your username and church. Your phone and city are never shown.</small>
          </span>
          <input type="checkbox" role="switch" checked={settings.shareName} onChange={(event) => void save({ shareName: event.target.checked })} />
        </label>
        <label className="cx-switch">
          <span>
            <b>Video calls with connections</b>
            <small>Off: connections can only voice call you (and only after you&apos;ve both sent a message).</small>
          </span>
          <input type="checkbox" role="switch" checked={settings.video} onChange={(event) => void save({ video: event.target.checked })} />
        </label>
      </div>
      {!settings.bornSet && data.why !== "no-church" && data.why !== "banned" ? <BornOn /> : null}
      <Said text={said.text} bad={said.bad} />
      <p className="ui-label pp-group">Blocked people</p>
      {data.blocked.length ? (
        <ul className="cx-requests">
          {data.blocked.map((row) => (
            <li key={row.username} className="ui-card cx-card cx-blocked">
              <div className="cx-who">
                <b>@{row.username}</b>
                <small>{row.church}</small>
              </div>
              <button type="button" className="ui-btn is-quiet" onClick={() => void unblock(row.username)}>
                Unblock
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pp-hint">You haven&apos;t blocked anyone. Blocking removes a connection and stops all contact and requests.</p>
      )}
      <p className="pp-hint">Connections never see inside your church: its posts, offices, members, groups or Market.</p>
    </>
  );
}
