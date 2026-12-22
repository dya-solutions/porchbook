// R7 (18 Dec 2026): the Calls page, written fresh on the shared data layer. Do not disturb at the top,
// call alerts (so calls ring at once), a search to find someone in your church, then your recent calls
// grouped by person ("Daniel Sample (5)"); a tap shows each call. No line to join: Porchbook is ready
// for calls whenever you're signed in.
import { useEffect, useMemo, useState } from "react";
import { BellRing, PhoneIncoming, PhoneMissed, PhoneOutgoing, Search, Video } from "lucide-react";
import { useData } from "@/lib/data/use-data";
import { myCalls } from "@/lib/porch/call-history";
import { alertPermission, enableAlerts } from "@/lib/porch/alerts";
import { choosePhoneCalls, phoneChoice, useActiveCalls } from "@/lib/calls/choice";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Face, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { usePeople, type PeopleRow } from "@/screens/people/people-data";
import { CallButton, DoNotDisturb } from "./call-button";

type Row = Extract<Awaited<ReturnType<typeof myCalls>>, { ok: true }>["calls"][number];

const timeOf = (date: Date) => date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const daysAgo = (date: Date) => Math.floor((new Date(new Date().toDateString()).getTime() - new Date(date.toDateString()).getTime()) / 86_400_000);

/** Short: "12:45" today, then "Yesterday", "Mon", "3 Dec". */
function whenShort(at: string) {
  const date = new Date(at);
  const days = daysAgo(date);
  if (days <= 0) return timeOf(date);
  if (days === 1) return "Yesterday";
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: "short" });
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** For one call in the opened list: "Today, 12:45", "Yesterday, 09:10", "3 Dec, 18:02". */
function whenFull(at: string) {
  const date = new Date(at);
  const days = daysAgo(date);
  if (days <= 0) return `Today, ${timeOf(date)}`;
  if (days === 1) return `Yesterday, ${timeOf(date)}`;
  return `${date.toLocaleDateString(undefined, days < 7 ? { weekday: "short" } : { day: "numeric", month: "short" })}, ${timeOf(date)}`;
}

/** "Missed", "Outgoing", "No answer"…, and which way the call went. */
function describe(row: Row) {
  const answered = row.status === "answered" || row.status === "ended";
  const missed = !row.outgoing && !answered && row.status !== "declined";
  const word = row.outgoing
    ? answered
      ? "Outgoing"
      : row.status === "declined"
        ? "Declined"
        : row.status === "dnd"
          ? "Unavailable"
          : "No answer"
    : missed
      ? "Missed"
      : row.status === "declined"
        ? "Declined"
        : "Incoming";
  return { missed, word, way: missed ? "missed" : row.outgoing ? "out" : "in" };
}

function WayIcon({ way, video }: { way: string; video?: boolean }) {
  if (video) return <Video size={15} aria-hidden="true" />;
  if (way === "missed") return <PhoneMissed size={15} aria-hidden="true" />;
  if (way === "out") return <PhoneOutgoing size={15} aria-hidden="true" />;
  return <PhoneIncoming size={15} aria-hidden="true" />;
}

type Group = { withId: string; withName: string; calls: Row[] };

/** All calls with the same person together, the most recent person first. */
function byPerson(rows: Row[]): Group[] {
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const group = groups.get(row.withId) ?? { withId: row.withId, withName: row.withName, calls: [] };
    group.calls.push(row);
    groups.set(row.withId, group);
  }
  return [...groups.values()];
}

