// R2 (16 Dec 2026): the post box on My porch. One line until tapped; then the words, the room (Inspire,
// Inform, Inquire), a photo, "Ask someone" for a question, and the church's Rhemaclip. Cancel puts it
// away; Post says "Posted" and the post appears at the top.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { PbIcon } from "@/components/porch/pb-shell";
import { W, useWord } from "@/components/porch/words";
import { createPost } from "@/lib/porch/api";
import { refreshData } from "@/lib/data/store";
import { ROOMS, ROOM_META, type FeedFilter, type Room } from "@/lib/porch/model";
import type { Seed } from "@/frame/frame-data";
import { act } from "@/ui/act";
import { Chip, Face, Said } from "@/ui/parts";
import { readyPhoto, type ReadyPhoto } from "./photo-prep";
import { rhemaSeen, rhemaStamp, usePeople, useRhema } from "./porch-data";
import { ROOM_ICON } from "./post-card";

export function PostBox({ me, seed, filter }: { me: string; seed: Seed; filter: FeedFilter }) {
  const [open, setOpen] = useState(false);
  const [room, setRoom] = useState<Room>(filter === "all" ? "proclaim" : filter);
  const [body, setBody] = useState("");
  const [photo, setPhoto] = useState<ReadyPhoto | null>(null);
  const [askTo, setAskTo] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  const words = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (filter !== "all") setRoom(filter);
  }, [filter]);
  useEffect(() => {
    if (open) words.current?.focus();
  }, [open]);

  function reset() {
    setBody("");
    setPhoto(null);
    setAskTo(null);
    setOpen(false);
  }

  async function post(event: FormEvent) {
    event.preventDefault();
    if (busy || (!body.trim() && !photo)) return;
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act(
      "porch:post",
      () =>
        createPost({
          data: {
            room,
            body,
            photo: photo ? photo.data.slice(photo.data.indexOf(",") + 1) : "",
            photoMime: photo?.mime ?? "",
            photoHash: photo?.mark ?? "",
            askedTo: room === "ask" ? (askTo?.id ?? "") : "",
            ...seed,
          },
        }),
      "Your post didn't go. Try again.",
    );
    setBusy(false);
    if (!result.ok) {
      setSaid({ text: result.error, bad: true });
      return;
    }
    reset();
    setSaid({ text: "Posted.", bad: false });
    await refreshData("porch:feed:");
  }

  if (!open) {
    return (
      <div className="po-box-closed">
        <button type="button" className="ui-card po-share" onClick={() => setOpen(true)}>
          <Face id={me} name={seed.displayName || "You"} imageUrl={seed.imageUrl} size={36} />
          <span>Share with your porch…</span>
          <span className="po-share-photo">
            <PbIcon name="photo" size={20} />
          </span>
        </button>
        <Said text={said.text} bad={said.bad} />
      </div>
    );
  }

  return (
    <form onSubmit={post} className="ui-card po-box" aria-label="Write a post">
      <label className="sr-only" htmlFor="po-words">
        Write a post ({ROOM_META[room].label})
      </label>
      <textarea
        ref={words}
        id="po-words"
        className="ui-field"
        rows={4}
        value={body}
        maxLength={2000}
        placeholder={`Share with your porch… (${ROOM_META[room].label})`}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") event.currentTarget.form?.requestSubmit();
        }}
      />
      <div className="ui-chips" role="group" aria-label="Room">
        {ROOMS.map((item) => (
          <Chip key={item} on={room === item} onClick={() => setRoom(item)}>
            <PbIcon name={ROOM_ICON[item]} size={15} />
            {ROOM_META[item].label}
          </Chip>
        ))}
      </div>
      {room === "ask" ? <AskSomeone me={me} seed={seed} chosen={askTo} onChoose={setAskTo} /> : null}
      {photo ? (
        <div className="po-box-photo">
          <img src={photo.data} alt="The photo you're adding" />
          <button type="button" className="po-link" onClick={() => setPhoto(null)}>
            Remove photo
          </button>
        </div>
      ) : null}
      <div className="po-box-keys">
        <label className={`ui-chip${photo ? " is-on" : ""}`}>
          <PbIcon name="photo" size={15} />
          Photo
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setSaid({ text: "Getting the photo ready…", bad: false });
              void readyPhoto(file).then((ready) => {
                if ("error" in ready) setSaid({ text: ready.error, bad: true });
                else {
                  setPhoto(ready);
                  setSaid({ text: "", bad: false });
                }
              });
            }}
          />
        </label>
        <RhemaChip me={me} seed={seed} />
        <span className="po-grow" />
        <button
          type="button"
          className="ui-btn is-quiet"
          onClick={() => {
            reset();
            setSaid({ text: "", bad: false });
          }}
        >
          Cancel
        </button>
        <button type="submit" className="ui-btn" disabled={busy || (!body.trim() && !photo)}>
          {busy ? "Posting…" : "Post"}
        </button>
      </div>
      <Said text={said.text} bad={said.bad} />
    </form>
  );
}

