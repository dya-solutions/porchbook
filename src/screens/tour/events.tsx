// R5 (18 Dec 2026): Events, written fresh. What's coming (Upcoming | Past) as a list of cards; each
// event opens its own page (/next/events/<id>), so the phone's Back always comes back here.
// Founders add an event here (name, dates, venue, gates-open time, about, a flyer picture).

import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { W } from "@/components/porch/words";
import { saveEvent, type PorchEvent } from "@/lib/porch/events";
import { act } from "@/ui/act";
import { CardShapes, Chip, EmptyNote, Loaded, Said } from "@/ui/parts";
import { Sheet } from "@/ui/sheet";
import { usePorchLook } from "@/frame/look";
import { useMe } from "@/screens/porch/porch-data";
import { freshenEvents, useEvents } from "./tour-data";

export function day(value: string, year = false) {
  if (!value) return "";
  const d = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
}
export function dates(e: PorchEvent) {
  return e.endsOn && e.endsOn !== e.startsOn ? `${day(e.startsOn)} – ${day(e.endsOn, true)}` : day(e.startsOn, true);
}
export function clock(value: string) {
  const m = value.match(/^(\d{2}):(\d{2})$/);
  if (!m) return value;
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

export function EventsScreen({ adding = false }: { adding?: boolean }) {
  const me = useMe();
  const look = usePorchLook();
  const events = useEvents(me.id);
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [add, setAdd] = useState(adding);

  return (
    <div className="pp-column tr-events">
      <h1 className="pp-h1">
        <W k="events.title">Events</W>
      </h1>
      <p className="pp-lead">{look?.kind === "ministry" ? "What's coming in our ministry." : "What's coming in our church."}</p>
      <Loaded state={events} shapes={<CardShapes count={2} label="Opening events" />}>
        {(page) => {
          const shown = page.events.filter((e) => (tab === "past" ? e.past : !e.past));
          return (
            <>
              {page.founder ? (
                <button type="button" className="ui-btn tr-add" onClick={() => setAdd(true)}>
                  <Plus size={18} aria-hidden="true" />
                  Add an event
                </button>
              ) : null}
              <div className="tr-tabs" role="tablist" aria-label="Events">
                <Chip on={tab === "upcoming"} onClick={() => setTab("upcoming")}>
                  Upcoming
                </Chip>
                <Chip on={tab === "past"} onClick={() => setTab("past")}>
                  Past
                </Chip>
              </div>
              {shown.length === 0 ? (
                <EmptyNote title={tab === "past" ? "No past events yet" : "Nothing coming up yet"}>
                  {tab === "past" ? "Events show here once they've passed." : page.founder ? "Add an event so everyone knows." : "New events will show here."}
                </EmptyNote>
              ) : (
                <ul className="tr-event-list">
                  {shown.map((event) => (
                    <li key={event.id}>
                      <EventTile event={event} />
                    </li>
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </Loaded>
      <Sheet open={add} onClose={() => setAdd(false)} title="Add an event" tag="events:add" closeLabel="Cancel">
        <EventForm event={null} onDone={() => setAdd(false)} />
      </Sheet>
    </div>
  );
}

function EventTile({ event }: { event: PorchEvent }) {
  const start = new Date(`${event.startsOn}T12:00:00Z`);
  return (
    <Link to="/next/events/$eventId" params={{ eventId: String(event.id) }} className={`ui-card tr-event${event.past ? " is-past" : ""}`}>
      {event.flyer ? (
        <img src={event.flyer} alt="" className="tr-event-art" loading="lazy" decoding="async" />
      ) : (
        <span className="tr-event-art is-date" aria-hidden="true">
          <b>{start.getUTCDate() || ""}</b>
          {Number.isNaN(start.getTime()) ? "" : start.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}
        </span>
      )}
      <span className="tr-event-words">
        <span className="tr-event-title">{event.title}</span>
        <span className="tr-event-meta">
          {dates(event)}
          {event.gates ? ` · ${clock(event.gates)}` : ""}
        </span>
        {event.venue ? <span className="tr-event-meta">{event.venue}</span> : null}
        <span className="tr-event-going">{event.past ? "Passed" : `${event.yes.toLocaleString()} going${event.mine === "yes" ? " · you too" : ""}`}</span>
      </span>
    </Link>
  );
}

/** A flyer picture, made small enough to send (1080 px at most). */
async function smallPicture(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const scale = Math.min(1, 1080 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.7, 0.55, 0.4]) {
      const out = canvas.toDataURL("image/jpeg", quality);
      if (out.length <= 680_000) return out;
    }
    return "";
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Add or edit an event. */
export function EventForm({ event, onDone }: { event: PorchEvent | null; onDone: () => void }) {
  const [title, setTitle] = useState(event?.title ?? "");
  const [startsOn, setStartsOn] = useState(event?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(event?.endsOn ?? "");
  const [venue, setVenue] = useState(event?.venue ?? "");
  const [gates, setGates] = useState(event?.gates ?? "");
  const [about, setAbout] = useState(event?.about ?? "");
  const [flyer, setFlyer] = useState(event?.flyer ?? "");
  const [flyerChanged, setFlyerChanged] = useState(false);
  // Big-event extras: off for a new event.
  const [extras, setExtras] = useState(event?.extras ?? false);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    const small = await smallPicture(file).catch(() => "");
    if (!small) return setSaid("Couldn't use that picture. Try another.");
    setFlyer(small);
    setFlyerChanged(true);
  }
  async function save() {
    setBusy(true);
    setSaid("");
    const result = await act(
      "events:save",
      () => saveEvent({ data: { id: event?.id ?? 0, title, startsOn, endsOn, venue, gates, about, flyer: flyerChanged ? flyer : "", keepFlyer: Boolean(event) && !flyerChanged, extras } }),
      "The event didn't save. Try again.",
    );
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    freshenEvents();
    onDone();
  }
  return (
    <form
      className="tr-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="pp-field">
        <span className="ui-label">Event name</span>
        <input className="ui-field" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="tr-two">
        <label className="pp-field">
          <span className="ui-label">Starts</span>
          <input className="ui-field" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
        </label>
        <label className="pp-field">
          <span className="ui-label">Ends (optional)</span>
          <input className="ui-field" type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
        </label>
      </div>
      <div className="tr-two">
        <label className="pp-field">
          <span className="ui-label">Venue</span>
          <input className="ui-field" value={venue} maxLength={100} onChange={(e) => setVenue(e.target.value)} />
        </label>
        <label className="pp-field">
          <span className="ui-label">Gates open</span>
          <input className="ui-field" type="time" value={gates} onChange={(e) => setGates(e.target.value)} />
        </label>
      </div>
      <label className="pp-field">
        <span className="ui-label">About the event</span>
        <textarea className="ui-field" rows={4} maxLength={1500} value={about} onChange={(e) => setAbout(e.target.value)} />
      </label>
      <label className="ui-btn is-quiet tr-file">
        {flyer ? "Change the flyer" : "Add a flyer (picture)"}
        <input type="file" accept="image/*" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
      </label>
      {flyer ? <img src={flyer} alt="The flyer" className="tr-flyer" /> : null}
      <div className="pp-switch-row tr-extras">
        <span className="pp-menu-words">
          <span className="pp-setting-name">Big event extras</span>
          <span className="pp-menu-hint">
            Travel & stay, Hotels & rooms and the Guest board. Turn on only for a big event people travel to, like a conference or a crusade.
          </span>
        </span>
        <button type="button" role="switch" aria-checked={extras} aria-label="Big event extras" className="pp-switch" onClick={() => setExtras(!extras)} />
      </div>
      <Said text={said} bad />
      <div className="tr-actions">
        <button type="submit" className="ui-btn" disabled={busy || !title.trim() || !startsOn}>
          {busy ? "Saving…" : event ? "Save event" : "Add event"}
        </button>
        <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
