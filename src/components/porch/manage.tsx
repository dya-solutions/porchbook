import { forgetShared, shared } from "@/lib/porch/shared-call";
// The Manage dashboard (9 Dec 2026): everything for running a porch in one place, in the brand look.
// Overview · Members (Followers for a ministry) · Tour · Offices · Public page · Invite · Settings ·
// Reports · Admin team (ministry). Each admin sees only the sections their level allows: the server
// says which (lib/porch/manage.ts), and every action checks the level again on the server.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { dialFor, phoneDigits, showPhone } from "@/lib/porch/phone";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { hideSetup, managePhoto, manageSetup, setPorchCountry, setPorchPhoto, type PorchSetup, type SetupStep } from "@/lib/porch/manage";
import { CountryPicker } from "@/components/porch/country-picker";
import { manageAccess, manageMembers, manageOverview, setTourOrder, type ManageAccess, type ManagedMember, type ManageOverview, type ManageSection, type Follower } from "@/lib/porch/manage";
import { addAdmin, LEVELS, removeAdmin, setAdminLevel, type Level } from "@/lib/porch/admin-levels";
import { decideJoinRequest, waitingToJoin } from "@/lib/porch/membership";
import { removeMember } from "@/lib/porch/roll";
import { handleTrouble, loadTrouble, type TroubleReport } from "@/lib/porch/trouble";
import { sendToAll } from "@/lib/porch/api";
import { setTourDoors, TOUR_DOORS } from "@/lib/porch/porch-look";
import { PHANEROO_ONLY_DOORS } from "@/lib/porch/phaneroo-only";
import { PbAvatar, PbIcon, reloadPorchLook, usePorchLook } from "@/components/porch/pb-shell";
import { PorchPublicDesk } from "@/components/porch/public-views";
import { InviteView } from "@/components/porch/invite-view";
import { OfficesList } from "@/components/porch/office-screens";
import { ManageOffices } from "@/components/porch/office-desk-view";
import { shown } from "@/lib/porch/on-hold";
import { PorchSettings } from "@/components/porch/porch-settings";
import { DevotionSetting } from "@/components/porch/devotion-setting";
import { DevotionalList } from "@/components/porch/devotionals-view";
import { AdminsPanel } from "@/components/porch/admins-panel";
import { BranchesPanel } from "@/components/porch/branches-panel";
import { ButtonSoundSetter } from "@/components/porch/button-sound";
import { MessageSoundSetter } from "@/components/porch/message-sound";
import { RhemaSetter } from "@/components/porch/rhema";
import { EditWordsButton } from "@/components/porch/words";
import { ChurchStorage } from "@/components/porch/storage-panel";
import { TeamMessages } from "@/components/porch/act-as";
import { formatWhen } from "@/lib/porch/model";
import "./manage.css";

/* ---------------- Who may manage (cached for the visit) ---------------- */
let accessMemory: ManageAccess | null = null;
let accessLoading: Promise<ManageAccess> | null = null;
const accessWatchers = new Set<(value: ManageAccess) => void>();
function loadAccess(force = false) {
  if (force) accessLoading = null;
  accessLoading ??= manageAccess()
    .then((value) => {
      accessMemory = value;
      accessWatchers.forEach((fn) => fn(value));
      return value;
    })
    .catch((error) => {
      accessLoading = null;
      throw error;
    });
  return accessLoading;
}
export function reloadManageAccess() {
  void loadAccess(true).catch(() => undefined);
}
/** What this person may manage (null until known). Used for the Manage tab too. */
export function useManageAccess(userId: string | undefined) {
  const [value, setValue] = useState<ManageAccess | null>(accessMemory);
  useEffect(() => {
    if (!userId) return;
    accessWatchers.add(setValue);
    if (accessMemory) setValue(accessMemory);
    else void loadAccess().catch(() => undefined);
    return () => {
      accessWatchers.delete(setValue);
    };
  }, [userId]);
  return value;
}

const SECTION_NAMES: Record<ManageSection, string> = {
  overview: "Overview",
  members: "Members",
  tour: "Tour",
  offices: "Offices",
  public: "Public page",
  invite: "Invite",
  settings: "Settings",
  reports: "Reports",
  team: "Admin team",
};
const SECTION_ICONS: Record<ManageSection, string> = {
  overview: "grid",
  members: "people",
  tour: "tour",
  offices: "offices",
  public: "globe",
  invite: "invite",
  settings: "gear",
  reports: "inbox",
  team: "shield",
};
const sectionName = (section: ManageSection, ministry: boolean) => (section === "members" && ministry ? "Followers" : SECTION_NAMES[section]);
const levelLabel = (level: string | null) => LEVELS.find((item) => item.key === level)?.name ?? "";

function useSeed() {
  const user = useCurrentUser();
  return { displayName: user?.displayName ?? "", email: user?.primaryEmail ?? null, imageUrl: user?.profileImageUrl ?? null };
}

/** Which section is open: ?s=members (and ?f= for a Members filter). */
function useWhere() {
  const search = useRouterState({ select: (state) => state.location.search }) as { s?: string; f?: string };
  return { section: (search.s ?? "overview") as ManageSection, filter: search.f ?? "" };
}

function SectionLink({ section, filter, children, className }: { section: ManageSection; filter?: string; children: ReactNode; className?: string }) {
  return (
    <Link to="/manage" search={{ s: section, ...(filter ? { f: filter } : {}) } as never} className={className}>
      {children}
    </Link>
  );
}

