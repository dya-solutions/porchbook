// R6 (18 Dec 2026): Manage → Members (church) and Followers (ministry), written fresh. Members: search,
// All / Admins / New this month / Waiting; each person opens to their details with Call and WhatsApp, a
// Lead admin changes their level, and an admin can remove them (asks first). Waiting: let in or decline.

import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronDown, ChevronRight, MessageCircle, Phone, Search } from "lucide-react";
import { refreshData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { dialFor, phoneDigits, showPhone } from "@/lib/porch/phone";
import { manageMembers, type ManageAccess, type ManagedMember } from "@/lib/porch/manage";
import { LEVELS, addAdmin, removeAdmin, setAdminLevel, type Level } from "@/lib/porch/admin-levels";
import { decideJoinRequest, waitingToJoin, type WaitingPerson } from "@/lib/porch/membership";
import { removeMember } from "@/lib/porch/roll";
import { formatWhen } from "@/lib/porch/model";
import { act } from "@/ui/act";
import { CardShapes, Chip, EmptyNote, Face, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";

const levelLabel = (level: string | null) => LEVELS.find((item) => item.key === level)?.name ?? "";
const fullDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
const joinedWords = (iso: string) => {
  const date = new Date(iso);
  const days = Math.floor((new Date(new Date().toDateString()).getTime() - new Date(date.toDateString()).getTime()) / 86400000);
  if (days <= 0) return "Joined today";
  if (days === 1) return "Joined yesterday";
  return `Joined ${date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
};

const FILTERS = [
  ["all", "All"],
  ["admins", "Admins"],
  ["new", "New this month"],
  ["waiting", "Waiting"],
] as const;

export function Members({ access, filter }: { access: ManageAccess; filter: string }) {
  const me = useMe();
  const navigate = useNavigate();
  const members = useData(me.id ? `manage:members:${me.id}` : null, () => manageMembers(), { what: "the members" });
  const waiting = useData(me.id ? `manage:waiting:${me.id}` : null, () => waitingToJoin(), { live: 60_000, liveHidden: 0, what: "who's waiting to join" });
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState("");
  const [said, setSaid] = useState({ text: "", bad: false });
  const dial = dialFor(access.porch?.country ?? "");
  const lead = access.level === "lead";
  const chosen = filter === "admins" || filter === "new" || filter === "waiting" ? filter : "all";
  const list = members.data?.ok ? members.data.members : [];
  const people = waiting.data?.ok ? waiting.data.people : [];
  const monthAgo = Date.now() - 30 * 86400000;
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return list
      .filter((m) => chosen !== "admins" || m.level)
      .filter((m) => chosen !== "new" || new Date(m.joinedAt).getTime() >= monthAgo)
      .filter((m) => words.every((word) => `${m.fullName} ${m.name} ${m.city} ${m.phone}`.toLowerCase().includes(word)));
  }, [list, query, chosen, monthAgo]);
  const counts = { all: list.length, admins: list.filter((m) => m.level).length, new: list.filter((m) => new Date(m.joinedAt).getTime() >= monthAgo).length, waiting: people.length };

  async function decide(person: WaitingPerson, letIn: boolean) {
    setSaid({ text: "", bad: false });
    const result = await act("manage:decide-join", () => decideJoinRequest({ data: { id: person.id, letIn } }), "That didn't go through. Try again.");
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setSaid({ text: letIn ? `${person.fullName} is in. Welcome them on the porch!` : `${person.fullName}'s request was declined.`, bad: false });
    void refreshData("manage:");
  }

  return (
    <>
      <span className="tr-chips" role="group" aria-label="Show">
        {FILTERS.map(([key, label]) => (
          <Chip key={key} on={chosen === key} onClick={() => void navigate({ to: "/manage", search: { s: "members", ...(key === "all" ? {} : { f: key }) } as never, replace: true })}>
            {label} <span className={`mg-count${key === "waiting" && counts.waiting ? " is-alert" : ""}`}>{counts[key]}</span>
          </Chip>
        ))}
      </span>
      <Said text={said.text} bad={said.bad} />
      {chosen === "waiting" ? (
        <>
          <p className="pp-lead">Nobody joins your church without an admin letting them in. Check that you know the person.</p>
          <Loaded state={waiting} shapes={<CardShapes count={2} label="Opening who's waiting" />}>
            {(data) =>
              !data.ok ? (
                <EmptyNote title="Can't show who's waiting">{data.error}</EmptyNote>
              ) : !data.people.length ? (
                <EmptyNote title="Nobody is waiting to join">New people ask to join with your invite code or link.</EmptyNote>
              ) : (
                data.people.map((person) => (
                  <div key={person.id} className="ui-card pp-card">
                    <span className="mg-person-top">
                      <Face id={person.userId} name={person.fullName} size={44} />
                      <span className="pp-row-words">
                        <span className="pp-row-name">{person.fullName}</span>
                        <span className="pp-row-sub">Asked {formatWhen(person.since)}</span>
                      </span>
                    </span>
                    <dl className="mg-facts">
                      <Fact name="Phone">
                        <PhoneLine phone={person.phone} dial={dial} />
                      </Fact>
                      <Fact name="City">{person.city || "–"}</Fact>
                      <Fact name="Email">
                        <EmailLine email={person.email} />
                      </Fact>
                    </dl>
                    <span className="tr-actions">
                      <button type="button" className="ui-btn" onClick={() => void decide(person, true)}>
                        Let in
                      </button>
                      <button type="button" className="ui-btn is-quiet" onClick={() => void decide(person, false)}>
                        Decline
                      </button>
                    </span>
                  </div>
                ))
              )
            }
          </Loaded>
        </>
      ) : (
        <>
          <label className="pp-search">
            <Search size={20} aria-hidden="true" />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by name, city or phone" aria-label="Search members" />
          </label>
          <Loaded state={members} shapes={<CardShapes count={4} label="Opening the members" />}>
            {(data) =>
              !data.ok ? (
                <EmptyNote title="Can't show the members">{data.error}</EmptyNote>
              ) : !shown.length ? (
                <EmptyNote title={query ? "Nobody by that name" : "Nobody here yet"}>{query ? "Try part of their name, their city or phone." : "Invite your members from Manage → Invite."}</EmptyNote>
              ) : (
                <ul className="ui-card pp-list mg-people">
                  {shown.map((person) => (
                    <MemberRow
                      key={person.userId}
                      person={person}
                      dial={dial}
                      open={open === person.userId}
                      lead={lead}
                      onToggle={() => setOpen((now) => (now === person.userId ? "" : person.userId))}
                      onChanged={(text) => {
                        setSaid({ text, bad: false });
                        setOpen("");
                        void refreshData("manage:");
                      }}
                    />
                  ))}
                </ul>
              )
            }
          </Loaded>
        </>
      )}
    </>
  );
}

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function MemberRow({ person, dial, open, lead, onToggle, onChanged }: { person: ManagedMember; dial: string; open: boolean; lead: boolean; onToggle: () => void; onChanged: (text: string) => void }) {
  const me = useMe();
  const [level, setLevel] = useState<string>(person.level ?? "");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  async function saveLevel() {
    setBusy(true);
    setSaid("");
    const result = await act(
      "manage:level",
      (): Promise<{ ok: boolean; error?: string }> => (!level ? removeAdmin({ data: { userId: person.userId } }) : person.level ? setAdminLevel({ data: { userId: person.userId, level: level as Level } }) : addAdmin({ data: { userId: person.userId, level } })),
      "That didn't go through. Try again.",
    );
    setBusy(false);
    if (!result.ok) return setSaid(result.error ?? "That didn't go through. Try again.");
    onChanged(level ? `${person.fullName} is now ${levelLabel(level)}.` : `${person.fullName} is no longer an admin.`);
  }
  async function remove() {
    setBusy(true);
    setSaid("");
    const result = await act("manage:remove-member", () => removeMember({ data: { ...me.seed, userId: person.userId } }), "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    onChanged(`${person.fullName} was removed from the church.`);
  }
  const sub = [levelLabel(person.level), person.offices ? `Heads ${person.offices}` : "", joinedWords(person.joinedAt)].filter(Boolean).join(" · ");
  return (
    <li className={`mg-person${open ? " is-open" : ""}`}>
      <button type="button" className="pp-menu-row" aria-expanded={open} onClick={onToggle}>
        <Face id={person.userId} name={person.fullName} imageUrl={person.imageUrl} size={44} />
        <span className="pp-menu-words">
          <span className="pp-menu-name">
            {person.fullName}
            {person.you ? <span className="pp-you"> (you)</span> : null}
          </span>
          <span className="pp-menu-hint">{sub}</span>
        </span>
        {open ? <ChevronDown size={18} className="pp-menu-go" aria-hidden="true" /> : <ChevronRight size={18} className="pp-menu-go" aria-hidden="true" />}
      </button>
      {open ? (
        <div className="mg-detail">
          <dl className="mg-facts">
            <Fact name="Full name">{person.fullName}</Fact>
            <Fact name="Phone">
              <PhoneLine phone={person.phone} dial={dial} />
            </Fact>
            <Fact name="City">{person.city || "–"}</Fact>
            <Fact name="Email">
              <EmailLine email={person.email} />
            </Fact>
            <Fact name="Joined">{fullDate(person.joinedAt)}</Fact>
            <Fact name="Admin level">{levelLabel(person.level) || "Member"}</Fact>
          </dl>
          {lead && !person.you ? (
            <label className="pp-field">
              <span className="ui-label">Change level</span>
              <span className="mg-inline">
                <select className="ui-field" value={level} onChange={(event) => setLevel(event.target.value)}>
                  <option value="">Member (not an admin)</option>
                  {LEVELS.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <button type="button" className="ui-btn" disabled={busy || level === (person.level ?? "")} onClick={() => void saveLevel()}>
                  Save
                </button>
              </span>
              <span className="pp-hint">{level ? LEVELS.find((item) => item.key === level)?.does : "Uses Porchbook like every member."}</span>
            </label>
          ) : null}
          <Said text={said} bad />
          {confirm ? (
            <div className="of-confirm" role="alert">
              Remove {person.fullName} from the church? Their posts stay; their details go. They can ask to join again.
              <span className="tr-actions">
                <button type="button" className="ui-btn is-danger" disabled={busy} onClick={() => void remove()}>
                  Yes, remove
                </button>
                <button type="button" className="ui-btn is-quiet" onClick={() => setConfirm(false)}>
                  Keep them
                </button>
              </span>
            </div>
          ) : (
            <span className="tr-actions">
              <Link to="/people/$userId" params={{ userId: person.userId }} className="ui-btn is-quiet pp-small">
                Open profile
              </Link>
              {!person.you ? (
                <button type="button" className="ui-btn is-quiet pp-small mg-danger-text" onClick={() => setConfirm(true)}>
                  Remove
                </button>
              ) : null}
            </span>
          )}
        </div>
      ) : null}
    </li>
  );
}

export function Followers() {
  const me = useMe();
  const members = useData(me.id ? `manage:members:${me.id}` : null, () => manageMembers(), { what: "the followers" });
  const [query, setQuery] = useState("");
  return (
    <>
      <p className="pp-lead">People who follow it see its public posts. Only their public name shows here; their church details stay private.</p>
      <label className="pp-search">
        <Search size={20} aria-hidden="true" />
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search followers" aria-label="Search followers" />
      </label>
      <Loaded state={members} shapes={<CardShapes count={3} label="Opening the followers" />}>
        {(data) => {
          if (!data.ok) return <EmptyNote title="Can't show the followers">{data.error}</EmptyNote>;
          const words = query.trim().toLowerCase();
          const list = data.followers.filter((f) => !words || f.name.toLowerCase().includes(words));
          if (!list.length) return <EmptyNote title={query ? "Nobody by that name" : "No followers yet"}>{query ? "Try part of their name." : "Share its public page to grow them."}</EmptyNote>;
          return (
            <ul className="ui-card pp-list">
              {list.map((person) => (
                <li key={person.userId} className="pp-row">
                  <Face id={person.userId} name={person.name} size={40} />
                  <span className="pp-row-words">
                    <span className="pp-row-name">{person.name}</span>
                    <span className="pp-row-sub">{person.since ? `Following since ${fullDate(person.since)}` : "One of its admins"}</span>
                  </span>
                </li>
              ))}
            </ul>
          );
        }}
      </Loaded>
    </>
  );
}

/** A phone number nicely spaced, then Call (the phone's dialler) and WhatsApp. */
function PhoneLine({ phone, dial }: { phone: string | null | undefined; dial: string }) {
  if (!phone) return <>–</>;
  const shown = showPhone(phone, dial);
  const digits = phoneDigits(phone, dial);
  if (!digits) return <a href={`tel:${phone.replace(/[^\d+]/g, "")}`}>{shown}</a>;
  return (
    <span className="mg-phone">
      <a href={`tel:+${digits}`}>{shown}</a>
      <span className="tr-actions">
        <a className="ui-btn is-quiet pp-small" href={`tel:+${digits}`}>
          <Phone size={15} aria-hidden="true" /> Call
        </a>
        <a className="ui-btn is-quiet pp-small" href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer">
          <MessageCircle size={15} aria-hidden="true" /> WhatsApp
        </a>
      </span>
    </span>
  );
}

/** An email that breaks after the @ (never in the middle of a word). */
function EmailLine({ email }: { email: string | null | undefined }) {
  if (!email) return <>–</>;
  const at = email.indexOf("@");
  if (at < 0) return <>{email}</>;
  return (
    <>
      {email.slice(0, at)}
      <wbr />@{email.slice(at + 1)}
    </>
  );
}
