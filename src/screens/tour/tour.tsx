// R5 (18 Dec 2026): Tour, written fresh (design-reference/Tour.dc.html). "Everything your church
// offers, in one place": a door for each thing, in the order the church chose (Manage → Tour), without
// the doors it switched off. Pray plays and pauses right here; Events, Groups and Serve open their own
// pages (so Back works step by step); Feedback opens its panel.

import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { CalendarDays, HandHeart, HandHelping, MessageSquareText, Music, Store, UsersRound } from "lucide-react";
import { W } from "@/ui/words";
import { playButtonSound } from "@/lib/porch/button-sound-play";
import { usePorchLook } from "@/frame/look";
import { noteUse } from "@/lib/porch/activity";
import type { UseKey } from "@/lib/porch/activity-keys";
import { openFeedback } from "./feedback";
import { pressPray, usePrayerInfo, usePrayerOn } from "./prayer";

export const TOUR_DOORS = ["pray", "events", "groups", "serve", "feedback", "market"] as const;

export function TourScreen() {
  const look = usePorchLook();
  const off = new Set(look?.tourOff ?? []);
  const chosen = (look?.tourOrder ?? []).filter((key) => (TOUR_DOORS as readonly string[]).includes(key));
  // 24 Dec 2026: Porch Market shows only while it's switched on (Manage → Tour → Porch Market).
  const order = [...chosen, ...TOUR_DOORS.filter((key) => !chosen.includes(key))].filter((key) => (key === "market" ? look?.market === true : !off.has(key)));
  return (
    <div className="pp-column tr-tour">
      <h1 className="pp-h1">Tour</h1>
      <p className="pp-lead">Everything your church offers, in one place.</p>
      <div className="tr-doors">
        {order.map((key) =>
          key === "pray" ? (
            <PrayDoor key={key} />
          ) : key === "events" ? (
            <Door key={key} use="door:events" to="/next/events" icon={<CalendarDays />} name={<W k="tour.events">Events</W>} hint="What's coming up and who's going" />
          ) : key === "groups" ? (
            <Door key={key} use="door:groups" to="/groups" icon={<UsersRound />} name={<W k="tour.groups">Groups</W>} hint="Your fellowship and study groups" />
          ) : key === "serve" ? (
            <Door key={key} use="door:serve" to="/next/serve" icon={<HandHelping />} name={<W k="tour.serve">Serve</W>} hint="Volunteer in a department" />
          ) : key === "market" ? (
            <Door key={key} use="door:market" to="/market" icon={<Store />} name="Porch Market" hint="Services, things for sale, requests and jobs in your church" />
          ) : key === "feedback" ? (
            <button key={key} type="button" className="ui-card tr-door is-wide" onClick={() => (playButtonSound(), noteUse("door:feedback"), openFeedback("choose"))}>
              <Face icon={<MessageSquareText />} name={<W k="tour.feedback">Feedback</W>} hint="Tell your church what could be better" />
            </button>
          ) : null,
        )}
      </div>
    </div>
  );
}

function Face({ icon, name, hint }: { icon: ReactNode; name: ReactNode; hint: ReactNode }) {
  return (
    <>
      <span className="tr-door-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="tr-door-words">
        <span className="tr-door-name">{name}</span>
        <span className="tr-door-hint">{hint}</span>
      </span>
    </>
  );
}

/** A door to its own page. Opening it is counted (once a day per phone, numbers only). */
function Door({ to, use, icon, name, hint }: { to: string; use: UseKey; icon: ReactNode; name: ReactNode; hint: string }) {
  return (
    <Link to={to as never} className="ui-card tr-door" onClick={() => (playButtonSound(), noteUse(use))}>
      <Face icon={icon} name={name} hint={hint} />
    </Link>
  );
}

/** Pray: a tap plays (or pauses) the church's prayer music; a quick second tap starts it again. */
function PrayDoor() {
  const on = usePrayerOn();
  const admin = usePrayerInfo().admin;
  return (
    <div className={`pray-cell tr-pray${on ? " is-on" : ""}`}>
      <button type="button" className="ui-card tr-door" aria-pressed={on} onPointerDown={() => playButtonSound()} onClick={() => (noteUse("door:pray"), pressPray())}>
        <Face
          icon={<HandHeart />}
          name={on ? <W k="tour.praying">Praying</W> : <W k="tour.pray">Pray</W>}
          hint={on ? "The porch sees you're praying" : "Let the porch know you're praying"}
        />
      </button>
      {admin ? (
        <Link to="/prayer-music" className="pray-music-key tr-pray-music">
          <Music size={16} aria-hidden="true" />
          Change prayer music
        </Link>
      ) : null}
    </div>
  );
}
