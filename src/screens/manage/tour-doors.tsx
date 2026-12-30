// R6 (18 Dec 2026): Manage → Tour, written fresh: the doors members see on the Tour, in order. Switch
// a door off (nothing is deleted), move it up or down, and Edit what's behind it. Then Read → Manage books.

import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ChevronRight } from "lucide-react";
import { setTourDoors, TOUR_DOORS } from "@/lib/porch/porch-look";
import { setTourOrder } from "@/lib/porch/manage";
import { reloadPorchLook, usePorchLook } from "@/frame/look";
import { act } from "@/ui/act";
import { CardShapes, Said } from "@/ui/parts";

/** Where each door's content is changed. */
const DOOR_EDIT: Record<string, { to: string; search?: Record<string, string>; hint: string }> = {
  pray: { to: "/prayer-music", hint: "Prayer music" },
  events: { to: "/next/events", hint: "Add and change events" },
  groups: { to: "/groups", hint: "Groups and their leaders" },
  serve: { to: "/next/serve", hint: "The volunteer form and who sent it" },
  feedback: { to: "/manage", search: { s: "reports" }, hint: "Read what members sent" },
  market: { to: "/manage", search: { s: "tour", f: "market" }, hint: "The office for problems, the rules, switch on or off" },
};
const DOOR_HINTS: Record<string, string> = {
  pray: "Let the porch know you're praying",
  events: "What's coming up and who's going",
  groups: "Fellowship and study groups",
  serve: "Volunteer in a department",
  feedback: "Tell your church what could be better",
  market: "Services, things for sale, requests and jobs in your church",
};

export function TourDoors() {
  const look = usePorchLook();
  const navigate = useNavigate();
  const [off, setOff] = useState<string[] | null>(null);
  const [order, setOrder] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (!look) return;
    setOff((now) => now ?? look.tourOff ?? []);
    setOrder((now) => now ?? look.tourOrder ?? []);
  }, [look]);
  if (!off || !order) return <CardShapes count={4} label="Opening the Tour" />;
  const keys = [...order.filter((key) => TOUR_DOORS.some((door) => door.key === key)), ...TOUR_DOORS.map((door) => door.key).filter((key) => !order.includes(key))];

  async function toggle(key: string) {
    if (busy || !off) return;
    const next = off.includes(key) ? off.filter((item) => item !== key) : [...off, key];
    setBusy(true);
    setSaid("");
    const result = await act("manage:tour-door", () => setTourDoors({ data: { off: next } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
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
    setSaid("");
    const result = await act("manage:tour-order", () => setTourOrder({ data: { order: next } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) {
      setOrder(keys);
      return setSaid(result.error);
    }
    reloadPorchLook();
  }

  return (
    <>
      <p className="pp-lead">The doors members see on the Tour, in this order. Switch off the ones your church doesn&apos;t use: nothing is deleted.</p>
      <Said text={said} bad />
      <ul className="mg-doors">
        {keys.map((key, index) => {
          const door = TOUR_DOORS.find((item) => item.key === key);
          if (!door) return null;
          // Porch Market has its own settings page: it can't be on without its office.
          const market = key === "market";
          const on = market ? look?.market === true : !off.includes(key);
          const edit = DOOR_EDIT[key];
          return (
            <li key={key} className={`ui-card mg-door${on ? "" : " is-off"}`}>
              <div className="pp-switch-row mg-door-top">
                <span className="mg-arrows">
                  <button type="button" className="ui-iconbtn" aria-label={`Move ${door.name} up`} disabled={busy || index === 0} onClick={() => void move(key, -1)}>
                    <ArrowUp size={18} aria-hidden="true" />
                  </button>
                  <button type="button" className="ui-iconbtn" aria-label={`Move ${door.name} down`} disabled={busy || index === keys.length - 1} onClick={() => void move(key, 1)}>
                    <ArrowDown size={18} aria-hidden="true" />
                  </button>
                </span>
                <span className="pp-menu-words">
                  <span className="pp-setting-name">{door.name}</span>
                  <span className="pp-menu-hint">{on ? DOOR_HINTS[key] : market ? "Off: choose its office and switch it on" : "Switched off: members don't see it"}</span>
                </span>
                <button type="button" role="switch" aria-checked={on} aria-label={`${door.name} on the Tour`} className="pp-switch" disabled={busy} onClick={() => (market ? void navigate({ to: "/manage", search: { s: "tour", f: "market" } as never }) : void toggle(key))} />
              </div>
              {edit ? (
                <Link to={edit.to as never} search={(edit.search ?? {}) as never} className="pp-menu-row mg-door-edit">
                  <span className="pp-menu-words">
                    <span className="pp-menu-name">Edit</span>
                    <span className="pp-menu-hint">{edit.hint}</span>
                  </span>
                  <ChevronRight size={18} className="pp-menu-go" aria-hidden="true" />
                </Link>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="ui-label pp-group">Read</p>
      <div className="ui-card pp-menu">
        <Link to="/read-books" className="pp-menu-row">
          <span className="pp-menu-words">
            <span className="pp-menu-name">Manage books</span>
            <span className="pp-menu-hint">Add, change and order your church books</span>
          </span>
          <ChevronRight size={18} className="pp-menu-go" aria-hidden="true" />
        </Link>
      </div>
    </>
  );
}