/* ---------------- The dashboard ---------------- */
export function ManageDashboard() {
  const user = useCurrentUser();
  const access = useManageAccess(user?.id);
  const { section: asked, filter } = useWhere();
  if (!access) return <div className="pb mg"><p className="pb-quiet mg-pad">Opening Manage…</p></div>;
  if (!access.ok || !access.porch) {
    return (
      <div className="pb mg">
        <div className="mg-head">
          <h1 className="pb-ttl">Manage</h1>
        </div>
        <div className="pb-card mg-empty">
          <p>Manage is for your church's admins and office heads.</p>
          <Link to="/" search={{ room: "all" } as never} className="pb-btn2" style={{ textDecoration: "none" }}>
            Back to the porch
          </Link>
        </div>
      </div>
    );
  }
  const ministry = access.porch.kind === "ministry";
  const section: ManageSection = access.sections.includes(asked) ? asked : "overview";
  const who = access.offices.length && !access.level ? "Office head" : levelLabel(access.level);
  return (
    <ChurchDial.Provider value={dialFor(access.porch.country)}>
    <div className="pb mg">
      <div className="mg-head">
        <h1 className="pb-ttl">Manage</h1>
        <p className="pb-quiet">
          {access.porch.name}
          {who ? <span className="mg-level">{who}</span> : null}
        </p>
      </div>
      <TabRow>
        {access.sections.map((item) => (
          <SectionLink key={item} section={item} className={`mg-tab${item === section ? " is-on" : ""}`}>
            <PbIcon name={SECTION_ICONS[item]} size={18} />
            {sectionName(item, ministry)}
          </SectionLink>
        ))}
      </TabRow>
      <div className="mg-body">
        {section === "overview" ? <Overview access={access} /> : null}
        {section === "members" ? (ministry ? <Followers /> : <Members access={access} filter={filter} />) : null}
        {section === "tour" ? <TourDoors /> : null}
        {section === "offices" ? <OfficesPart access={access} /> : null}
        {section === "public" ? (
          <PublicPart access={access} />
        ) : null}
        {section === "invite" ? (
          <div className="pb-card mg-card">
            <InviteView inManage />
          </div>
        ) : null}
        {section === "settings" ? <SettingsPart filter={filter} access={access} /> : null}
        {section === "reports" ? <Reports filter={filter} /> : null}
        {section === "team" ? (
          <>
            {access.level === "lead" ? <AdminsPanel compact /> : null}
            <TeamMessages ministryName={access.porch.name} />
          </>
        ) : null}
      </div>
    </div>
    </ChurchDial.Provider>
  );
}

/* ---------------- Overview ---------------- */
function Overview({ access }: { access: ManageAccess }) {
  const [data, setData] = useState<ManageOverview | null>(null);
  const ministry = access.porch?.kind === "ministry";
  const can = (section: ManageSection) => access.sections.includes(section);
  useEffect(() => {
    let cancel = false;
    const load = () =>
      shared("manageOverview", () => manageOverview())
        .then((value) => !cancel && setData(value))
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(load, 30000);
    return () => {
      cancel = true;
      window.clearInterval(timer);
    };
  }, []);
  const n = (value: number | null | undefined) => (data ? String(value ?? 0) : "…");
  return (
    <>
      {access.level === "lead" && !ministry && !access.acting ? <GetReady /> : null}
      <div className="mg-stats">
        {ministry ? (
          <>
            <StatCard number={n(data?.members)} label="Followers" hint="People who follow it" section={can("members") ? "members" : null} />
            <StatCard number={n(data?.postsThisWeek)} label="Posts this week" hint="On the public porch" section="public" />
            <StatCard number={n(data?.admins)} label="Admins" hint="The admin team" section="team" />
          </>
        ) : (
          <>
            <StatCard number={n(data?.members)} label="Members" hint="In your church" section={can("members") ? "members" : null} />
            {data?.waiting !== null && can("members") ? (
              <StatCard number={n(data?.waiting)} label="Waiting to join" hint={data?.waiting ? "Let in or decline" : "Nobody waiting"} section="members" filter="waiting" alert={Boolean(data?.waiting)} />
            ) : null}
            <StatCard number={n(data?.online)} label="Online now" hint="Showing they're here" to="/presence" />
            <StatCard number={n(data?.postsThisWeek)} label="Posts this week" hint="On your porch" to="/" />
            {data?.newReports !== null && can("reports") ? (
              <StatCard number={n(data?.newReports)} label="New reports" hint={data?.newReports ? "Waiting for you" : "All handled"} section="reports" alert={Boolean(data?.newReports)} />
            ) : null}
          </>
        )}
      </div>
      {access.level === "lead" && !ministry && !access.acting ? <MessageEveryone /> : null}
      <p className="ofc-sec mg-sec">What you can do here</p>
      <div className="pb-card mg-list">
        {access.sections
          .filter((item) => item !== "overview")
          .map((item) => (
            <SectionLink key={item} section={item} className="mg-row">
              <span className="mg-row-icon">
                <PbIcon name={SECTION_ICONS[item]} size={20} />
              </span>
              <span className="mg-row-words">
                <b>{sectionName(item, ministry)}</b>
                <small>{SECTION_HINTS[item](ministry)}</small>
              </span>
              <span className="mg-chev" aria-hidden="true">›</span>
            </SectionLink>
          ))}
      </div>
    </>
  );
}
const SECTION_HINTS: Record<ManageSection, (ministry: boolean) => string> = {
  overview: () => "",
  members: (ministry) => (ministry ? "Who follows it" : "Everyone, their details and admin level; let people in"),
  tour: () => "Switch doors on or off, put them in order, edit what's behind each",
  offices: () => "Create offices, choose heads and what each offers",
  public: () => "Post publicly, the description and the public posts",
  invite: () => "The invite code, link and QR code",
  settings: () => "Accent colour, devotional, branches, admins, sounds, words",
  reports: () => "Complaints and feedback from members",
  team: () => "The admins and their messages to each other",
};

function StatCard({ number, label, hint, section, filter, to, alert = false }: { number: string; label: string; hint: string; section?: ManageSection | null; filter?: string; to?: string; alert?: boolean }) {
  const body = (
    <>
      <span className={`mg-num${alert ? " is-alert" : ""}`}>{number}</span>
      <span className="mg-stat-label">{label}</span>
      <span className="mg-stat-hint">{hint}</span>
    </>
  );
  if (section) {
    return (
      <SectionLink section={section} filter={filter} className="pb-card mg-stat">
        {body}
      </SectionLink>
    );
  }
  if (to) {
    return (
      <Link to={to} search={to === "/" ? ({ room: "all" } as never) : undefined} className="pb-card mg-stat">
        {body}
      </Link>
    );
  }
  return <div className="pb-card mg-stat">{body}</div>;
}

