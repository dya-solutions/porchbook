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

const when = (at: string) => {
  const date = new Date(at);
  const now = new Date();
  const days = Math.floor((new Date(now.toDateString()).getTime() - new Date(date.toDateString()).getTime()) / 86400000);
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (days <= 0) return time;
  if (days === 1) return `Yesterday, ${time}`;
  if (days < 7) return `${date.toLocaleDateString(undefined, { weekday: "long" })}, ${time}`;
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

function describe(row: Row) {
  const missed = !row.outgoing && (row.status === "missed" || row.status === "busy" || row.status === "dnd" || row.status === "ringing");
  const word = row.outgoing
    ? row.status === "answered" || row.status === "ended"
      ? "Outgoing"
      : row.status === "declined"
        ? "Declined"
        : row.status === "dnd"
          ? "Do not disturb was on"
          : "No answer"
    : missed
      ? "Missed"
      : row.status === "declined"
        ? "You declined"
        : "Incoming";
  return { missed, word, icon: missed ? "missed" : row.outgoing ? "outgoing" : "incoming" };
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
            {(rows ?? []).map((row) => {
              const info = describe(row);
              return (
                <li key={row.id} className="ch-row">
                  <PbAvatar id={row.withId} name={row.withName} imageUrl={photos.get(row.withId) ?? null} size={48} />
                  <span className="ch-who">
                    <b className={info.missed ? "is-missed" : ""}>{row.withName}</b>
                    <small className={info.missed ? "is-missed" : ""}>
                      <CallIcon name={info.icon} size={15} />
                      {row.video ? "Video · " : ""}
                      {info.word}
                      {row.minutes > 0 ? ` · ${row.minutes} min` : ""} · {when(row.at)}
                    </small>
                  </span>
                  <CallButton userId={row.withId} name={row.withName} video={row.video} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
