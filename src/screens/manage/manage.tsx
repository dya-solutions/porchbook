// R6 (18 Dec 2026): Manage, written fresh on the shared data layer: everything for running a porch in
// one place. Overview · Members (Followers for a ministry) · Tour · Offices · Public page · Invite ·
// Settings · Reports · Admin team (ministry). Each admin sees only the sections their level allows: the
// server says which (lib/porch/manage.ts) and checks the level again on every action. Each section and
// setting has its own address (?s= and ?f=), so the phone's Back goes back one step.

import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Building2, Check, ChevronRight, DoorOpen, Globe, Inbox, LayoutGrid, Megaphone, Settings, Share2, ShieldCheck, UsersRound } from "lucide-react";
import { refreshData, setData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { hideSetup, manageAccess, manageOverview, manageSetup, type ManageAccess, type ManageSection, type PorchSetup, type SetupStep } from "@/lib/porch/manage";
import { sendToAll } from "@/lib/porch/api";
import { LEVELS } from "@/lib/porch/admin-levels";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { TeamMessages } from "@/screens/sign-in/acting";
import { ManageOffices } from "@/screens/offices/manage-offices";
import { InviteCard } from "./invite";
import { Followers, Members } from "./members";
import { PublicPart } from "./public-part";
import { Reports } from "./reports";
import { SettingsPart } from "./settings";
import { AdminsPanel } from "./admins";
import { TourDoors } from "./tour-doors";
import { MarketSettingsPanel } from "./market-settings";
import { MarketStat } from "./market-settings";
import { ReportsList as MarketReportsList } from "@/screens/tour/market";
import { ChurchNumbers } from "./church-numbers";

export const SECTION_NAMES: Record<ManageSection, string> = {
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
const SECTION_ICONS: Record<ManageSection, ReactNode> = {
  overview: <LayoutGrid size={18} />,
  members: <UsersRound size={18} />,
  tour: <DoorOpen size={18} />,
  offices: <Building2 size={18} />,
  public: <Globe size={18} />,
  invite: <Share2 size={18} />,
  settings: <Settings size={18} />,
  reports: <Inbox size={18} />,
  team: <ShieldCheck size={18} />,
};
const SECTION_HINTS: Record<ManageSection, (ministry: boolean) => string> = {
  overview: () => "",
  members: (ministry) => (ministry ? "Who follows it" : "Everyone, their details and admin level; let people in"),
  tour: () => "Switch doors on or off, put them in order, edit what's behind each",
  offices: () => "Create offices, choose heads and what each offers",
  public: () => "Post publicly, the description and the photo",
  invite: () => "The invite code, link and QR code",
  settings: () => "Country, accent colour, devotional, admins, branches, sounds, words, storage",
  reports: (ministry) => (ministry ? "Reported comments on its public posts" : "Complaints, feedback and reported comments"),
  team: () => "The admins and their messages to each other",
};
export const sectionName = (section: ManageSection, ministry: boolean) => (section === "members" && ministry ? "Followers" : SECTION_NAMES[section]);
const levelLabel = (level: string | null) => LEVELS.find((item) => item.key === level)?.name ?? "";

/** What this person may manage: the same answer the frame's Manage tab uses. */
export function useManageAccessData(me: string) {
  return useData(me ? "manage:access" : null, () => manageAccess(), { fresh: 5 * 60_000, what: "Manage" });
}

/** A link to a Manage section (and filter or setting). */
export function ToSection({ section, filter, children, className }: { section: ManageSection; filter?: string; children: ReactNode; className?: string }) {
  return (
    <Link to="/manage" search={{ s: section, ...(filter ? { f: filter } : {}) } as never} className={className}>
      {children}
    </Link>
  );
}

export function ManageScreen({ section: asked = "overview", filter = "" }: { section?: string; filter?: string }) {
  const me = useMe();
  const access = useManageAccessData(me.id);
  return (
    <div className="pp-column mg-page">
      <Loaded state={access} shapes={<CardShapes count={4} label="Opening Manage" />}>
        {(data) => (data.ok && data.porch ? <Dashboard access={data} asked={asked as ManageSection} filter={filter} /> : <NotForYou />)}
      </Loaded>
    </div>
  );
}

function NotForYou() {
  return (
    <>
      <h1 className="pp-h1">Manage</h1>
      <EmptyNote title="Manage is for your church's admins and office heads" action={<Link to="/" search={{ room: "all" } as never} className="ui-btn is-quiet">Back to the porch</Link>}>
        If you help run your church, ask its Lead admin to give you an admin level.
      </EmptyNote>
    </>
  );
}

function Dashboard({ access, asked, filter }: { access: ManageAccess; asked: ManageSection; filter: string }) {
  const porch = access.porch!;
  const ministry = porch.kind === "ministry";
  const section: ManageSection = access.sections.includes(asked) ? asked : access.sections[0];
  const who = access.offices.length && !access.level ? "Office head" : levelLabel(access.level);
  return (
    <>
      <div className="mg-head">
        <h1 className="pp-h1">Manage</h1>
        <p className="pp-lead mg-who">
          <span>{porch.name}</span>
          {who ? <span className="mg-level">{who}</span> : null}
        </p>
      </div>
      <nav className="mg-tabs" aria-label="Manage sections">
        {access.sections.map((item) => (
          <ToSection key={item} section={item} className={`ui-chip mg-tab${item === section ? " is-on" : ""}`}>
            <span aria-hidden="true">{SECTION_ICONS[item]}</span>
            {sectionName(item, ministry)}
          </ToSection>
        ))}
      </nav>
      <div className="mg-body" aria-label={sectionName(section, ministry)}>
        {section === "overview" ? <Overview access={access} /> : null}
        {section === "members" ? ministry ? <Followers /> : <Members access={access} filter={filter} /> : null}
        {section === "tour" ? filter === "market" ? <MarketSettingsPanel /> : <TourDoors /> : null}
        {section === "offices" ? <OfficesPart access={access} /> : null}
        {section === "public" ? <PublicPart access={access} /> : null}
        {section === "invite" ? <InviteCard inManage /> : null}
        {section === "settings" ? <SettingsPart filter={filter} access={access} /> : null}
        {section === "reports" ? (
          <>
            <Reports filter={filter} ministry={ministry} />
            {ministry ? null : <MarketReportsList inManage />}
          </>
        ) : null}
        {section === "team" ? (
          <>
            {access.level === "lead" ? <AdminsPanel /> : null}
            <TeamMessages ministryName={porch.name} />
          </>
        ) : null}
      </div>
    </>
  );
}

/* ---------------- Overview ---------------- */
function Overview({ access }: { access: ManageAccess }) {
  const ministry = access.porch?.kind === "ministry";
  const can = (section: ManageSection) => access.sections.includes(section);
  const overview = useData("manage:overview", () => manageOverview(), { live: 30_000, liveHidden: 0, what: "the numbers" });
  const data = overview.data;
  const n = (value: number | null | undefined) => (data ? String(value ?? 0) : "…");
  const lead = access.level === "lead" && !ministry && !access.acting;
  return (
    <>
      {lead ? <GetReady /> : null}
      {overview.problem && !data ? <Said text={overview.problem} bad /> : null}
      <div className="mg-stats">
        {ministry ? (
          <>
            <Stat number={n(data?.members)} label="Followers" hint="People who follow it" section={can("members") ? "members" : undefined} />
            <Stat number={n(data?.postsThisWeek)} label="Posts this week" hint="On the public porch" section="public" />
            <Stat number={n(data?.admins)} label="Admins" hint="The admin team" section="team" />
          </>
        ) : (
          <>
            {data?.members !== null ? <Stat number={n(data?.members)} label="Members" hint="In your church" section={can("members") ? "members" : undefined} /> : null}
            {data?.waiting !== null && can("members") ? <Stat number={n(data?.waiting)} label="Waiting to join" hint={data?.waiting ? "Let in or decline" : "Nobody waiting"} section="members" filter="waiting" alert={Boolean(data?.waiting)} /> : null}
            {data?.online !== null ? <Stat number={n(data?.online)} label="Online now" hint="Showing they're here" to="/presence" /> : null}
            {data?.postsThisWeek !== null ? <Stat number={n(data?.postsThisWeek)} label="Posts this week" hint="On your porch" to="/" /> : null}
            {data?.newReports !== null && can("reports") ? <Stat number={n(data?.newReports)} label="New reports" hint={data?.newReports ? "Waiting for you" : "All handled"} section="reports" alert={Boolean(data?.newReports)} /> : null}
            <MarketStat />
          </>
        )}
      </div>
      {lead ? <MessageEveryone /> : null}
      <p className="ui-label pp-group">What you can do here</p>
      <div className="ui-card pp-menu">
        {access.sections
          .filter((item) => item !== "overview")
          .map((item) => (
            <ToSection key={item} section={item} className="pp-menu-row">
              <span className="pp-menu-icon" aria-hidden="true">
                {SECTION_ICONS[item]}
              </span>
              <span className="pp-menu-words">
                <span className="pp-menu-name">{sectionName(item, ministry)}</span>
                <span className="pp-menu-hint">{SECTION_HINTS[item](ministry)}</span>
              </span>
              <ChevronRight size={18} className="pp-menu-go" aria-hidden="true" />
            </ToSection>
          ))}
      </div>
      {lead ? <ChurchNumbers /> : null}
    </>
  );
}

function Stat({ number, label, hint, section, filter, to, alert = false }: { number: string; label: string; hint: string; section?: ManageSection; filter?: string; to?: string; alert?: boolean }) {
  const body = (
    <>
      <span className={`mg-num${alert ? " is-alert" : ""}`}>{number}</span>
      <span className="pp-row-name">{label}</span>
      <span className="pp-row-sub">{hint}</span>
    </>
  );
  if (section) {
    return (
      <ToSection section={section} filter={filter} className="ui-card mg-stat">
        {body}
      </ToSection>
    );
  }
  if (to) {
    return (
      <Link to={to as never} search={(to === "/" ? { room: "all" } : undefined) as never} className="ui-card mg-stat">
        {body}
      </Link>
    );
  }
  return <div className="ui-card mg-stat">{body}</div>;
}

function MessageEveryone() {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  async function send() {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("manage:send-all", () => sendToAll({ data: { body, ...me.seed } }), "That didn't send. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setBody("");
    setOpen(false);
    setSaid({ text: "Sent to everyone in your church.", bad: false });
  }
  if (!open) {
    return (
      <div className="tr-actions">
        <button type="button" className="ui-btn" onClick={() => setOpen(true)}>
          <Megaphone size={19} aria-hidden="true" /> Message everyone
        </button>
        <Said text={said.text} bad={said.bad} />
      </div>
    );
  }
  return (
    <div className="ui-card pp-card pp-form">
      <label className="pp-field">
        <span className="ui-label">Message everyone</span>
        <span className="pp-hint">Each member gets it as a message from you, with an alert.</span>
        <textarea className="ui-field of-area" maxLength={500} value={body} onChange={(event) => setBody(event.target.value)} placeholder="A message for everyone in your church" />
      </label>
      <Said text={said.text} bad={said.bad} />
      <span className="tr-actions">
        <button type="button" className="ui-btn" disabled={busy || !body.trim()} onClick={() => void send()}>
          {busy ? "Sending…" : "Send to everyone"}
        </button>
        <button type="button" className="ui-btn is-quiet" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </span>
    </div>
  );
}

/* ---------------- "Get your porch ready" ---------------- */
const READY_STEPS: { key: SetupStep; name: string; hint: string; section: ManageSection; filter?: string }[] = [
  { key: "country", name: "Set your country", hint: "So phone numbers get the right country code", section: "settings", filter: "country" },
  { key: "accent", name: "Choose your accent colour", hint: "The colour your church's porch wears", section: "settings", filter: "accent" },
  { key: "public", name: "Write your public description and add a photo", hint: "What people see when they find your church", section: "public" },
  { key: "offices", name: "Set up your offices", hint: "Pastor, prayer, welcome: who people can write to", section: "offices" },
  { key: "tour", name: "Choose and order your Tour doors", hint: "Switch doors on or off and put them in order", section: "tour" },
  { key: "invite", name: "Invite your first members", hint: "Share your code, link or QR", section: "invite" },
];

function GetReady() {
  const me = useMe();
  const dataKey = `manage:setup:${me.id}`;
  const setup = useData(me.id ? dataKey : null, () => manageSetup(), { what: "the getting-ready steps" });
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const value = setup.data;
  if (!value?.ok || !value.show) return null;
  const needsCountry = !value.done.country;
  const steps = READY_STEPS.filter((step) => step.key !== "country" || needsCountry);
  const count = steps.filter((step) => value.done[step.key]).length;
  async function hide() {
    setBusy(true);
    setSaid("");
    const result = await act("manage:hide-setup", () => hideSetup({ data: { hidden: true } }), "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    setData<PorchSetup>(dataKey, (old) => ({ ...(old ?? value!), show: false, hidden: true }));
    void refreshData("manage:setup");
  }
  return (
    <section className="ui-card pp-card mg-ready" aria-label="Get your porch ready">
      <div className="mg-ready-head">
        <span className="pp-row-words">
          <h2 className="pp-h2 mg-ready-title">Get your porch ready</h2>
          <span className="pp-hint">
            {count} of {steps.length} done · each step ticks itself when it&apos;s done
          </span>
        </span>
        {needsCountry ? null : (
          <button type="button" className="pp-link" disabled={busy} onClick={() => void hide()}>
            Hide
          </button>
        )}
      </div>
      <Said text={said} bad />
      <div className="mg-bar" aria-hidden="true">
        <i style={{ width: `${(count / steps.length) * 100}%` }} />
      </div>
      <ol className="mg-ready-list">
        {steps.map((step, index) => {
          const done = value.done[step.key];
          return (
            <li key={step.key}>
              <ToSection section={step.section} filter={step.filter} className={`pp-menu-row mg-ready-step${done ? " is-done" : ""}`}>
                <span className="mg-tick" aria-hidden="true">
                  {done ? <Check size={16} /> : index + 1}
                </span>
                <span className="pp-menu-words">
                  <span className="pp-menu-name">{step.name}</span>
                  <span className="pp-menu-hint">{done ? "Done" : step.hint}</span>
                </span>
                <ChevronRight size={18} className="pp-menu-go" aria-hidden="true" />
              </ToSection>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/* ---------------- Offices ---------------- */
function OfficesPart({ access }: { access: ManageAccess }) {
  if (access.level === "lead") return <ManageOffices />;
  return (
    <>
      <p className="pp-lead">The offices you head. Members&apos; requests and the office&apos;s own settings are inside each one.</p>
      <div className="ui-card pp-menu">
        {access.offices.map((office) => (
          <Link key={office.key} to="/offices/$officeKey" params={{ officeKey: office.key }} search={{ member: "", room: "" } as never} className="pp-menu-row">
            <span className="pp-menu-icon" aria-hidden="true">
              <Building2 size={20} />
            </span>
            <span className="pp-menu-words">
              <span className="pp-menu-name">{office.name}</span>
              <span className="pp-menu-hint">Open your office</span>
            </span>
            <ChevronRight size={18} className="pp-menu-go" aria-hidden="true" />
          </Link>
        ))}
      </div>
    </>
  );
}