function MessageEveryone() {
  const seed = useSeed();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    setNote("");
    const result = await sendToAll({ data: { body, ...seed } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) {
      setNote(result?.error ?? "That didn't send. Try again.");
      return;
    }
    setBody("");
    setOpen(false);
    setNote("Sent to everyone in your church.");
  }
  if (!open) {
    return (
      <div className="mg-actions">
        <button type="button" className="pb-btn" onClick={() => setOpen(true)}>
          <PbIcon name="megaphone" size={20} /> Message everyone
        </button>
        {note ? <p className="pb-quiet mg-note" role="status">{note}</p> : null}
      </div>
    );
  }
  return (
    <div className="pb-card mg-card">
      <label className="ofc-lbl" htmlFor="mg-all">Message everyone</label>
      <p className="pb-quiet mg-small">Each member gets it as a message from you, with an alert.</p>
      <textarea id="mg-all" className="ofc-input" rows={4} maxLength={500} value={body} onChange={(event) => setBody(event.target.value)} placeholder="A message for everyone in your church" />
      {note ? <p className="text-danger mg-small">{note}</p> : null}
      <div className="ofc-admin">
        <button type="button" className="pb-btn" disabled={busy || !body.trim()} onClick={() => void send()}>
          {busy ? "Sending…" : "Send to everyone"}
        </button>
        <button type="button" className="pb-btn2" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/* ---------------- Members ---------------- */
type Waiting = Extract<Awaited<ReturnType<typeof waitingToJoin>>, { ok: true }>["people"][number];

const joinedWords = (iso: string) => {
  const date = new Date(iso);
  const days = Math.floor((new Date(new Date().toDateString()).getTime() - new Date(date.toDateString()).getTime()) / 86400000);
  if (days <= 0) return "Joined today";
  if (days === 1) return "Joined yesterday";
  return `Joined ${date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
};
const fullDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

function Members({ access, filter }: { access: ManageAccess; filter: string }) {
  const navigate = useNavigate();
  const [members, setMembers] = useState<ManagedMember[] | null>(null);
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState("");
  const [note, setNote] = useState("");
  const lead = access.level === "lead";
  const load = useCallback(() => {
    manageMembers()
      .then((result) => (result.ok ? setMembers(result.members) : setError(result.error)))
      .catch(() => setError("Couldn't open the members. Try again."));
    waitingToJoin()
      .then((result) => setWaiting(result.ok ? result.people : []))
      .catch(() => undefined);
  }, []);
  useEffect(() => load(), [load]);

  const chosen = filter === "admins" || filter === "new" || filter === "waiting" ? filter : "all";
  const setFilter = (value: string) => void navigate({ to: "/manage", search: { s: "members", ...(value === "all" ? {} : { f: value }) } as never, replace: true });
  const monthAgo = Date.now() - 30 * 86400000;
  const list = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (members ?? [])
      .filter((m) => chosen !== "admins" || m.level)
      .filter((m) => chosen !== "new" || new Date(m.joinedAt).getTime() >= monthAgo)
      .filter((m) => words.every((word) => `${m.fullName} ${m.name} ${m.city} ${m.phone}`.toLowerCase().includes(word)));
  }, [members, query, chosen, monthAgo]);
  const counts = {
    all: members?.length ?? 0,
    admins: (members ?? []).filter((m) => m.level).length,
    new: (members ?? []).filter((m) => new Date(m.joinedAt).getTime() >= monthAgo).length,
    waiting: waiting.length,
  };

  async function decide(person: Waiting, letIn: boolean) {
    setNote("");
    const result = await decideJoinRequest({ data: { id: person.id, letIn } }).catch(() => null);
    if (!result?.ok) {
      setNote(result?.error ?? "That didn't go through.");
      return;
    }
    setNote(letIn ? `${person.fullName} is in. Welcome them on the porch!` : `${person.fullName}'s request was declined.`);
    reloadManageAccess();
    load();
  }

  if (error) return <p className="pb-quiet mg-pad">{error}</p>;
  return (
    <>
      <div className="mg-chips" role="tablist" aria-label="Show">
        {(
          [
            ["all", "All"],
            ["admins", "Admins"],
            ["new", "New this month"],
            ["waiting", "Waiting"],
          ] as const
        ).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={chosen === key} className={`pb-chip${chosen === key ? " is-on" : ""}${key === "waiting" && counts.waiting ? " has-count" : ""}`} onClick={() => setFilter(key)}>
            {label} <span className="mg-chip-n">{counts[key]}</span>
          </button>
        ))}
      </div>
      {note ? <p className="mg-note" role="status">{note}</p> : null}
      {chosen === "waiting" ? (
        <>
          <p className="pb-quiet mg-small mg-pad">Nobody joins your church without an admin letting them in. Check that you know the person.</p>
          {waiting.length === 0 ? <div className="pb-card mg-empty"><p>Nobody is waiting to join.</p></div> : null}
          {waiting.map((person) => (
            <div key={person.id} className="pb-card mg-card mg-wait">
              <div className="mg-person-top">
                <PbAvatar id={person.userId} name={person.fullName} size={44} />
                <span className="mg-row-words">
                  <b>{person.fullName}</b>
                  <small>Asked {formatWhen(person.since)}</small>
                </span>
              </div>
              <dl className="mg-facts">
                <div><dt>Phone</dt><dd><PhoneLine phone={person.phone} /></dd></div>
                <div><dt>City</dt><dd>{person.city || "–"}</dd></div>
                <div><dt>Email</dt><dd className="mg-email"><EmailLine email={person.email} /></dd></div>
              </dl>
              <div className="ofc-admin">
                <button type="button" className="pb-btn" onClick={() => void decide(person, true)}>Let in</button>
                <button type="button" className="pb-btn2" onClick={() => void decide(person, false)}>Decline</button>
              </div>
            </div>
          ))}
        </>
      ) : (
        <>
          <label className="pb-search mg-search">
            <span className="pb-search-icon"><PbIcon name="search" size={20} /></span>
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by name, city or phone" aria-label="Search members" />
          </label>
          {members === null ? <p className="pb-quiet mg-pad">Loading the members…</p> : null}
          {members && list.length === 0 ? <div className="pb-card mg-empty"><p>{query ? "Nobody by that name." : "Nobody here yet."}</p></div> : null}
          {list.length ? (
            <ul className="pb-card mg-list mg-people">
              {list.map((person) => (
                <MemberRow
                  key={person.userId}
                  person={person}
                  open={open === person.userId}
                  lead={lead}
                  onToggle={() => setOpen((current) => (current === person.userId ? "" : person.userId))}
                  onChanged={(message) => {
                    setNote(message);
                    setOpen("");
                    load();
                  }}
                />
              ))}
            </ul>
          ) : null}
        </>
      )}
    </>
  );
}

