import { DeskHome } from "@/components/porch/office-desk-view";
import { W, useWordsState } from "@/components/porch/words";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { placePart, takePart } from "@/lib/porch/place";
import { AppFrame } from "@/frame/app-frame";
import { pressPray, usePrayerInfo, usePrayerOn } from "@/components/porch/prayer";
import { fieldClass, primaryButtonClass, quietButtonClass } from "@/components/porch/bits";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { playButtonSound } from "@/lib/porch/button-sound-play";
import { ServeButton } from "@/components/porch/serve-form";
import { usePorchLook } from "@/components/porch/pb-shell";
import { DoorFace, TourTitle } from "@/components/porch/tour-door";
import { EventsHome } from "@/components/porch/events-home";
import { Fault } from "@/components/porch/trouble";
import { GroupsHome } from "@/components/porch/groups-plain";
import { TourSlot, closeTourMode, getTourMode, restoreTourMode, toggleTourMode, useTourMode, type TourMode } from "@/lib/porch/tour-mode";
import { showPhone } from "@/lib/porch/phone";

export const Route = createFileRoute("/next")({
  // 9 Dec 2026: Manage → Tour → Edit opens a door straight away (?door=events).
  validateSearch: (search: Record<string, unknown>): { door?: string } =>
    typeof search.door === "string" && /^[a-z0-9]{2,12}$/.test(search.door) ? { door: search.door } : {},
  component: NextPage,
});

const OPENABLE: Record<string, TourMode> = { events: "events", serve: "serve", groups: "groups" };

function pressClass(down: boolean) {
  return `tour-key no-sink pb-door${down ? " is-down" : ""}`;
}

function PrayButton() {
  const on = usePrayerOn();
  const admin = usePrayerInfo().admin;
  const [down, setDown] = useState(false);
  const sunk = on || down;

  // 11 Dec 2026: admins get "Change prayer music" in the Pray door itself (it opens the Prayer music page).
  return (
    <div className={`pray-cell${admin ? " has-admin" : ""}`}>
    <button
      type="button"
      className={pressClass(sunk)}
      onPointerDown={() => {
        playButtonSound();
        setDown(true);
      }}
      // 10 Dec 2026: the sound starts on the tap itself (not the touch-down): phones only let a
      // web page start a sound from a completed tap, and the background player is a real <audio>.
      onClick={() => pressPray()}
      onPointerUp={() => setDown(false)}
      onPointerLeave={() => setDown(false)}
      onPointerCancel={() => setDown(false)}
    >
      <DoorFace
        icon="pray"
        name={on ? <W k="tour.praying">Praying</W> : <W k="tour.pray">Pray</W>}
        hint={on ? "The porch sees you're praying" : "Let the porch know you're praying"}
      />
    </button>
    {admin ? (
      <Link to="/prayer-music" className="pray-music-key">
        Change prayer music
      </Link>
    ) : null}
    </div>
  );
}

function EventsDoor() {
  const open = useTourMode() === "events";
  const [down, setDown] = useState(false);
  return (
    <button
      type="button"
      aria-expanded={open}
      className={pressClass(down || open)}
      onPointerDown={() => {
        playButtonSound();
        setDown(true);
      }}
      onPointerUp={() => setDown(false)}
      onPointerLeave={() => setDown(false)}
      onPointerCancel={() => setDown(false)}
      onClick={() => toggleTourMode("events")}
    >
      <DoorFace icon="events" name={<W k="tour.events">Events</W>} hint="What's coming up and who's going" />
    </button>
  );
}

function DoorButton({ mode, label }: { mode: Extract<TourMode, "groups" | "offices">; label: string }) {
  const open = useTourMode() === mode;
  const [down, setDown] = useState(false);
  return (
    <button
      type="button"
      aria-expanded={open}
      className={pressClass(down || open)}
      onPointerDown={() => {
        playButtonSound();
        setDown(true);
      }}
      onPointerUp={() => setDown(false)}
      onPointerLeave={() => setDown(false)}
      onPointerCancel={() => setDown(false)}
      onClick={() => toggleTourMode(mode)}
    >
      {mode === "groups" ? (
        <DoorFace icon="groups" name={<W k="tour.groups">{label}</W>} hint="Your fellowship and study groups" />
      ) : (
        <DoorFace icon="offices" name={<W k="tour.offices">{label}</W>} hint="Reach the right people in your church" />
      )}
    </button>
  );
}

