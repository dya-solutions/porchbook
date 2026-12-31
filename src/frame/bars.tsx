// R1 (16 Dec 2026): the top bar and the menu bar around every screen (design-reference/Main, Porch;
// BRAND.md: the olive frame; UX-RULES.md rules 1, 2, 5 and 7).

import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { PorchLook } from "@/lib/porch/porch-look";
import { Icon } from "@/ui/icons";
import { initials } from "@/ui/parts";
import { noteUse } from "@/lib/porch/activity";
import { MAIN_TABS } from "./nav";

type Me = { id: string; name: string; imageUrl: string | null };

function Count({ n }: { n: number }) {
  return n > 0 ? <span className="fr-count">{n > 9 ? "9+" : n}</span> : null;
}

/** The church's logo and name, what this screen is, the bell, and your own picture (your profile). */
export function TopBar({
  look,
  churchName,
  waiting = false,
  subtitle,
  bell,
  me,
  onSwitch,
  onBack,
}: {
  look: PorchLook | null;
  /** The church's name from your account, while its look is still loading. */
  churchName?: string;
  /** The look is still loading: show a quiet shape, never "Porchbook". */
  waiting?: boolean;
  subtitle: string;
  bell: ReactNode;
  me: Me;
  /** For people who run a ministry: the logo and picture open "Continue as". */
  onSwitch?: () => void;
  /** Every screen that isn't a main tab, and while a panel is open on a tab. */
  onBack?: () => void;
}) {
  const face = me.imageUrl ? <img src={me.imageUrl} alt="" draggable={false} /> : initials(me.name);
  return (
    <header className="fr-top">
      {onBack ? (
        <button type="button" className="fr-back" aria-label="Back" onClick={onBack}>
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
      ) : onSwitch ? (
        <button type="button" className="fr-logo" aria-label="Continue as me or as a ministry you run" onClick={onSwitch}>
          {look?.initials ?? ""}
        </button>
      ) : (
        <div className="fr-logo" aria-hidden="true">
          {look?.initials ?? ""}
        </div>
      )}
      <div className="fr-title">
        <p className="fr-church">
          {look?.shortName ?? churchName ?? (waiting ? <span className="ui-shape fr-church-wait" role="status" aria-label="Loading your church" /> : "Porchbook")}
        </p>
        {subtitle ? <p className="fr-screen-name">{subtitle}</p> : null}
      </div>
      <div className="fr-bell">{bell}</div>
      {onSwitch ? (
        <button type="button" className="fr-me" aria-label="Continue as me or as a ministry you run" onClick={onSwitch}>
          {face}
        </button>
      ) : (
        <Link to="/people/$userId" params={{ userId: me.id }} className="fr-me" aria-label="My profile">
          {face}
        </Link>
      )}
    </header>
  );
}

/** The menu bar: the five main tabs, plus Manage (admins and office heads) and Platform (the owner). */
export function MenuBar({
  pathname,
  unread,
  manage,
  waiting,
  platform,
  platformWaiting,
}: {
  pathname: string;
  unread: number;
  manage: boolean;
  waiting: number;
  platform: boolean;
  platformWaiting: number;
}) {
  const tab = (to: string, label: string, icon: string, on: boolean, count: number, search?: object) => (
    <Link key={to} to={to as never} search={search as never} aria-current={on ? "page" : undefined} className={on ? "is-on" : undefined} onClick={to === "/read" ? () => noteUse("read") : undefined}>
      <span className="fr-tab-icon">
        <Icon name={icon} />
        <Count n={count} />
      </span>
      <span>{label}</span>
    </Link>
  );
  return (
    <nav className={`fr-menu${manage && platform ? " is-crowded" : ""}`} aria-label="Main">
      {MAIN_TABS.map((item) => tab(item.to, item.label, item.icon, item.match(pathname), item.to === "/messages" ? unread : 0, item.to === "/" ? { room: "all" } : undefined))}
      {manage ? tab("/manage", "Manage", "manage", pathname === "/manage", waiting) : null}
      {platform ? tab("/platform", "Platform", "globe", pathname === "/platform", platformWaiting) : null}
    </nav>
  );
}

/** "Something new on Porchbook": a quiet note just above the menu bar. */
export function NewVersionNote({ onRefresh, onClose, words }: { onRefresh: () => void; onClose: () => void; words: ReactNode }) {
  return (
    <div className="fr-update" role="status">
      <button type="button" onClick={onRefresh}>
        {words}
      </button>
      <button type="button" aria-label="Close" onClick={onClose}>
        ✕
      </button>
    </div>
  );
}
