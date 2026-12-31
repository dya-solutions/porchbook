// R5 (18 Dec 2026): Your account, on my own page, written fresh. Only about me: my details, alerts,
// Light or Dark, brightness, Porchbook Lite; then Porchbook itself (invite, feedback, help, who's here,
// start a porch, Platform for its owners, refresh, keep running); then leave my church and sign out.

import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AudioLines, Bell, ChevronRight, CircleHelp, Eye, Landmark, MessageCircle, RefreshCw, Share2, UserRound, UsersRound, Handshake, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { signOut } from "@/lib/auth/client";
import { reportProblem } from "@/lib/data/problems";
import { alertPermission, enableAlerts } from "@/lib/porch/alerts";
import { playSignOutSound } from "@/lib/porch/button-sound-play";
import { setLite, useLite } from "@/lib/porch/lite";
import { setMyLookMode } from "@/lib/porch/porch-look";
import type { LookMode } from "@/lib/porch/brand";
import { BRIGHTNESS, setBrightness, useBrightness, type Brightness } from "@/frame/brightness";
import { REFRESH_EVENT } from "@/frame/nav";
import { applyLook, reloadPorchLook, usePorchLook } from "@/frame/look";
import { act } from "@/ui/act";
import { Chip, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { openFeedback } from "@/screens/tour/feedback";
import { KeepRunningSheet, inPorchApp } from "./keep-running";

export function AccountCard() {
  const me = useMe();
  const look = usePorchLook();
  const [alerts, setAlerts] = useState<NotificationPermission | "unsupported">("unsupported");
  const [alertSaid, setAlertSaid] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [keepOpen, setKeepOpen] = useState(false);
  const [leaveSaid, setLeaveSaid] = useState("");

  useEffect(() => setAlerts(alertPermission()), []);

  async function turnOnAlerts() {
    setAlertSaid("");
    const result = await act("people:alerts", () => enableAlerts(me.seed), "Alerts couldn't be turned on. Try again.");
    setAlerts(alertPermission());
    if (!result.ok) setAlertSaid(result.error);
  }

  async function leave() {
    setLeaving(true);
    setLeaveSaid("");
    playSignOutSound();
    try {
      await signOut();
    } catch (error) {
      reportProblem("people:sign-out", error);
      setLeaving(false);
      setLeaveSaid("Couldn't sign out just now. Check your connection, then try again.");
    }
  }

  return (
    <section className="pp-section pp-account" aria-label="Your account">
      <h2 className="pp-h2">Your account</h2>
      <p className="ui-label pp-group">You</p>
      <div className="ui-card pp-menu">
        <Row to="/my-details" icon={<UserRound size={20} />} name="My details" hint="Name, phone, city, username" />
        <Row to="/connections" search={{ tab: "privacy" }} icon={<ShieldCheck size={20} />} name="Privacy" hint="Who can send you connection requests" />
        {alerts === "unsupported" ? null : (
          <Row icon={<Bell size={20} />} name="Alerts" hint={alerts === "granted" ? "On" : "Off · tap to turn on"} onClick={() => void turnOnAlerts()} />
        )}
        {alertSaid ? <Said text={alertSaid} bad /> : null}
      </div>
      <div className="ui-card pp-menu pp-settings">
        <LookChoice />
        <BrightnessChoice />
        <LiteChoice />
      </div>
      <p className="ui-label pp-group">Porchbook</p>
      <div className="ui-card pp-menu">
        <Row to="/invite" icon={<Share2 size={20} />} name="Invite someone" hint="Your church's code and link" />
        <Row icon={<MessageCircle size={20} />} name="Feedback" hint="Tell your church what could be better" onClick={() => openFeedback("choose")} />
        <Row to="/faq" icon={<CircleHelp size={20} />} name="Help and FAQ" hint="Short answers about Porchbook" />
        <Row to="/people" icon={<UsersRound size={20} />} name="People" hint="Everyone in your church" />
        <Row to="/connections" icon={<Handshake size={20} />} name="Connections" hint="Members of other churches" />
        <Row to="/presence" icon={<Eye size={20} />} name="Who is on the porch" hint="Who's here now" />
        <Row to="/start" icon={<Landmark size={20} />} name="Start a porch" hint="A church or a ministry porch" />
        {look?.owner ? <Row to="/platform" icon={<Landmark size={20} />} name="Platform" hint="Approve porches, Lead admins, owner tools" /> : null}
        <Row icon={<RefreshCw size={20} />} name="Refresh Porchbook" hint="If something looks out of date" onClick={() => window.dispatchEvent(new Event(REFRESH_EVENT))} />
        {inPorchApp() ? <Row icon={<AudioLines size={20} />} name="Keep Porchbook running" hint="For alerts and calls on this phone" onClick={() => setKeepOpen(true)} /> : null}
      </div>
      <KeepRunningSheet open={keepOpen} onClose={() => setKeepOpen(false)} />
      <div className="ui-card pp-menu">
        {look?.member ? <Row to="/my-details" hash="leave" icon={<UserRound size={20} />} name="Leave this church" hint="Your posts stay; your details go" danger /> : null}
        <button type="button" className="pp-menu-row pp-signout" disabled={leaving} onClick={() => void leave()}>
          {leaving ? "Signing out…" : "Sign out"}
        </button>
        {leaveSaid ? <Said text={leaveSaid} bad /> : null}
      </div>
    </section>
  );
}

function Row({ to, hash, search, icon, name, hint, onClick, danger = false }: { to?: string; hash?: string; search?: Record<string, string>; icon: ReactNode; name: string; hint: string; onClick?: () => void; danger?: boolean }) {
  const inside = (
    <>
      <span className="pp-menu-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="pp-menu-words">
        <span className="pp-menu-name">{name}</span>
        <span className="pp-menu-hint">{hint}</span>
      </span>
      <ChevronRight size={18} className="pp-menu-go" aria-hidden="true" />
    </>
  );
  const className = `pp-menu-row${danger ? " is-danger" : ""}`;
  if (to) {
    return (
      <Link to={to as never} hash={hash} search={search as never} className={className}>
        {inside}
      </Link>
    );
  }
  return (
    <button type="button" className={className} onClick={onClick}>
      {inside}
    </button>
  );
}

/** Light or Dark: changes at once, and is saved for me on every phone. */
function LookChoice() {
  const look = usePorchLook();
  const [mode, setMode] = useState<LookMode | null>(null);
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (look) setMode((now) => now ?? look.mode ?? "light");
  }, [look]);
  if (!look) return null;
  async function choose(next: LookMode) {
    if (!look || next === mode) return;
    const was = mode;
    setMode(next);
    applyLook({ ...look, mode: next });
    const result = await act("people:look", () => setMyLookMode({ data: { mode: next } }), "Light or Dark didn't save. Try again.");
    if (!result.ok) {
      setMode(was);
      if (was) applyLook({ ...look, mode: was });
      return setSaid(result.error);
    }
    setSaid("");
    reloadPorchLook();
  }
  return (
    <div className="pp-setting" role="radiogroup" aria-label="Light or Dark">
      <span className="pp-setting-name">Look</span>
      <span className="pp-chips">
        {(["light", "dark"] as const).map((item) => (
          <Chip key={item} on={mode === item} onClick={() => void choose(item)}>
            {item === "light" ? "Light" : "Dark"}
          </Chip>
        ))}
      </span>
      <Said text={said} bad />
    </div>
  );
}