function MemberRow({ person, open, lead, onToggle, onChanged }: { person: ManagedMember; open: boolean; lead: boolean; onToggle: () => void; onChanged: (message: string) => void }) {
  const seed = useSeed();
  const [level, setLevel] = useState<string>(person.level ?? "");
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setLevel(person.level ?? "");
    setConfirm(false);
    setError("");
  }, [person.level, open]);
  async function saveLevel() {
    setBusy(true);
    setError("");
    const result = !level
      ? await removeAdmin({ data: { userId: person.userId } }).catch(() => null)
      : person.level
        ? await setAdminLevel({ data: { userId: person.userId, level: level as Level } }).catch(() => null)
        : await addAdmin({ data: { userId: person.userId, level } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) {
      setError(result?.error ?? "That didn't go through.");
      return;
    }
    onChanged(level ? `${person.fullName} is now ${levelLabel(level)}.` : `${person.fullName} is no longer an admin.`);
  }
  async function remove() {
    setBusy(true);
    setError("");
    const result = await removeMember({ data: { ...seed, userId: person.userId } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) {
      setError(result?.error ?? "That didn't go through.");
      return;
    }
    onChanged(`${person.fullName} was removed from the church.`);
  }
  const sub = [levelLabel(person.level), person.offices ? `Heads ${person.offices}` : "", joinedWords(person.joinedAt)].filter(Boolean).join(" · ");
  return (
    <li className={`mg-person${open ? " is-open" : ""}`}>
      <button type="button" className="mg-row" aria-expanded={open} onClick={onToggle}>
        <PbAvatar id={person.userId} name={person.fullName} imageUrl={person.imageUrl} size={44} />
        <span className="mg-row-words">
          <b>
            {person.fullName}
            {person.you ? <span className="pb-quiet"> (you)</span> : null}
          </b>
          <small>{sub}</small>
        </span>
        <span className="mg-chev" aria-hidden="true">{open ? "⌃" : "›"}</span>
      </button>
      {open ? (
        <div className="mg-detail">
          <dl className="mg-facts">
            <div><dt>Full name</dt><dd>{person.fullName}</dd></div>
            <div><dt>Phone</dt><dd><PhoneLine phone={person.phone} /></dd></div>
            <div><dt>City</dt><dd>{person.city || "–"}</dd></div>
            <div><dt>Email</dt><dd className="mg-email"><EmailLine email={person.email} /></dd></div>
            <div><dt>Joined</dt><dd>{fullDate(person.joinedAt)}</dd></div>
            <div><dt>Admin level</dt><dd>{levelLabel(person.level) || "Member"}</dd></div>
          </dl>
          {lead && !person.you ? (
            <div className="mg-level-pick">
              <label className="ofc-lbl" htmlFor={`lv-${person.userId}`}>Change level</label>
              <div className="mg-inline">
                <select id={`lv-${person.userId}`} className="ofc-input" value={level} onChange={(event) => setLevel(event.target.value)}>
                  <option value="">Member (not an admin)</option>
                  {LEVELS.map((item) => (
                    <option key={item.key} value={item.key}>{item.name}</option>
                  ))}
                </select>
                <button type="button" className="pb-btn" disabled={busy || level === (person.level ?? "")} onClick={() => void saveLevel()}>
                  Save
                </button>
              </div>
              <p className="pb-quiet mg-small">{level ? LEVELS.find((item) => item.key === level)?.does : "Uses Porchbook like every member."}</p>
            </div>
          ) : null}
          {error ? <p className="text-danger mg-small">{error}</p> : null}
          <div className="ofc-admin">
            <Link to="/people/$userId" params={{ userId: person.userId }} className="pb-btn2" style={{ textDecoration: "none" }}>
              Open profile
            </Link>
            {!person.you ? (
              confirm ? null : (
                <button type="button" className="pb-btn2 mg-danger" onClick={() => setConfirm(true)}>
                  Remove
                </button>
              )
            ) : null}
          </div>
          {confirm ? (
            <div className="mg-confirm">
              <p>Remove {person.fullName} from the church? Their posts stay; their details go. They can ask to join again.</p>
              <div className="ofc-admin">
                <button type="button" className="pb-btn mg-danger-fill" disabled={busy} onClick={() => void remove()}>Yes, remove</button>
                <button type="button" className="pb-btn2" onClick={() => setConfirm(false)}>Keep them</button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function Followers() {
  const [list, setList] = useState<Follower[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    manageMembers()
      .then((result) => (result.ok ? setList(result.followers) : setError(result.error)))
      .catch(() => setError("Couldn't open the followers."));
  }, []);
  if (error) return <p className="pb-quiet mg-pad">{error}</p>;
  const words = query.trim().toLowerCase();
  const shownList = (list ?? []).filter((f) => !words || f.name.toLowerCase().includes(words));
  return (
    <>
      <p className="pb-quiet mg-small mg-pad">People who follow it see its public posts. Only their public name shows here; their church details stay private.</p>
      <label className="pb-search mg-search">
        <span className="pb-search-icon"><PbIcon name="search" size={20} /></span>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search followers" aria-label="Search followers" />
      </label>
      {list && shownList.length === 0 ? <div className="pb-card mg-empty"><p>{query ? "Nobody by that name." : "No followers yet. Share its public page to grow them."}</p></div> : null}
      {shownList.length ? (
        <ul className="pb-card mg-list mg-people">
          {shownList.map((person) => (
            <li key={person.userId} className="mg-row">
              <PbAvatar id={person.userId} name={person.name} size={40} />
              <span className="mg-row-words">
                <b>{person.name}</b>
                <small>{person.since ? `Following since ${fullDate(person.since)}` : "One of its admins"}</small>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/* ---------------- Tour ---------------- */
/** Where each door's content is changed. */
const DOOR_EDIT: Record<string, { to: string; search?: Record<string, string>; hint: string }> = {
  // 11 Dec 2026: the Pray door's Edit opens the Prayer music page (the same page as the door's own button).
  pray: { to: "/prayer-music", hint: "Prayer music" },
  my20: { to: "/next", search: { door: "twenty" }, hint: "The 20 list" },
  events: { to: "/next", search: { door: "events" }, hint: "Add and change events" },
  groups: { to: "/groups", hint: "Groups and their leaders" },
  serve: { to: "/next", search: { door: "serve" }, hint: "Departments and volunteers" },
  transport: { to: "/next", search: { door: "transport" }, hint: "Buses, stops and rides" },
  feedback: { to: "/manage", search: { s: "reports" }, hint: "Read what members sent" },
};
const DOOR_HINTS: Record<string, string> = {
  pray: "Let the porch know you're praying",
  my20: "The 20 people each member is reaching",
  events: "What's coming up and who's going",
  groups: "Fellowship and study groups",
  serve: "Volunteer in a department",
  transport: "Rides to church",
  feedback: "Tell your church what could be better",
};

function TourDoors() {
  const look = usePorchLook();
  const [off, setOff] = useState<string[] | null>(null);
  const [order, setOrder] = useState<string[] | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!look) return;
    setOff((current) => current ?? look.tourOff ?? []);
    setOrder((current) => current ?? look.tourOrder ?? []);
  }, [look]);
  if (!look || !off || !order) return <p className="pb-quiet mg-pad">Opening the Tour…</p>;
  // Phaneroo-only doors show for Phaneroo only.
  const doors = TOUR_DOORS.filter((door) => look.phaneroo || !(PHANEROO_ONLY_DOORS as readonly string[]).includes(door.key));
  const keys = [...order.filter((key) => doors.some((door) => door.key === key)), ...doors.map((door) => door.key).filter((key) => !order.includes(key))];

  async function toggle(key: string) {
    if (busy || !off) return;
    const next = off.includes(key) ? off.filter((item) => item !== key) : [...off, key];
    setBusy(true);
    setNote("");
    const result = await setTourDoors({ data: { off: next } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) {
      setNote(result?.error ?? "That didn't go through.");
      return;
    }
    setOff(next);
    reloadPorchLook();
  }
  async function move(key: string, by: number) {
    const at = keys.indexOf(key);
    const to = at + by;
    if (busy || to < 0 || to >= keys.length) return;
    const next = [...keys];
    next.splice(at, 1);
    next.splice(to, 0, key);
    setOrder(next);
    setBusy(true);
    setNote("");
    const result = await setTourOrder({ data: { order: next } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) {
      setOrder(keys);
      setNote(result?.error ?? "That didn't go through.");
      return;
    }
    reloadPorchLook();
  }

  return (
    <>
      <p className="pb-quiet mg-small mg-pad">The doors members see on the Tour, in this order. Switch off the ones your church doesn't use: nothing is deleted.</p>
      <ul className="mg-doors">
        {keys.map((key, index) => {
          const door = doors.find((item) => item.key === key);
          if (!door) return null;
          const on = !off.includes(key);
          const edit = DOOR_EDIT[key];
          return (
            <li key={key} className={`pb-card mg-door${on ? "" : " is-off"}`}>
              <div className="mg-door-top">
                <span className="mg-door-order">
                  <button type="button" className="mg-arrow" aria-label={`Move ${door.name} up`} disabled={busy || index === 0} onClick={() => void move(key, -1)}>
                    <PbIcon name="up" size={18} />
                  </button>
                  <button type="button" className="mg-arrow" aria-label={`Move ${door.name} down`} disabled={busy || index === keys.length - 1} onClick={() => void move(key, 1)}>
                    <PbIcon name="down" size={18} />
                  </button>
                </span>
                <span className="mg-row-words">
                  <b>{door.name}</b>
                  <small>{on ? DOOR_HINTS[key] : "Switched off: members don't see it"}</small>
                </span>
                <button type="button" role="switch" aria-checked={on} aria-label={`${door.name} on the Tour`} className="pb-switch" disabled={busy} onClick={() => void toggle(key)} />
              </div>
              {edit ? (
                <Link to={edit.to} search={(edit.search ?? {}) as never} className="mg-door-edit">
                  <span>Edit</span>
                  <small>{edit.hint}</small>
                  <span aria-hidden="true">›</span>
                </Link>
              ) : null}
            </li>
          );
        })}
      </ul>
      {note ? <p className="mg-note" role="status">{note}</p> : null}
      {/* 11 Dec 2026: the church's books (Read → Church books) are managed on their own page. */}
      <p className="ofc-sec">Read</p>
      <div className="pb-card mg-door">
        <Link to="/read-books" className="mg-door-edit">
          <span>Manage books</span>
          <small>Add, change and order your church books</small>
          <span aria-hidden="true">›</span>
        </Link>
      </div>
    </>
  );
}

/* ---------------- Offices ---------------- */
function OfficesPart({ access }: { access: ManageAccess }) {
  // 12 Dec 2026 (Part B): the new Manage → Offices (templates, teams, open requests at a glance).
  if (access.level === "lead") return shown("oldOffices") ? <OfficesList inManage /> : <ManageOffices />;
  return (
    <>
      <p className="pb-quiet mg-small mg-pad">The offices you head. Members' requests, announcements and the office's own settings are inside each one.</p>
      <div className="pb-card mg-list">
        {access.offices.map((office) => (
          <Link key={office.key} to="/offices/$officeKey" params={{ officeKey: office.key }} search={{ member: "", room: "" } as never} className="mg-row">
            <span className="mg-row-icon"><PbIcon name="offices" size={20} /></span>
            <span className="mg-row-words">
              <b>{office.name}</b>
              <small>Open your office</small>
            </span>
            <span className="mg-chev" aria-hidden="true">›</span>
          </Link>
        ))}
      </div>
    </>
  );
}

/* ---------------- Public page ---------------- */
function PublicPart({ access }: { access: ManageAccess }) {
  const porch = access.porch!;
  const [description, setDescription] = useState(porch.description);
  return (
    <>
      <p className="pb-quiet mg-small mg-pad">
        What everyone sees on {porch.name}'s public page, and posts for its followers. {porch.kind === "church" ? "Nothing private from inside the church is shown there." : ""}
      </p>
      <p className="ofc-sec mg-sec">Photo</p>
      <PorchPhoto />
      <p className="ofc-sec mg-sec">Description and posts</p>
      <PorchPublicDesk
        porchId={porch.id}
        porchName={porch.name}
        approved={porch.status === "approved"}
        description={description}
        country={porch.country}
        onDescription={(value) => {
          setDescription(value);
          reloadManageAccess();
        }}
        direct
      />
    </>
  );
}

/* ---------------- Small parts (9 Dec 2026 polish) ---------------- */
/** The section tabs: one row that scrolls sideways, with a fade at the edge while there's more. */
function TabRow({ children }: { children: ReactNode }) {
  const [more, setMore] = useState({ left: false, right: false });
  const look = (el: HTMLElement | null) => {
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setMore((was) => (was.left === left && was.right === right ? was : { left, right }));
  };
  return (
    <div className={`mg-tabs-wrap${more.left ? " more-left" : ""}${more.right ? " more-right" : ""}`}>
      <nav
        className="mg-tabs"
        aria-label="Manage sections"
        ref={(el) => {
          if (el) window.requestAnimationFrame(() => look(el));
        }}
        onScroll={(event) => look(event.currentTarget)}
      >
        {children}
      </nav>
    </div>
  );
}

/** The church's country code ("+256"): numbers saved without a code take it. */
const ChurchDial = createContext("");

/** A member's phone, nicely spaced, then Call (the phone's dialler) and WhatsApp. */
function PhoneLine({ phone }: { phone: string | null | undefined }) {
  const dial = useContext(ChurchDial);
  if (!phone) return <>–</>;
  const shown = showPhone(phone, dial);
  const digits = phoneDigits(phone, dial);
  if (!digits) return <a href={`tel:${phone.replace(/[^d+]/g, "")}`}>{shown}</a>;
  return (
    <span className="mg-phone">
      <a href={`tel:+${digits}`}>{shown}</a>
      <span className="mg-phone-btns">
        <a className="mg-mini" href={`tel:+${digits}`}>
          <PbIcon name="phone" size={15} />
          Call
        </a>
        <a className="mg-mini" href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer">
          <PbIcon name="chat" size={15} />
          WhatsApp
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

/* ---------------- "Get your porch ready" (9 Dec 2026) ---------------- */
const READY_STEPS: { key: SetupStep; name: string; hint: string; section: ManageSection; filter?: string }[] = [
  { key: "country", name: "Set your country", hint: "So phone numbers get the right country code", section: "settings", filter: "country" },
  { key: "accent", name: "Choose your accent colour", hint: "The colour your church's porch wears", section: "settings", filter: "accent" },
  { key: "public", name: "Write your public description and add a photo", hint: "What people see when they find your church", section: "public" },
  { key: "offices", name: "Set up your offices", hint: "Pastor, prayer, welcome: who people can write to", section: "offices" },
  { key: "tour", name: "Choose and order your Tour doors", hint: "Switch doors on or off and put them in order", section: "tour" },
  { key: "invite", name: "Invite your first members", hint: "Share your code, link or QR", section: "invite" },
];

function GetReady() {
  const [setup, setSetup] = useState<PorchSetup | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let cancel = false;
    manageSetup()
      .then((value) => !cancel && setSetup(value))
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, []);
  if (!setup?.ok || !setup.show) return null;
  // "Set your country" is listed only for a church that has none.
  const needsCountry = !setup.done.country;
  const steps = READY_STEPS.filter((step) => step.key !== "country" || needsCountry);
  const count = steps.filter((step) => setup.done[step.key]).length;
  return (
    <section className="pb-card mg-ready" aria-label="Get your porch ready">
      <div className="mg-ready-head">
        <div>
          <h2 className="pb-ttl">Get your porch ready</h2>
          <p className="pb-quiet mg-small">
            {count} of {steps.length} done · each step ticks itself when it's done
          </p>
        </div>
        {needsCountry ? null : <button
          type="button"
          className="pb-link mg-ready-hide"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void hideSetup({ data: { hidden: true } }).then((result) => {
              setBusy(false);
              if (result.ok) setSetup({ ...setup, show: false, hidden: true });
            });
          }}
        >
          Hide
        </button>}
      </div>
      <div className="mg-ready-bar" aria-hidden="true">
        <i style={{ width: `${(count / steps.length) * 100}%` }} />
      </div>
      <ol className="mg-ready-list">
        {steps.map((step, index) => {
          const done = setup.done[step.key];
          return (
            <li key={step.key} className={done ? "is-done" : ""}>
              <SectionLink section={step.section} filter={step.filter} className="mg-ready-step">
                <span className="mg-ready-tick" aria-hidden="true">
                  {done ? <PbIcon name="check" size={16} /> : index + 1}
                </span>
                <span className="mg-row-words">
                  <b>{step.name}</b>
                  <small>{done ? "Done" : step.hint}</small>
                </span>
                <span className="mg-chev" aria-hidden="true">›</span>
              </SectionLink>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/* ---------------- The porch's photo (Public page) ---------------- */
function PorchPhoto() {
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    managePhoto()
      .then((result) => setUrl(result.photoUrl))
      .catch(() => undefined);
  }, []);
  async function choose(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setNote("");
    try {
      const picture = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = URL.createObjectURL(file);
      });
      // A wide picture (like a cover), at most 1200 pixels across, kept small for phones.
      const scale = Math.min(1, 1200 / picture.naturalWidth);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(picture.naturalWidth * scale);
      canvas.height = Math.round(picture.naturalHeight * scale);
      canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
      let quality = 0.82;
      let data = canvas.toDataURL("image/jpeg", quality);
      while (data.length > 400_000 && quality > 0.45) {
        quality -= 0.08;
        data = canvas.toDataURL("image/jpeg", quality);
      }
      const result = await setPorchPhoto({ data: { image: data.slice(data.indexOf(",") + 1) } });
      if (!result.ok) setNote(result.error);
      else {
        setUrl(result.photoUrl);
        setNote("Photo saved.");
      }
    } catch {
      setNote("That photo couldn't be opened. Try another.");
    }
    setBusy(false);
  }
  return (
    <div className="pb-card mg-photo">
      {url ? <img src={url} alt="" className="mg-photo-img" /> : <div className="mg-photo-empty"><PbIcon name="palette" size={26} /><span>No photo yet</span></div>}
      <div className="mg-photo-row">
        <label className="pb-btn2 mg-photo-btn">
          {busy ? "Saving…" : url ? "Change photo" : "Add a photo"}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void choose(file);
            }}
          />
        </label>
        {url ? (
          <button
            type="button"
            className="pb-link"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void setPorchPhoto({ data: { remove: true } }).then((result) => {
                setBusy(false);
                if (result.ok) {
                  setUrl("");
                  setNote("Photo removed.");
                } else setNote(result.error);
              });
            }}
          >
            Remove
          </button>
        ) : null}
      </div>
      {note ? <p className="pb-quiet mg-small" style={{ margin: "0 16px 12px" }}>{note}</p> : null}
    </div>
  );
}

/* ---------------- Settings ---------------- */
const SETTINGS: { key: string; name: string; hint: string; icon: string }[] = [
  { key: "country", name: "Country", hint: "Where your church is; phone numbers get its country code", icon: "globe" },
  { key: "accent", name: "Accent colour", hint: "Your church's own colour, next to Porchbook's olive", icon: "palette" },
  { key: "devotional", name: "Devotional", hint: "What members read as Today's devotional", icon: "read" },
  { key: "admins", name: "Admins", hint: "Who the admins are and what each level can do", icon: "shield" },
  { key: "branches", name: "Branches", hint: "Be a branch of a main church, or approve your branches", icon: "branch" },
  { key: "sounds", name: "Sounds", hint: "The small sounds members hear on buttons and messages", icon: "sound" },
  { key: "rhemaclip", name: "Rhemaclip", hint: "A short video clip shown at the top of the porch", icon: "play" },
  { key: "words", name: "Edit words", hint: "Change the words on headings and buttons", icon: "pen" },
  { key: "storage", name: "Storage", hint: "How much of your church's storage is used, and its biggest files", icon: "storage" },
];

function SettingsPart({ filter, access }: { filter: string; access: ManageAccess }) {
  const open = SETTINGS.find((item) => item.key === filter);
  if (!open) {
    return (
      <div className="pb-card mg-list">
        {SETTINGS.map((item) => (
          <SectionLink key={item.key} section="settings" filter={item.key} className="mg-row">
            <span className="mg-row-icon"><PbIcon name={item.icon} size={20} /></span>
            <span className="mg-row-words">
              <b>{item.name}</b>
              <small>{item.key === "country" ? access.porch?.country || "Not set yet: set it so phone numbers get the right code" : item.hint}</small>
            </span>
            <span className="mg-chev" aria-hidden="true">›</span>
          </SectionLink>
        ))}
      </div>
    );
  }
  return (
    <>
      <SectionLink section="settings" className="pb-link mg-back">
        <PbIcon name="back" size={18} /> Settings
      </SectionLink>
      <h2 className="pb-ttl mg-h2">{open.name}</h2>
      {open.key === "accent" ? <PorchSettings only="accent" /> : null}
      {open.key === "country" ? <CountrySetting saved={access.porch?.country ?? ""} /> : null}
      {open.key === "devotional" ? (
        <>
          <p className="pb-quiet mg-small mg-pad">What members read as "Today's devotional" on the Read screen.</p>
          <DevotionSetting />
          <h3 className="pb-ttl mg-h2" style={{ fontSize: 18, marginTop: 16 }}>Your devotionals</h3>
          <DevotionalList />
        </>
      ) : null}
      {open.key === "admins" ? <AdminsPanel compact /> : null}
      {open.key === "branches" ? <BranchesPanel /> : null}
      {open.key === "sounds" ? (
        <>
          <p className="pb-quiet mg-small mg-pad">Upload a short sound for each moment (for example when someone taps a button, opens Porchbook or gets a message). Members hear your church's sounds.</p>
          <div className="pb-card pb-desk">
            <ButtonSoundSetter />
            <MessageSoundSetter />
          </div>
        </>
      ) : null}
      {open.key === "rhemaclip" ? (
        <>
          <p className="pb-quiet mg-small mg-pad">Paste a YouTube link and choose the start and end. Members see the clip at the top of the porch until you change it.</p>
          <div className="pb-card pb-desk">
            <RhemaSetter />
          </div>
        </>
      ) : null}
      {open.key === "storage" ? <ChurchStorage /> : null}
      {open.key === "words" ? (
        <div className="pb-card mg-card">
          <p className="mg-small" style={{ margin: 0 }}>Turn this on, then go to any screen: the words you can change are outlined. Press and hold one to type new words. Everyone in your church sees them.</p>
          <EditWordsButton />
        </div>
      ) : null}
    </>
  );
}

/* ---------------- Settings → Country ---------------- */
function CountrySetting({ saved }: { saved: string }) {
  const [country, setCountry] = useState(saved);
  const [kept, setKept] = useState(saved);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    setNote("");
    const result = await setPorchCountry({ data: { country } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) {
      setNote(result?.error ?? "That didn't save. Try again.");
      return;
    }
    setKept(result.country);
    setNote(
      result.fixed
        ? `Saved. ${result.fixed} phone ${result.fixed === 1 ? "number" : "numbers"} saved without a code now start with ${dialFor(result.country)}.`
        : "Saved.",
    );
    reloadManageAccess();
  }
  return (
    <div className="pb-card mg-card">
      {kept ? null : (
        <p className="mg-small" style={{ margin: 0 }}>
          Your church has no country yet. Set it so new members' phone numbers start with your country's code, and numbers already saved without a code get it too.
        </p>
      )}
      <CountryPicker value={country} onChange={setCountry} label="Your church's country" />
      {note ? <p className="pb-quiet mg-small" role="status" style={{ margin: 0 }}>{note}</p> : null}
      <button type="button" className="pb-btn" disabled={busy || !country || country === kept} onClick={() => void save()}>
        {busy ? "Saving…" : "Save the country"}
      </button>
    </div>
  );
}

/* ---------------- Reports ---------------- */
const KIND_NAMES: Record<string, string> = {
  urgent: "Urgent",
  needs: "Urgent",
  unclear: "Something's unclear",
  none: "Something's unclear",
  local: "Something's missing",
  missed: "Something's missing",
  praise: "Thank you",
};

function Reports({ filter }: { filter: string }) {
  const seed = useSeed();
  const navigate = useNavigate();
  const [reports, setReports] = useState<TroubleReport[] | null>(null);
  const [error, setError] = useState("");
  const chosen = filter === "handled" || filter === "all" ? filter : "new";
  const load = useCallback(() => {
    loadTrouble({ data: { ...seed, reports: true, kind: "" } })
      .then((result) => (result.founder ? setReports(result.reports) : setError("Only Lead admins and Moderators see reports.")))
      .catch(() => setError("Couldn't open the reports."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => load(), [load]);
  if (error) return <p className="pb-quiet mg-pad">{error}</p>;
  const list = (reports ?? []).filter((r) => chosen === "all" || (chosen === "new" ? !r.handled : r.handled));
  const counts = { new: (reports ?? []).filter((r) => !r.handled).length, handled: (reports ?? []).filter((r) => r.handled).length, all: reports?.length ?? 0 };
  return (
    <>
      <p className="pb-quiet mg-small mg-pad">Complaints and feedback from members, in one inbox. Mark each one handled; you can add a line they'll read.</p>
      <div className="mg-chips" role="tablist" aria-label="Show">
        {(
          [
            ["new", "New"],
            ["handled", "Handled"],
            ["all", "All"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={chosen === key}
            className={`pb-chip${chosen === key ? " is-on" : ""}`}
            onClick={() => void navigate({ to: "/manage", search: { s: "reports", ...(key === "new" ? {} : { f: key }) } as never, replace: true })}
          >
            {label} <span className="mg-chip-n">{counts[key]}</span>
          </button>
        ))}
      </div>
      {reports === null ? <p className="pb-quiet mg-pad">Loading…</p> : null}
      {reports && list.length === 0 ? <div className="pb-card mg-empty"><p>{chosen === "new" ? "Nothing new. Everything is handled." : "Nothing here yet."}</p></div> : null}
      {list.map((report) => (
        <ReportCard key={report.id} report={report} onDone={load} />
      ))}
    </>
  );
}

function ReportCard({ report, onDone }: { report: TroubleReport; onDone: () => void }) {
  const [line, setLine] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function handle() {
    setBusy(true);
    setError("");
    const result = await handleTrouble({ data: { id: report.id, line } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) {
      setError(result?.error ?? "That didn't go through.");
      return;
    }
    onDone();
  }
  const kind = KIND_NAMES[report.kind] ?? "Feedback";
  const where = report.page.replace(/\s\/\S*$/, "").trim();
  return (
    <article className={`pb-card mg-card mg-report${report.handled ? " is-handled" : ""}`}>
      <div className="mg-report-top">
        <span className={`mg-tag${report.kind === "urgent" || report.kind === "needs" ? " is-urgent" : report.kind === "praise" ? " is-praise" : ""}`}>{kind}</span>
        <span className="pb-quiet mg-small">{formatWhen(report.createdAt)}</span>
      </div>
      <p className="mg-report-words">{report.words || report.shown || "(no words)"}</p>
      <p className="pb-quiet mg-small">
        From {report.name}
        {where ? ` · on ${where}` : ""}
      </p>
      {report.picture ? <img className="mg-report-pic" src={report.picture} alt="What they saw" /> : null}
      {report.handled ? (
        <p className="mg-small mg-handled">
          <PbIcon name="check" size={16} /> Handled{report.reply ? `: "${report.reply}"` : ""}
        </p>
      ) : (
        <>
          <input className="ofc-input" value={line} maxLength={300} onChange={(event) => setLine(event.target.value)} placeholder="A line for them (optional)" aria-label="A line for them (optional)" />
          {error ? <p className="text-danger mg-small">{error}</p> : null}
          <button type="button" className="pb-btn" disabled={busy} onClick={() => void handle()}>
            {busy ? "Saving…" : "Mark handled"}
          </button>
        </>
      )}
    </article>
  );
}

/** For the Manage tab in the bottom bar: is there something waiting (join requests, new reports)? */
export function useManageWaiting(access: ManageAccess | null) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!access?.ok || access.acting) return;
    if (!access.sections.includes("members") && !access.sections.includes("reports")) return;
    let cancel = false;
    const load = () =>
      shared("manageOverview", () => manageOverview())
        .then((value) => !cancel && setCount((value.waiting ?? 0) + (value.newReports ?? 0)))
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(load, 60000);
    return () => {
      cancel = true;
      window.clearInterval(timer);
    };
  }, [access?.ok, access?.acting, access?.sections.join(",")]);
  return count;
}
