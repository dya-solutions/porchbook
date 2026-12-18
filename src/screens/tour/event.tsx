// R5 (18 Dec 2026): one event's own page (/next/events/<id>), written fresh. The flyer, when and where
// (with Maps), add to calendar, share, "Are you attending?", and travel & stay for those coming from
// elsewhere. Founders edit, list hotels and rooms, and remove; the guest board team sees who's coming.
// Each of those opens in a panel with its own Back step.

import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CalendarPlus, Clock, MapPin, Share2 } from "lucide-react";
import { W, WHint, useWord } from "@/components/porch/words";
import {
  answerEvent,
  decideStay,
  dropEvent,
  dropHotel,
  dropRoom,
  dropTravel,
  guestListPdf,
  saveHotel,
  saveRoom,
  saveTravel,
  type Guest,
  type Hotel,
  type PorchEvent,
  type Room,
  type Rsvp,
} from "@/lib/porch/events";
import { setData } from "@/lib/data/store";
import { act } from "@/ui/act";
import { CardShapes, Chip, EmptyNote, Loaded, Said } from "@/ui/parts";
import { savePdf } from "@/ui/save-file";
import { shareWords } from "@/ui/share";
import { Sheet } from "@/ui/sheet";
import { useMe } from "@/screens/porch/porch-data";
import { EventForm, clock, dates, day } from "./events";
import { eventsKey, freshenEvents, useEvents, useGuestBoard, useHotels } from "./tour-data";

type Page = { events: PorchEvent[]; founder: boolean; board: boolean };
type Panel = "" | "travel" | "edit" | "hotels" | "board" | "remove";

const KIND: Record<string, string> = { single: "Single", double: "Double", shared: "Shared" };
function money(room: Room) {
  return `${room.currency} ${room.price.toLocaleString("en-US")} / ${room.per === "person" ? "person" : "night"}`;
}

export function EventScreen({ eventId }: { eventId: number }) {
  const me = useMe();
  const events = useEvents(me.id);
  return (
    <div className="pp-column tr-event-page">
      <Loaded state={events} shapes={<CardShapes count={2} label="Opening the event" />}>
        {(page) => {
          const event = page.events.find((item) => item.id === eventId);
          return event ? (
            <EventPage event={event} page={page} me={me.id} />
          ) : (
            <EmptyNote title="This event isn't here" action={<Link to="/next/events" className="ui-btn is-quiet">See all events</Link>}>
              It may have been removed.
            </EmptyNote>
          );
        }}
      </Loaded>
    </div>
  );
}