/** The screen's brightness on this phone (Full, Softer, Dimmest). */
function BrightnessChoice() {
  const level = useBrightness();
  const names: Record<Brightness, string> = { full: "Full", softer: "Softer", dimmest: "Dimmest" };
  return (
    <div className="pp-setting" role="radiogroup" aria-label="Screen brightness">
      <span className="pp-setting-name">Brightness</span>
      <span className="pp-chips">
        {(Object.keys(BRIGHTNESS) as Brightness[]).map((key) => (
          <Chip key={key} on={level === key} onClick={() => setBrightness(key)}>
            {names[key]}
          </Chip>
        ))}
      </span>
    </div>
  );
}

/** Porchbook Lite (this phone only): photos in posts wait for a tap, the devotional shows without its
 *  picture, and a closed Rhemaclip video is let go at once. Nothing else changes. */
function LiteChoice() {
  const lite = useLite();
  return (
    <div className="pp-setting pp-switch-row">
      <span className="pp-menu-words">
        <span className="pp-setting-name">Porchbook Lite</span>
        <span className="pp-menu-hint">Uses less data: photos in posts wait for a tap, and the devotional shows without its picture.</span>
      </span>
      <button type="button" role="switch" aria-checked={lite} aria-label="Porchbook Lite" className="pp-switch" onClick={() => setLite(!lite)} />
    </div>
  );
}