function RecentPerson({ group, photo }: { group: Group; photo: string | null }) {
  const [open, setOpen] = useState(false);
  const last = group.calls[0];
  const info = describe(last);
  const count = group.calls.length;
  return (
    <li className={`cl-person${open ? " is-open" : ""}`}>
      <div className="pp-row">
        <button
          type="button"
          className="pp-row-link cl-open"
          aria-expanded={open}
          aria-label={`${group.withName}, ${count} ${count === 1 ? "call" : "calls"}. Show each call`}
          onClick={() => setOpen((value) => !value)}
        >
          <Face id={group.withId} name={group.withName} imageUrl={photo} size={44} />
          <span className="pp-row-words">
            <span className={`pp-row-name${info.missed ? " is-missed" : ""}`}>
              {group.withName}
              {count > 1 ? <span className="cl-count"> ({count})</span> : null}
            </span>
            <span className={`pp-row-sub cl-way${info.missed ? " is-missed" : ""}`}>
              <WayIcon way={info.way} video={last.video} />
              {info.word} · {whenShort(last.at)}
            </span>
          </span>
        </button>
        <span className="pp-row-calls">
          <CallButton userId={group.withId} name={group.withName} video={last.video} />
        </span>
      </div>
      {open ? (
        <ul className="cl-each" aria-label={`Calls with ${group.withName}`}>
          {group.calls.map((row) => {
            const one = describe(row);
            return (
              <li key={row.id} className={one.missed ? "is-missed" : ""}>
                <WayIcon way={one.way} />
                <span className="cl-each-word">
                  {one.word}
                  {row.video ? " video" : ""}
                  {row.minutes > 0 ? ` · ${row.minutes} min` : ""}
                </span>
                <span className="cl-each-time">{whenFull(row.at)}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </li>
  );
}

/** Calls ring at once when call alerts are on (and on a locked phone, with Answer and Decline). */
function CallAlerts({ seed }: { seed: ReturnType<typeof useMe>["seed"] }) {
  const [permission, setPermission] = useState<ReturnType<typeof alertPermission>>("granted");
  const [said, setSaid] = useState("");
  useEffect(() => setPermission(alertPermission()), []);
  if (permission === "granted" || permission === "unsupported") return null;
  const turnOn = async () => {
    setSaid("");
    const result = await act("calls:alerts", () => enableAlerts(seed), "Couldn't turn on call alerts just now.");
    setPermission(alertPermission());
    if (!result.ok) setSaid(result.error);
  };
  return (
    <div className="ui-card cl-alerts">
      <div className="pp-switch-row">
        <span className="pp-menu-icon" aria-hidden="true">
          <BellRing size={20} />
        </span>
        <span className="pp-menu-words">
          <span className="pp-setting-name">Call alerts</span>
          <span className="pp-menu-hint">
            {permission === "denied"
              ? "Alerts are blocked for Porchbook on this phone. Allow them in the browser's site settings, so calls ring at once and when the phone is locked."
              : "Turn on so calls ring at once, even when the phone is locked or Porchbook is closed."}
          </span>
        </span>
      </div>
      {permission === "default" ? (
        <button type="button" className="ui-btn is-main cl-alerts-btn" onClick={() => void turnOn()}>
          Turn on call alerts
        </button>
      ) : null}
      <Said text={said} bad />
    </div>
  );
}

/** Shown only on a phone trying the new calls on its own (/calls?try=new). */
function TryingNewCalls() {
  const active = useActiveCalls();
  const own = phoneChoice();
  if (own !== "new" || active !== "new") return null;
  return (
    <div className="ui-card cl-trying" role="note">
      <p>This phone is trying the new calls (being tested).</p>
      <button type="button" className="ui-btn is-quiet" onClick={() => choosePhoneCalls(null)}>
        Use the usual calls
      </button>
    </div>
  );
}

export function CallsPage() {
  const me = useMe();
  const history = useData(me.id ? `calls:history:${me.id}` : null, () => myCalls(), { what: "your calls" });
  const people = usePeople(me.id, me.seed);
  const [query, setQuery] = useState("");

  const photos = useMemo(() => new Map((people.data ?? []).map((p) => [p.userId, p.imageUrl])), [people.data]);
  const found = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [] as PeopleRow[];
    return (people.data ?? []).filter((p) => p.userId !== me.id && words.every((w) => p.displayName.toLowerCase().includes(w))).slice(0, 20);
  }, [people.data, query, me.id]);

  return (
    <div className="pp-column cl-page">
      <h1 className="pp-h1">Calls</h1>
      <TryingNewCalls />
      <DoNotDisturb />
      <CallAlerts seed={me.seed} />
      <label className="pp-search cl-search">
        <Search size={20} aria-hidden="true" />
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find someone in your church" aria-label="Find someone in your church" enterKeyHint="search" />
      </label>

      {query.trim() ? (
        <section aria-label="People found">
          {people.status === "loading" && !people.data ? (
            <CardShapes count={2} label="Looking in your church" />
          ) : found.length === 0 ? (
            <EmptyNote title="No one by that name">Try part of their first or last name.</EmptyNote>
          ) : (
            <ul className="ui-card pp-list">
              {found.map((person) => (
                <li key={person.userId} className="pp-row">
                  <span className="pp-row-link">
                    <Face id={person.userId} name={person.displayName} imageUrl={person.imageUrl} size={44} />
                    <span className="pp-row-words">
                      <span className="pp-row-name">{person.displayName}</span>
                    </span>
                  </span>
                  <span className="pp-row-calls">
                    <CallButton userId={person.userId} name={person.displayName} />
                    <CallButton userId={person.userId} name={person.displayName} video />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <section aria-label="Recent calls">
          <h2 className="ui-label">Recent calls</h2>
          <Loaded state={history} shapes={<CardShapes count={3} label="Opening your calls" />}>
            {(data) =>
              !data.ok || data.calls.length === 0 ? (
                <EmptyNote title="No calls yet">Find someone above to call them.</EmptyNote>
              ) : (
                <ul className="ui-card pp-list cl-recent">
                  {byPerson(data.calls).map((group) => (
                    <RecentPerson key={group.withId} group={group} photo={photos.get(group.withId) ?? null} />
                  ))}
                </ul>
              )
            }
          </Loaded>
        </section>
      )}
    </div>
  );
}