function EventPage({ event, page, me }: { event: PorchEvent; page: Page; me: string }) {
  const [panel, setPanel] = useState<Panel>("");
  const [more, setMore] = useState(false);
  const [said, setSaid] = useState("");
  const close = () => setPanel("");

  async function answer(next: Rsvp) {
    const was = event.mine;
    // Counted at once; put back if it didn't save.
    const change = (mine: Rsvp, from: Rsvp) => (old: Page | undefined): Page => ({
        ...(old ?? page),
        events: (old ?? page).events.map((item) =>
          item.id !== event.id
            ? item
            : {
                ...item,
                mine,
                yes: item.yes - (from === "yes" ? 1 : 0) + (mine === "yes" ? 1 : 0),
                maybe: item.maybe - (from === "maybe" ? 1 : 0) + (mine === "maybe" ? 1 : 0),
              },
        ),
      });
    setData<Page>(eventsKey(me), change(next, was));
    setSaid("");
    const result = await act("events:answer", () => answerEvent({ data: { eventId: event.id, answer: next } }).then(() => ({ ok: true as const })), "Your answer didn't save. Try again.");
    if (!result.ok) {
      setData<Page>(eventsKey(me), change(was, next));
      setSaid(result.error);
    }
  }

  async function share() {
    const words = `${event.title}\n${dates(event)}${event.gates ? ` · ${clock(event.gates)}` : ""}${event.venue ? `\n${event.venue}` : ""}\n${window.location.origin}/next/events/${event.id}`;
    const how = await shareWords(words, event.title);
    if (how === "copied") setSaid("Copied. Paste it in a message.");
    else if (how === "failed") setSaid("Couldn't share it from this phone.");
  }

  return (
    <article className={`ui-card tr-event-card${event.past ? " is-past" : ""}`}>
      {event.flyer ? <img src={event.flyer} alt="" className="tr-flyer" decoding="async" /> : null}
      <h1 className="pp-h1 tr-event-name">{event.title}</h1>
      <p className="tr-fact">
        <CalendarPlus size={18} aria-hidden="true" />
        {dates(event)}
      </p>
      {event.gates ? (
        <p className="tr-fact">
          <Clock size={18} aria-hidden="true" />
          Gates open {clock(event.gates)}
        </p>
      ) : null}
      {event.venue ? (
        <p className="tr-fact">
          <MapPin size={18} aria-hidden="true" />
          <span>
            {event.venue} ·{" "}
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.venue)}`} target="_blank" rel="noreferrer" className="pp-link">
              Open in Maps
            </a>
          </span>
        </p>
      ) : null}
      <div className="tr-actions">
        <button type="button" className="ui-btn is-quiet" onClick={() => addToCalendar(event)}>
          <CalendarPlus size={18} aria-hidden="true" />
          Add to calendar
        </button>
        <button type="button" className="ui-btn is-quiet" onClick={() => void share()}>
          <Share2 size={18} aria-hidden="true" />
          Share
        </button>
      </div>
      {event.about ? (
        <button type="button" className={`tr-about${more ? " is-open" : ""}`} onClick={() => setMore((open) => !open)} aria-expanded={more}>
          {event.about}
        </button>
      ) : null}
      {event.past ? (
        <p className="pp-quiet">
          <W k="events.passed">This event has passed.</W>
        </p>
      ) : (
        <section className="tr-rsvp" aria-label="Are you attending?">
          <p className="ui-label">
            <W k="events.attending">Are you attending?</W>
          </p>
          <div className="tr-chips" role="radiogroup">
            {(["yes", "maybe", "no"] as const).map((item) => (
              <Chip key={item} on={event.mine === item} onClick={() => void answer(item)}>
                {item === "yes" ? "I'm going" : item === "maybe" ? <W k="events.maybe">Maybe</W> : "Can't go"}
              </Chip>
            ))}
          </div>
          <p className="pp-quiet">{`${event.yes.toLocaleString()} going · ${event.maybe.toLocaleString()} maybe`}</p>
          {event.extras ? (
            <>
              <button type="button" className="ui-btn is-quiet pp-wide" onClick={() => setPanel("travel")}>
                {event.travel ? <W k="events.your-travel">Your travel & stay</W> : <W k="events.plan-travel">Travelling to it? Plan travel & stay</W>}
              </button>
              {event.travel ? <StayLine travel={event.travel} /> : null}
            </>
          ) : null}
        </section>
      )}
      <Said text={said} bad={!said.startsWith("Copied")} />
      {page.founder || (page.board && event.extras) ? (
        <div className="tr-tools">
          {page.founder ? (
            <>
              <button type="button" className="ui-btn is-quiet" onClick={() => setPanel("edit")}>
                Edit
              </button>
              {event.extras ? (
                <button type="button" className="ui-btn is-quiet" onClick={() => setPanel("hotels")}>
                  Hotels & rooms
                </button>
              ) : null}
            </>
          ) : null}
          {event.extras ? (
            <button type="button" className="ui-btn is-quiet" onClick={() => setPanel("board")}>
              Guest board
            </button>
          ) : null}
          {page.founder ? (
            <button type="button" className="ui-btn is-danger" onClick={() => setPanel("remove")}>
              Remove
            </button>
          ) : null}
        </div>
      ) : null}

      <Sheet open={panel === "travel"} onClose={close} title="Your travel & stay" tag={`events:${event.id}:travel`}>
        {panel === "travel" ? <TravelForm event={event} me={me} onDone={close} /> : null}
      </Sheet>
      <Sheet open={panel === "edit"} onClose={close} title="Edit the event" tag={`events:${event.id}:edit`} closeLabel="Cancel">
        {panel === "edit" ? <EventForm event={event} onDone={close} /> : null}
      </Sheet>
      <Sheet open={panel === "hotels"} onClose={close} title="Hotels & rooms" tag={`events:${event.id}:hotels`}>
        {panel === "hotels" ? <HotelManager eventId={event.id} me={me} /> : null}
      </Sheet>
      <Sheet open={panel === "board"} onClose={close} title="Guest board" tag={`events:${event.id}:board`}>
        {panel === "board" ? <GuestBoard event={event} me={me} /> : null}
      </Sheet>
      <Sheet open={panel === "remove"} onClose={close} title="Remove this event?" tag={`events:${event.id}:remove`} closeLabel="Keep it">
        {panel === "remove" ? <RemoveEvent event={event} onKeep={close} /> : null}
      </Sheet>
    </article>
  );
}

function RemoveEvent({ event, onKeep }: { event: PorchEvent; onKeep: () => void }) {
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    const result = await act("events:remove", () => dropEvent({ data: { id: event.id } }).then(() => ({ ok: true as const })), "Couldn't remove it. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    freshenEvents();
    window.history.back();
  }
  return (
    <div className="tr-form">
      <p className="pp-words">
        &quot;{event.title}&quot; goes from Events for everyone, with its answers, travel plans and rooms. This can&apos;t be undone.
      </p>
      <Said text={said} bad />
      <div className="tr-actions">
        <button type="button" className="ui-btn is-danger" disabled={busy} onClick={() => void remove()}>
          {busy ? "Removing…" : "Remove the event"}
        </button>
        <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={onKeep}>
          Keep it
        </button>
      </div>
    </div>
  );
}

function StayLine({ travel }: { travel: NonNullable<PorchEvent["travel"]> }) {
  const text =
    travel.stay === "approved" ? (
      <W k="stay.approved">✓ Your room is approved.</W>
    ) : travel.stay === "requested" ? (
      <W k="stay.requested">Your room is waiting for Hospitality to approve.</W>
    ) : travel.stay === "declined" ? (
      <W k="stay.declined">Your room wasn&apos;t approved. Choose another.</W>
    ) : travel.otherHotel ? (
      <W k="stay.other" vars={{ hotel: travel.otherHotel }}>
        {"Staying at {hotel}."}
      </W>
    ) : (
      <W k="stay.saved">Travel saved.</W>
    );
  return <p className={`tr-stay is-${travel.stay}`}>{text}</p>;
}

function TravelForm({ event, me, onDone }: { event: PorchEvent; me: string; onDone: () => void }) {
  const t = event.travel;
  const hotels = useHotels(me, event.id);
  const [origin, setOrigin] = useState<"uganda" | "abroad">(t?.origin ?? "uganda");
  const [fromPlace, setFromPlace] = useState(t?.fromPlace ?? "");
  const [arriveAt, setArriveAt] = useState(t?.arriveAt ?? "");
  const [arriveFlight, setArriveFlight] = useState(t?.arriveFlight ?? "");
  const [leaveAt, setLeaveAt] = useState(t?.leaveAt ?? "");
  const [leaveFlight, setLeaveFlight] = useState(t?.leaveFlight ?? "");
  const [pickup, setPickup] = useState(t?.pickup ?? false);
  const [party, setParty] = useState(String(t?.party ?? 1));
  const [roomId, setRoomId] = useState(t && t.stay !== "declined" ? t.roomId : 0);
  const [otherHotel, setOtherHotel] = useState(t?.otherHotel ?? "");
  const [said, setSaid] = useState({ text: "", bad: false });
  const [busy, setBusy] = useState(false);
  const hintFromAbroad = useWord("travel.from-hint-abroad", "Coming from, e.g. Nairobi, Kenya");
  const hintFromUganda = useWord("travel.from-hint-uganda", "Coming from, e.g. Mbarara");
  const hintArrive = useWord("travel.arrive-flight-hint", "Arrival flight, e.g. KQ 412");
  const hintLeave = useWord("travel.leave-flight-hint", "Departure flight");
  const hintHotel = useWord("stay.another-hint", "Name of the hotel");
  const savedRequested = useWord("travel.saved-requested", "Saved. Your room is waiting for Hospitality to approve.");
  const savedPlain = useWord("travel.saved", "Saved.");
  const datesNote = useWord("travel.dates-wrong", "There's an error in your dates entry. Please check it.");

  // Dates that can't be right: leaving before arriving, or a date already gone (when changed).
  const today = useMemo(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }, []);
  const datesWrong =
    Boolean(arriveAt && leaveAt && leaveAt <= arriveAt) ||
    Boolean(arriveAt && arriveAt !== (t?.arriveAt ?? "") && arriveAt.slice(0, 10) < today) ||
    Boolean(leaveAt && leaveAt !== (t?.leaveAt ?? "") && leaveAt.slice(0, 10) < today);

  async function save() {
    if (datesWrong) return setSaid({ text: datesNote, bad: true });
    setBusy(true);
    setSaid({ text: "", bad: false });
    const abroad = origin === "abroad";
    const result = await act(
      "events:travel",
      () =>
        saveTravel({
          data: { eventId: event.id, origin, fromPlace, arriveAt, arriveFlight: abroad ? arriveFlight : "", leaveAt, leaveFlight: abroad ? leaveFlight : "", pickup: abroad && pickup, party: Number(party) || 1, roomId, otherHotel },
        }),
      "Your travel didn't save. Try again.",
    );
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setSaid({ text: result.stay === "requested" ? savedRequested : savedPlain, bad: false });
    freshenEvents();
  }
  async function notTravelling() {
    setBusy(true);
    const result = await act("events:no-travel", () => dropTravel({ data: { eventId: event.id } }).then(() => ({ ok: true as const })), "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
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
      <p className="ui-label">
        <W k="travel.title">Your travel</W>
      </p>
      <div className="tr-chips" role="radiogroup" aria-label="Coming from">
        <Chip on={origin === "uganda"} onClick={() => setOrigin("uganda")}>
          <W k="travel.from-uganda">From Uganda</W>
        </Chip>
        <Chip on={origin === "abroad"} onClick={() => setOrigin("abroad")}>
          <W k="travel.from-abroad">From abroad</W>
        </Chip>
      </div>
      <input className="ui-field" value={fromPlace} onChange={(e) => setFromPlace(e.target.value)} maxLength={80} placeholder={origin === "abroad" ? hintFromAbroad : hintFromUganda} aria-label="Coming from" />
      <WHint k="travel.from-hint-abroad">Coming from, e.g. Nairobi, Kenya</WHint>
      <WHint k="travel.from-hint-uganda">Coming from, e.g. Mbarara</WHint>
      <label className="pp-field">
        <span className="ui-label">
          <W k="travel.arriving">Arriving</W>
        </span>
        <input className="ui-field" type="datetime-local" value={arriveAt} onChange={(e) => setArriveAt(e.target.value)} />
      </label>
      {origin === "abroad" ? <input className="ui-field" value={arriveFlight} onChange={(e) => setArriveFlight(e.target.value)} maxLength={20} placeholder={hintArrive} aria-label="Arrival flight" /> : null}
      <label className="pp-field">
        <span className="ui-label">
          <W k="travel.leaving">Leaving</W>
        </span>
        <input className="ui-field" type="datetime-local" value={leaveAt} onChange={(e) => setLeaveAt(e.target.value)} />
      </label>
      {datesWrong ? <Said text={datesNote} bad /> : null}
      {origin === "abroad" ? (
        <>
          <input className="ui-field" value={leaveFlight} onChange={(e) => setLeaveFlight(e.target.value)} maxLength={20} placeholder={hintLeave} aria-label="Departure flight" />
          <p className="ui-label">
            <W k="travel.pickup">Airport pickup (Entebbe)?</W>
          </p>
          <div className="tr-chips" role="radiogroup">
            <Chip on={pickup} onClick={() => setPickup(true)}>
              <W k="travel.pickup-yes">Yes, pick me up</W>
            </Chip>
            <Chip on={!pickup} onClick={() => setPickup(false)}>
              No
            </Chip>
          </div>
        </>
      ) : null}
      <label className="pp-field">
        <span className="ui-label">
          <W k="travel.party">People with you, counting yourself</W>
        </span>
        <input className="ui-field tr-short" value={party} onChange={(e) => setParty(e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={2} />
      </label>

      <p className="ui-label tr-gap">
        <W k="stay.title">Where you&apos;ll stay</W>
      </p>
      <Loaded state={hotels} shapes={<CardShapes count={1} label="Opening the hotels" />}>
        {(list) => (
          <>
            {list.length === 0 ? (
              <p className="pp-quiet">
                <W k="stay.none">Hospitality hasn&apos;t listed hotels yet. You can name your own below.</W>
              </p>
            ) : null}
            {list.map((hotel) => (
              <div key={hotel.id} className="tr-hotel">
                <b>{hotel.name}</b>
                {hotel.note ? <p className="pp-quiet">{hotel.note}</p> : null}
                {hotel.rooms.map((room) => {
                  const chosen = roomId === room.id;
                  const blocked = room.full && !(t?.roomId === room.id && t.stay === "approved");
                  return (
                    <div key={room.id} className="tr-room">
                      <span>{KIND[room.kind]}</span>
                      <span>{money(room)}</span>
                      {chosen ? (
                        <button type="button" className="ui-btn tr-small" onClick={() => setRoomId(0)}>
                          <W k="stay.chosen">Chosen ✓</W>
                        </button>
                      ) : blocked ? (
                        <span className="tr-full">Full</span>
                      ) : (
                        <button
                          type="button"
                          className="ui-btn is-quiet tr-small"
                          onClick={() => {
                            setRoomId(room.id);
                            setOtherHotel("");
                          }}
                        >
                          <W k="stay.choose">Choose</W>
                        </button>
                      )}
                    </div>
                  );
                })}
                {hotel.packages ? <p className="tr-packages">{hotel.packages}</p> : null}
              </div>
            ))}
          </>
        )}
      </Loaded>
      <label className="pp-field">
        <span className="ui-label">
          <W k="stay.another">Or another hotel</W>
        </span>
        <input
          className="ui-field"
          value={otherHotel}
          onChange={(e) => {
            setOtherHotel(e.target.value);
            if (e.target.value) setRoomId(0);
          }}
          maxLength={80}
          placeholder={hintHotel}
        />
      </label>
      {t ? <StayLine travel={t} /> : null}
      <Said text={said.text} bad={said.bad} />
      <div className="tr-actions">
        <button type="submit" className="ui-btn" disabled={busy || datesWrong}>
          <W k="travel.save">Save my travel & stay</W>
        </button>
        {t ? (
          <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => void notTravelling()}>
            <W k="travel.not-travelling">I&apos;m not travelling</W>
          </button>
        ) : null}
      </div>
      <p className="pp-quiet">
        <W k="travel.payment">Payment to Phaneroo Ministries&apos; account will be added once the app is approved.</W>
      </p>
    </form>
  );
}

function HotelManager({ eventId, me }: { eventId: number; me: string }) {
  const hotels = useHotels(me, eventId);
  const [name, setName] = useState("");
  const [said, setSaid] = useState("");
  async function addHotel() {
    const result = await act("events:add-hotel", () => saveHotel({ data: { eventId, name } }), "The hotel didn't save. Try again.");
    if (!result.ok) return setSaid(result.error);
    setName("");
    setSaid("");
    freshenEvents();
  }
  return (
    <div className="tr-form">
      <Loaded state={hotels} shapes={<CardShapes count={1} label="Opening the hotels" />}>
        {(list) => (
          <>
            {list.map((hotel) => (
              <HotelEditor key={`${hotel.id}:${hotel.rooms.map((r) => `${r.id}.${r.taken}.${r.available}`).join(",")}`} hotel={hotel} eventId={eventId} />
            ))}
          </>
        )}
      </Loaded>
      <div className="tr-row">
        <input className="ui-field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="New hotel's name" aria-label="New hotel's name" />
        <button type="button" className="ui-btn" disabled={!name.trim()} onClick={() => void addHotel()}>
          Add hotel
        </button>
      </div>
      <Said text={said} bad />
    </div>
  );
}

function HotelEditor({ hotel, eventId }: { hotel: Hotel; eventId: number }) {
  const [name, setName] = useState(hotel.name);
  const [note, setNote] = useState(hotel.note);
  const [packages, setPackages] = useState(hotel.packages);
  const [sure, setSure] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  async function save() {
    const result = await act("events:save-hotel", () => saveHotel({ data: { id: hotel.id, eventId, name, note, packages } }), "The hotel didn't save. Try again.");
    setSaid(result.ok ? { text: "Saved.", bad: false } : { text: result.error, bad: true });
    if (result.ok) freshenEvents();
  }
  async function remove() {
    const result = await act("events:remove-hotel", () => dropHotel({ data: { id: hotel.id } }).then(() => ({ ok: true as const })), "Couldn't remove it. Try again.");
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    freshenEvents();
  }
  return (
    <div className="ui-card tr-hotel">
      <input className="ui-field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Hotel name" aria-label="Hotel name" />
      <input className="ui-field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="A short note, e.g. 20 min to the venue" aria-label="A short note" />
      <textarea className="ui-field" rows={2} value={packages} onChange={(e) => setPackages(e.target.value)} maxLength={400} placeholder="Packages, e.g. 3 nights + breakfast + airport pickup — UGX 1,200,000" aria-label="Packages" />
      {hotel.rooms.map((room) => (
        <RoomEditor key={room.id} room={room} hotelId={hotel.id} />
      ))}
      <RoomEditor room={null} hotelId={hotel.id} />
      <Said text={said.text} bad={said.bad} />
      <div className="tr-actions">
        <button type="button" className="ui-btn is-quiet" onClick={() => void save()}>
          Save hotel
        </button>
        {sure ? (
          <>
            <button type="button" className="ui-btn is-danger" onClick={() => void remove()}>
              Yes, remove {hotel.name}
            </button>
            <button type="button" className="ui-btn is-quiet" onClick={() => setSure(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button type="button" className="ui-btn is-quiet" onClick={() => setSure(true)}>
            Remove hotel
          </button>
        )}
      </div>
    </div>
  );
}

function RoomEditor({ room, hotelId }: { room: Room | null; hotelId: number }) {
  const [kind, setKind] = useState(room?.kind ?? "single");
  const [price, setPrice] = useState(room ? String(room.price) : "");
  const [currency, setCurrency] = useState(room?.currency ?? "UGX");
  const [per, setPer] = useState(room?.per ?? "night");
  const [available, setAvailable] = useState(room ? String(room.available) : "");
  const [said, setSaid] = useState("");
  async function save() {
    const result = await act(
      "events:save-room",
      () => saveRoom({ data: { id: room?.id ?? 0, hotelId, kind, price: Number(price) || 0, currency, per, available: Number(available) || 0 } }),
      "The room didn't save. Try again.",
    );
    if (!result.ok) return setSaid(result.error);
    setSaid("");
    freshenEvents();
  }
  async function remove() {
    if (!room) return;
    const result = await act("events:remove-room", () => dropRoom({ data: { id: room.id } }).then(() => ({ ok: true as const })), "Couldn't remove it. Try again.");
    if (!result.ok) return setSaid(result.error);
    freshenEvents();
  }
  return (
    <div className="tr-room-edit">
      <select className="ui-field" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Room type">
        <option value="single">Single</option>
        <option value="double">Double</option>
        <option value="shared">Shared</option>
      </select>
      <select className="ui-field" value={currency} onChange={(e) => setCurrency(e.target.value as typeof currency)} aria-label="Currency">
        <option value="UGX">UGX</option>
        <option value="USD">USD</option>
      </select>
      <input className="ui-field" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="Price" aria-label="Price" />
      <select className="ui-field" value={per} onChange={(e) => setPer(e.target.value as typeof per)} aria-label="Price per">
        <option value="night">/ night</option>
        <option value="person">/ person</option>
      </select>
      <input className="ui-field" value={available} onChange={(e) => setAvailable(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="How many" aria-label="How many rooms" />
      <button type="button" className="ui-btn is-quiet tr-small" onClick={() => void save()}>
        {room ? "Save" : "Add room"}
      </button>
      {room ? (
        <>
          <span className={room.full ? "tr-full" : "pp-quiet"}>
            {room.taken}/{room.available}
            {room.full ? " Full" : ""}
          </span>
          <button type="button" className="ui-btn is-quiet tr-small" aria-label="Remove room" onClick={() => void remove()}>
            Remove
          </button>
        </>
      ) : null}
      {said ? <Said text={said} bad /> : null}
    </div>
  );
}

function GuestBoard({ event, me }: { event: PorchEvent; me: string }) {
  const board = useGuestBoard(me, event.id);
  const [said, setSaid] = useState("");
  async function decide(guest: Guest, approve: boolean) {
    const result = await act("events:decide", () => decideStay({ data: { eventId: event.id, userId: guest.userId, approve } }), "That didn't go through. Try again.");
    if (!result.ok) return setSaid(result.error);
    setSaid("");
    freshenEvents();
  }
  async function pdf() {
    const result = await act("events:guest-pdf", () => guestListPdf({ data: { eventId: event.id } }), "Couldn't make the list. Try again.");
    if (!result.ok) return setSaid(result.error);
    savePdf(result.pdf, result.filename);
  }
  return (
    <Loaded state={board} shapes={<CardShapes count={2} label="Opening the guest board" />}>
      {(data) => <Board data={data} said={said} onDecide={decide} onPdf={pdf} />}
    </Loaded>
  );
}

function Board({
  data,
  said,
  onDecide,
  onPdf,
}: {
  data: { approve: boolean; yes: number; maybe: number; hotels: Hotel[]; guests: Guest[] };
  said: string;
  onDecide: (guest: Guest, approve: boolean) => Promise<void>;
  onPdf: () => Promise<void>;
}) {
  const byDay = useMemo(() => {
    const groups = new Map<string, Guest[]>();
    for (const guest of data.guests) {
      const d = guest.travel.arriveAt.split("T")[0] || "";
      groups.set(d, [...(groups.get(d) ?? []), guest]);
    }
    return [...groups.entries()];
  }, [data]);
  const travelling = data.guests.reduce((sum, g) => sum + g.travel.party, 0);
  const pickups = data.guests.filter((g) => g.travel.pickup).reduce((sum, g) => sum + g.travel.party, 0);
  const waiting = data.guests.filter((g) => g.travel.stay === "requested");
  const elsewhere = data.guests.filter((g) => g.hotel && !g.room).length;
  return (
    <div className="tr-form tr-board">
      <div className="tr-stats">
        <div>
          <b>{data.yes.toLocaleString()}</b>
          <span>attending</span>
        </div>
        <div>
          <b>{travelling}</b>
          <span>travelling</span>
        </div>
        <div>
          <b>{pickups}</b>
          <span>airport pickups</span>
        </div>
      </div>
      {waiting.length ? (
        <>
          <p className="ui-label">Rooms waiting for approval · {waiting.length}</p>
          {waiting.map((g) => (
            <div key={g.userId} className="tr-line">
              <span>
                {g.name}
                {g.travel.party > 1 ? ` +${g.travel.party - 1}` : ""} · {g.hotel} · {KIND[g.room] ?? g.room}
              </span>
              {data.approve ? (
                <span className="tr-actions">
                  <button type="button" className="ui-btn tr-small" onClick={() => void onDecide(g, true)}>
                    Approve
                  </button>
                  <button type="button" className="ui-btn is-quiet tr-small" onClick={() => void onDecide(g, false)}>
                    Decline
                  </button>
                </span>
              ) : null}
            </div>
          ))}
        </>
      ) : null}
      {byDay.map(([d, guests]) => (
        <div key={d}>
          <p className="ui-label">Arrivals · {day(d) || "No date"}</p>
          {guests.map((g) => (
            <div key={g.userId} className="tr-line">
              <span>
                {clock(g.travel.arriveAt.split("T")[1] ?? "")} · {g.travel.arriveFlight || (g.travel.origin === "uganda" ? "Road" : "")} · {g.name}
                {g.travel.party > 1 ? ` +${g.travel.party - 1}` : ""} · from {g.travel.fromPlace}
                {g.hotel ? ` · ${g.hotel}` : ""}
                {g.travel.stay === "approved" ? " ✓" : ""}
              </span>
              {g.travel.pickup ? <span className="ui-chip is-on tr-tag">Pickup</span> : null}
            </div>
          ))}
        </div>
      ))}
      <p className="ui-label">Hotels</p>
      {data.hotels.length === 0 ? <p className="pp-quiet">No hotels listed yet.</p> : null}
      {data.hotels.map((h) => (
        <div key={h.id} className="tr-line">
          <span>{h.name}</span>
          <span>{h.rooms.map((r) => `${KIND[r.kind]} ${r.taken}/${r.available}${r.full ? " full" : ""}`).join(" · ") || "No rooms"}</span>
        </div>
      ))}
      {elsewhere ? (
        <div className="tr-line">
          <span>Other hotels</span>
          <span>{elsewhere} guests</span>
        </div>
      ) : null}
      <Said text={said} bad />
      <button type="button" className="ui-btn is-quiet pp-wide" onClick={() => void onPdf()}>
        Download guest list (PDF)
      </button>
    </div>
  );
}

/** The event as a calendar file the phone's calendar opens (all-day, or from gates-open time). */
function addToCalendar(event: PorchEvent) {
  const d = (value: string) => value.replace(/-/g, "");
  const esc = (value: string) => value.replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  const next = (value: string) => {
    const t = new Date(`${value}T12:00:00Z`);
    t.setUTCDate(t.getUTCDate() + 1);
    return t.toISOString().slice(0, 10).replace(/-/g, "");
  };
  const timed = /^\d{2}:\d{2}$/.test(event.gates) && (!event.endsOn || event.endsOn === event.startsOn);
  const start = timed ? `DTSTART:${d(event.startsOn)}T${event.gates.replace(":", "")}00` : `DTSTART;VALUE=DATE:${d(event.startsOn)}`;
  const end = timed
    ? `DTEND:${d(event.startsOn)}T${String(Math.min(23, Number(event.gates.slice(0, 2)) + 3)).padStart(2, "0")}${event.gates.slice(3)}00`
    : `DTEND;VALUE=DATE:${next(event.endsOn || event.startsOn)}`;
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Porchbook//Events//EN",
    "BEGIN:VEVENT",
    `UID:porchbook-event-${event.id}@porchbook.app`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    start,
    end,
    `SUMMARY:${esc(event.title)}`,
    event.venue ? `LOCATION:${esc(event.venue)}` : "",
    event.about ? `DESCRIPTION:${esc(event.about.slice(0, 800))}` : "",
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .filter(Boolean)
    .join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${event.title.replace(/[^a-z0-9]+/gi, "-").slice(0, 40) || "event"}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

