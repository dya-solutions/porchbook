// R7 (18 Dec 2026): the round call buttons (People, profiles, posts, Chat, the Calls page) and the
// "Do not disturb" switch, written fresh. A tap calls straight away on this phone's calls
// (lib/calls/choice.ts). Calls only show where they're switched on (VITE_CALLS_ON).
import { useState } from "react";
import { Moon, Phone, Video } from "lucide-react";
import { shown } from "@/lib/porch/on-hold";
import { callPerson } from "@/lib/calls/choice";
import { chooseQuiet, usePorch } from "@/lib/porch/presence-store";
import { playButtonSound } from "@/lib/porch/button-sound-play";
import { act } from "@/ui/act";
import { Said } from "@/ui/parts";

/** One call button in the church accent. */
export function CallButton({ userId, name, video = false, small = false }: { userId: string; name: string; video?: boolean; small?: boolean }) {
  if (!shown("calls")) return null;
  return (
    <button
      type="button"
      className={`cl-call${small ? " is-small" : ""}`}
      aria-label={video ? `Video call ${name}` : `Voice call ${name}`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        playButtonSound();
        callPerson(userId, name, video);
      }}
    >
      {video ? <Video size={small ? 16 : 20} aria-hidden="true" /> : <Phone size={small ? 16 : 20} aria-hidden="true" />}
    </button>
  );
}

/** "Do not disturb" for calls: one simple switch. Calls to you are turned away politely while it's on. */
export function DoNotDisturb() {
  const porch = usePorch();
  const on = porch.quiet || porch.status === "dnd";
  const [said, setSaid] = useState("");
  if (!shown("calls")) return null;
  const flip = async () => {
    playButtonSound();
    setSaid("");
    const result = await act("calls:do-not-disturb", () => chooseQuiet(!on), "Couldn't change Do not disturb just now. Try again.");
    if (!result.ok) setSaid(result.error);
  };
  return (
    <div className="ui-card cl-quiet">
      <div className="pp-switch-row">
        <span className="pp-menu-icon" aria-hidden="true">
          <Moon size={20} />
        </span>
        <span className="pp-menu-words">
          <span className="pp-setting-name">Do not disturb</span>
          <span className="pp-menu-hint">{on ? "Calls to you are turned away politely." : "Turn on when you can't take calls."}</span>
        </span>
        <button type="button" role="switch" aria-checked={on} aria-label="Do not disturb" className="pp-switch" onClick={() => void flip()} />
      </div>
      <Said text={said} bad />
    </div>
  );
}
