// R5 (18 Dec 2026): Who is on the porch, written fresh (design-reference/Presence.dc.html).
// The fair rule stays: while I'm hidden, I don't see who else is here either. Who's here comes from
// the shared presence (one heartbeat on the shared clock), so it follows by itself.

import { Link } from "@tanstack/react-router";
import { Eye, EyeOff, MessageCircle } from "lucide-react";
import { useState } from "react";
import { CallLink } from "@/components/porch/bits";
import { QuietSwitch } from "@/components/porch/calls-home";
import { playButtonSound } from "@/lib/porch/button-sound-play";
import { shown as featureShown } from "@/lib/porch/on-hold";
import { choosePresence, usePorch } from "@/lib/porch/presence-store";
import { reportProblem } from "@/lib/data/problems";
import { usePorchLook } from "@/frame/look";
import { CardShapes, EmptyNote, Face, Said } from "@/ui/parts";

export function PresenceScreen() {
  const porch = usePorch();
  const look = usePorchLook();
  const [said, setSaid] = useState("");
  const visible = porch.status !== "hidden";
  const church = look?.shortName ?? "your church";

  async function flip() {
    playButtonSound();
    setSaid("");
    try {
      await choosePresence(visible ? "hidden" : "online");
    } catch (error) {
      reportProblem("people:presence", error);
      setSaid("That didn't change. Check your connection, then try again.");
    }
  }

  return (
    <div className="pp-column pp-presence">
      <h1 className="pp-h1">On the porch now</h1>
      <p className="pp-lead">
        {!porch.loaded
          ? "Looking who's here…"
          : visible
            ? `${porch.count} ${porch.count === 1 ? "member" : "members"} of ${church} ${porch.count === 1 ? "is" : "are"} here.`
            : "You're hidden, so you can't see who else is here."}
      </p>
      <div className="ui-card pp-card pp-form">
        <div className="pp-switch-row">
          <span className="pp-menu-icon" aria-hidden="true">
            {visible ? <Eye size={20} /> : <EyeOff size={20} />}
          </span>
          <span className="pp-menu-words">
            <span className="pp-setting-name">Show me on the porch</span>
            <span className="pp-menu-hint">Turn this off to be hidden. While you&apos;re hidden, you won&apos;t see who else is here either.</span>
          </span>
          <button type="button" role="switch" aria-checked={visible} aria-label="Show me on the porch" className="pp-switch" onClick={() => void flip()} />
        </div>
        <Said text={said} bad />
      </div>
      {featureShown("calls") ? <QuietSwitch /> : null}
      {!porch.loaded ? (
        <CardShapes count={3} label="Looking who's here" />
      ) : !visible ? null : porch.people.length === 0 ? (
        <EmptyNote title="Nobody else is here right now">When someone opens Porchbook, they show here.</EmptyNote>
      ) : (
        <ul className="ui-card pp-list" aria-label="On the porch now">
          {porch.people.map((person) => (
            <li key={person.userId} className="pp-row">
              <Link to="/people/$userId" params={{ userId: person.userId }} className="pp-row-link" aria-label={`${person.name}'s page`}>
                <span className="pp-face-dot">
                  <Face name={person.name} imageUrl={person.imageUrl} id={person.userId} size={44} />
                  <span className={`pp-dot is-on-face${person.idle ? " is-idle" : ""}`} aria-hidden="true" />
                </span>
                <span className="pp-row-words">
                  <span className="pp-row-name">{person.name}</span>
                  <span className="pp-row-sub">{person.dnd ? "Do not disturb" : person.idle ? "Away for a while" : "Here now"}</span>
                </span>
              </Link>
              <span className="pp-row-calls">
                <Link to="/messages/$userId" params={{ userId: person.userId }} className="pp-icon" aria-label={`Message ${person.name}`}>
                  <MessageCircle size={20} />
                </Link>
                <CallLink userId={person.userId} name={person.name} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
