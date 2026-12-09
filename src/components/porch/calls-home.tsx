// The Calls page (8 Dec 2026 redesign): Do not disturb at the top, a search to find someone in your
// church, then your recent calls. No "line" to join: Porchbook is ready for calls whenever you're
// signed in.
import { useEffect, useMemo, useState } from "react";
import { listPeople } from "@/lib/porch/api";
import { myCalls } from "@/lib/porch/call-history";
import { askLine, useLine } from "@/lib/porch/line-call";
import { chooseQuiet, usePorch } from "@/lib/porch/presence-store";
import { playButtonSound } from "@/lib/porch/button-sound-play";
import { PbAvatar } from "@/components/porch/pb-shell";
import { CallIcon } from "@/components/porch/call-icons";
import "./call-screen.css";
import "./calls-home.css";

type Row = Extract<Awaited<ReturnType<typeof myCalls>>, { ok: true }>["calls"][number];
type Person = Awaited<ReturnType<typeof listPeople>>["people"][number];

/** One call button in the church accent (People, profiles, the Calls page). */
export function CallButton({ userId, name, video = false, small = false }: { userId: string; name: string; video?: boolean; small?: boolean }) {
  return (
    <button
      type="button"
      className={`pb-callbtn${small ? " is-small" : ""}`}
      aria-label={video ? `Video call ${name}` : `Voice call ${name}`}
      onClick={(event) => {
        event.stopPropagation();
        playButtonSound();
        askLine(userId, video, name);
      }}
    >
      <CallIcon name={video ? "video" : "phone"} size={small ? 16 : 20} />
    </button>
  );
}

/** "Do not disturb" for calls: one simple switch. */
export function QuietSwitch() {
  const porch = usePorch();
  const on = porch.quiet || porch.status === "dnd";
  return (
    <div className="ch-quiet">
      <span className="ch-quiet-icon">
        <CallIcon name="moon" size={20} />
      </span>
      <span className="ch-quiet-text">
        <b>Do not disturb</b>
        <small>{on ? "Calls to you are turned away politely." : "Turn on when you can't take calls."}</small>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Do not disturb"
        className="pb-switch"
        onClick={() => {
          playButtonSound();
          void chooseQuiet(!on);
        }}
      />
    </div>
  );
}

// 9 Dec 2026: short call lines ("Missed · 12:45") that never get cut off, and calls grouped by
// person like WhatsApp ("Daniel Sample (5)"); a tap shows each call.
const clock = (date: Date) => date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const daysAgo = (date: Date) => Math.floor((new Date(new Date().toDateString()).getTime() - new Date(date.toDateString()).getTime()) / 86400000);

/** Short: "12:45" today, then "Yesterday", "Mon", "3 Dec". */
const whenShort = (at: string) => {
  const date = new Date(at);
  const days = daysAgo(date);
  if (days <= 0) return clock(date);
  if (days === 1) return "Yesterday";
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: "short" });
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

/** For one call in the opened list: "Today, 12:45", "Yesterday, 09:10", "3 Dec, 18:02". */
const whenFull = (at: string) => {
  const date = new Date(at);
  const days = daysAgo(date);
  if (days <= 0) return `Today, ${clock(date)}`;
  if (days === 1) return `Yesterday, ${clock(date)}`;
  return `${date.toLocaleDateString(undefined, days < 7 ? { weekday: "short" } : { day: "numeric", month: "short" })}, ${clock(date)}`;
};

function describe(row: Row) {
  const missed = !row.outgoing && row.status !== "answered" && row.status !== "ended" && row.status !== "declined";
  const word = row.outgoing
    ? row.status === "answered" || row.status === "ended"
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
  return { missed, word, icon: missed ? "missed" : row.outgoing ? "outgoing" : "incoming" };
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
    <li className={`ch-person${open ? " is-open" : ""}`}>
      <div className="ch-row">
        <button type="button" className="ch-open" aria-expanded={open} aria-label={`${group.withName}, ${count} ${count === 1 ? "call" : "calls"}. Show each call`} onClick={() => setOpen((value) => !value)}>
          <PbAvatar id={group.withId} name={group.withName} imageUrl={photo} size={48} />
          <span className="ch-who">
            <b className={info.missed ? "is-missed" : ""}>
              {group.withName}
              {count > 1 ? <span className="ch-count"> ({count})</span> : null}
            </b>
            <small className={info.missed ? "is-missed" : ""}>
              <CallIcon name={last.video ? "video" : info.icon} size={15} />
              {info.word} · {whenShort(last.at)}
            </small>
          </span>
        </button>
        <CallButton userId={group.withId} name={group.withName} video={last.video} />
      </div>
      {open ? (
        <ul className="ch-calls" aria-label={`Calls with ${group.withName}`}>
          {group.calls.map((row) => {
            const one = describe(row);
            return (
              <li key={row.id} className={one.missed ? "is-missed" : ""}>
                <CallIcon name={one.icon} size={15} />
                <span className="ch-call-word">
                  {one.word}
                  {row.video ? " video" : ""}
                  {row.minutes > 0 ? ` · ${row.minutes} min` : ""}
                </span>
                <span className="ch-call-time">{whenFull(row.at)}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </li>
  );
}

export function CallsHome() {
  const line = useLine();
  const busy = Boolean(line.call || line.dialing);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [everyone, setEveryone] = useState<Person[]>([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (busy) return;
    let cancel = false;
    myCalls()
      .then((result) => !cancel && setRows(result.ok ? result.calls : []))
      .catch(() => !cancel && setRows([]));
    return () => {
      cancel = true;
    };
  }, [busy]);
  useEffect(() => {
    let cancel = false;
    listPeople({ data: {} })
      .then((result) => !cancel && setEveryone(result.people))
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, []);

  const photos = useMemo(() => new Map(everyone.map((person) => [person.userId, person.imageUrl ?? null])), [everyone]);
  const found = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return everyone.filter((person) => words.every((word) => person.displayName.toLowerCase().includes(word))).slice(0, 20);
  }, [everyone, query]);
  // People you can call: everyone in your church except you (the line knows who you are).
  const me = line.name;

  return (
    <div className="pb ch">
      <h1 className="pb-ttl ch-title">Calls</h1>
      <QuietSwitch />
      <label className="pb-search ch-search">
        <span className="pb-search-icon">
          <CallIcon name="search" size={20} />
        </span>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find someone in your church" aria-label="Find someone in your church" enterKeyHint="search" />
      </label>

      {query.trim() ? (
        <section aria-label="People found">
          {found.filter((person) => person.userId !== me).length === 0 ? <p className="ch-empty">No one in your church by that name.</p> : null}
          <ul className="ch-list">
            {found
              .filter((person) => person.userId !== me)
              .map((person) => (
                <li key={person.userId} className="ch-row">
                  <PbAvatar id={person.userId} name={person.displayName} imageUrl={person.imageUrl} size={48} />
                  <span className="ch-who">
                    <b>{person.displayName}</b>
                  </span>
                  <CallButton userId={person.userId} name={person.displayName} />
                  <CallButton userId={person.userId} name={person.displayName} video />
                </li>
              ))}
          </ul>
        </section>
      ) : (
        <section aria-label="Recent calls">
          <p className="ch-label">Recent calls</p>
          {rows === null ? <p className="ch-empty">Loading your calls…</p> : null}
          {rows && rows.length === 0 ? <p className="ch-empty">No calls yet. Find someone above to call them.</p> : null}
          <ul className="ch-list">
            {byPerson(rows ?? []).map((group) => (
              <RecentPerson key={group.withId} group={group} photo={photos.get(group.withId) ?? null} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