function FeedbackButton() {
  const open = useTourMode() === "feedback";
  const [down, setDown] = useState(false);
  return (
    <button
      type="button"
      aria-expanded={open}
      className={`${pressClass(down || open)} pb-door-wide`}
      onPointerDown={() => {
        playButtonSound();
        setDown(true);
      }}
      onPointerUp={() => setDown(false)}
      onPointerLeave={() => setDown(false)}
      onPointerCancel={() => setDown(false)}
      onClick={() => {
        if (getTourMode() === "feedback") {
          window.dispatchEvent(new CustomEvent("porch-trouble-close"));
          return;
        }
        toggleTourMode("feedback");
        window.dispatchEvent(new CustomEvent("porch-trouble"));
      }}
    >
      <DoorFace icon="feedback" name={<W k="tour.feedback">Feedback</W>} hint="Tell your church what could be better" />
    </button>
  );
}

/** The Clinic takes Feedback's place on the tour (only an admin sees it until it's launched). Feedback lives in the name menu and with the porch guy. */
function ClinicOrFeedback() {
  // The Clinic is open to everyone: it always has Feedback's place (no flash of the old key).
  // While the Clinic is on hold, Feedback has its place back.
  return <FeedbackButton />;
}




function TourHome() {
  const { user } = useCurrentUserState();
  const mode = useTourMode();
  // Doors the porch switched off in Porch settings (Stage 4c).
  const look = usePorchLook();
  const doorOff = new Set(look?.tourOff ?? []);
  const door = (key: string) => !doorOff.has(key);
  // Radio: the buttons fold away and the radio sits right under the header, all in view.
  useEffect(() => {
    if (mode === "worship") window.scrollTo({ top: 0, behavior: "smooth" });
  }, [mode]);
  useEffect(() => {
    document.body.classList.toggle("tour-open", Boolean(mode));
  }, [mode]);
  useEffect(() => {
    // Came back to Tour with Back: reopen what was open.
    restoreTourMode();
    // After Refresh: reopen the panel that was open (Radio, Events, Transport…).
    const kept = takePart<TourMode>("tour");
    if (kept && getTourMode() !== kept) toggleTourMode(kept);
    const dropTour = placePart("tour", () => getTourMode() || null);
    return () => {
      dropTour();
      document.body.classList.remove("tour-open");
      closeTourMode();
    };
  }, []);
  // 9 Dec 2026: the doors in the order the church chose in Manage → Tour (the usual order otherwise).
  const doorFor = (key: string): ReactNode => {
    if (!door(key)) return null;
    if (key === "pray") return <PrayButton />;
    if (key === "events") return <EventsDoor />;
    if (key === "groups") return <DoorButton mode="groups" label="Groups" />;
    if (key === "serve") return <ServeButton />;
    if (key === "feedback") return <ClinicOrFeedback />;
    return null;
  };
  const usual = ["pray", "events", "groups", "serve", "feedback"];
  const chosen = (look?.tourOrder ?? []).filter((key) => usual.includes(key));
  const doorOrder = [...chosen, ...usual.filter((key) => !chosen.includes(key))];

  return (
    <div className={`pb-tour tour-stage${mode ? " is-open" : ""}${mode === "worship" ? " is-radio" : ""}`}>
      <div className="tour-doors">
        {doorOrder.map((key) => (
          <Fragment key={key}>{doorFor(key)}</Fragment>
        ))}
      </div>
      <div id="tour-fill" className="tour-fill" />
      {mode === "events" ? (
        <TourSlot>
          <EventsHome />
        </TourSlot>
      ) : null}
      {mode === "groups" ? (
        <TourSlot>
          <div className="tour-sheet glass-edge w-full rounded-2xl bg-black p-4">
            <GroupsHome />
          </div>
        </TourSlot>
      ) : null}
      {mode === "offices" ? (
        <TourSlot>
          <div className="tour-sheet glass-edge w-full rounded-2xl bg-black p-4">
            <DeskHome />
          </div>
        </TourSlot>
      ) : null}
      {/* A10 (7 Dec 2026): the Android app is the original creator's; hidden until we have our own. */}
    </div>
  );
}

function NextPage() {
  const { door } = Route.useSearch();
  const navigate = useNavigate();
  useEffect(() => {
    document.body.classList.add("tour-ground");
    return () => document.body.classList.remove("tour-ground");
  }, []);
  useEffect(() => {
    if (!door) return;
    const mode = OPENABLE[door];
    // 10 Dec 2026: tidy the address first, THEN open the door (opening it adds a back step, which
    // replacing the address afterwards used to wipe out, so the door closed again at once).
    void navigate({ to: "/next", search: {}, replace: true }).then(() => {
      window.setTimeout(() => {
        if (mode && getTourMode() !== mode) toggleTourMode(mode);
      }, 60);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [door]);

  return (
    <AppFrame>
      <TourTitle />
      <TourHome />
    </AppFrame>
  );
}