/** Inquire: optionally ask one person; only they answer until they do. */
function AskSomeone({ me, seed, chosen, onChoose }: { me: string; seed: Seed; chosen: { id: string; name: string } | null; onChoose: (next: { id: string; name: string } | null) => void }) {
  const [query, setQuery] = useState("");
  const hint = useWord("ask.someone-hint", "Ask someone (optional): type a name");
  const people = usePeople(me, seed, Boolean(query.trim()));
  if (chosen) {
    return (
      <p className="po-ask-chosen">
        <span>
          <W k="ask.asking" vars={{ name: chosen.name }}>{"Asking {name}. Only they can answer until they do."}</W>
        </span>
        <button type="button" className="ui-iconbtn" aria-label={`Don't ask ${chosen.name}`} onClick={() => onChoose(null)}>
          ✕
        </button>
      </p>
    );
  }
  const needle = query.trim().toLowerCase();
  const found = needle ? (people.data?.people ?? []).filter((p) => p.userId !== me && p.displayName.toLowerCase().includes(needle)).slice(0, 6) : [];
  return (
    <div className="po-ask">
      <label className="sr-only" htmlFor="po-ask">
        {hint}
      </label>
      <input id="po-ask" className="ui-field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={hint} autoComplete="off" />
      {needle && people.status === "problem" ? <Said text={people.problem ?? "Couldn't load the people in your church."} bad /> : null}
      {needle && people.data && !found.length ? <p className="po-quiet">Nobody by that name in your church.</p> : null}
      {found.map((p) => (
        <button
          key={p.userId}
          type="button"
          className="po-ask-person"
          onClick={() => {
            onChoose({ id: p.userId, name: p.displayName });
            setQuery("");
          }}
        >
          <Face id={p.userId} name={p.displayName} imageUrl={p.imageUrl ?? null} size={32} />
          <span>{p.displayName}</span>
        </button>
      ))}
    </div>
  );
}

/** The church's Rhemaclip: red until you've played this clip, then green. */
function RhemaChip({ me, seed }: { me: string; seed: Seed }) {
  const rhema = useRhema(me, seed);
  const clip = rhema.data;
  const stamp = rhemaStamp(clip);
  const [seen, setSeen] = useState(() => rhemaSeen.get());
  const [missing, setMissing] = useState(false);
  return (
    <span className="po-rhema">
      <button
        type="button"
        className="ui-chip"
        onClick={() => {
          if (!clip?.videoId) {
            setMissing(true);
            return;
          }
          rhemaSeen.set(stamp);
          setSeen(stamp);
          window.dispatchEvent(new CustomEvent("porch-rhema-play", { detail: clip.videoId }));
        }}
      >
        {clip?.videoId ? <span className={`po-lamp${seen === stamp ? " is-seen" : ""}`} aria-hidden="true" /> : null}
        Rhemaclip
      </button>
      {missing ? <span className="po-quiet" role="status">Your church hasn't set a clip yet.</span> : null}
    </span>
  );
}
