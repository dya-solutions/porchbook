// R6 (18 Dec 2026): Manage → Settings → Sounds and Rhemaclip, written fresh (the founder's setters; the
// playing stays in lib/porch/*-play.ts). Sounds: one row per moment (a button, signing out, opening,
// an office, a post bend, one more of your choice) with Upload / Replace / Remove, then the message
// sound (trimmed, levelled and softened first, with Listen). Rhemaclip: paste a link, Save or Remove.

import { useState, type FormEvent } from "react";
import { refreshData, setData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { reportProblem } from "@/lib/data/problems";
import { loadButtonSound, setButtonSound } from "@/lib/porch/button-sound";
import { refreshButtonSound } from "@/lib/porch/button-sound-play";
import { getMessageSound, setMessageSound } from "@/lib/porch/message-sound";
import { previewMessageSound, refreshMessageSound, shapeMessageSound } from "@/lib/porch/message-sound-play";
import { getRhema, setRhema } from "@/lib/porch/rhema";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";

type Slot = 1 | 2 | 3 | 4 | 5 | 6;
const SLOTS: { slot: Slot; name: string; hint: string; has: "audio" | "signAudio" | "openAudio" | "bellAudio" | "bendAudio" | "extraAudio" }[] = [
  { slot: 1, name: "Button sound", hint: "Plays when Home, Tour, Pray or Serve is pressed. Keep it under two seconds.", has: "audio" },
  { slot: 2, name: "Sign out sound", hint: "Plays when Sign out is pressed. It can be a little longer.", has: "signAudio" },
  { slot: 3, name: "Opening sound", hint: "Plays once when Porchbook opens. Keep it short.", has: "openAudio" },
  { slot: 4, name: "Offices bell", hint: "Plays when an office is tapped. About one second.", has: "bellAudio" },
  { slot: 5, name: "Post bend", hint: "Plays while a finger is on a post's edge. Very short.", has: "bendAudio" },
  { slot: 6, name: "Another sound", hint: "Upload one sound, then choose what it belongs to.", has: "extraAudio" },
];
const BELONGS = [
  ["drop", "A reaction"],
  ["tap", "A button"],
  ["sign", "Sign out"],
  ["open", "Opening"],
  ["bell", "An office"],
  ["bend", "A post bend"],
] as const;
type Belong = (typeof BELONGS)[number][0];

const TYPES = new Set(["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/webm", "audio/mp4", "audio/aac", "audio/x-m4a"]);
function soundType(file: File) {
  if (TYPES.has(file.type)) return file.type === "audio/mp3" ? "audio/mpeg" : file.type;
  const name = file.name.toLowerCase();
  if (name.endsWith(".mp3")) return "audio/mpeg";
  if (name.endsWith(".wav")) return "audio/wav";
  if (name.endsWith(".m4a")) return "audio/mp4";
  if (name.endsWith(".webm")) return "audio/webm";
  return "";
}
function readSound(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      const comma = text.indexOf(",");
      resolve(comma >= 0 ? text.slice(comma + 1) : text);
    };
    reader.onerror = () => reject(new Error("Couldn't read that sound."));
    reader.readAsDataURL(file);
  });
}

export function SoundSetters() {
  const me = useMe();
  const sounds = useData(me.id ? `manage:sounds:${me.id}` : null, () => loadButtonSound({ data: me.seed }), { what: "the sounds" });
  return (
    <>
      <p className="pp-lead">Upload a short sound for each moment. Members hear your church&apos;s sounds.</p>
      <Loaded state={sounds} shapes={<CardShapes count={3} label="Opening the sounds" />}>
        {(data) =>
          data.founder ? (
            <>
              <ButtonSounds data={data} />
              <MessageSound />
            </>
          ) : (
            <EmptyNote title="Only your church's founder sets the sounds">Members hear the sounds your founder chose.</EmptyNote>
          )
        }
      </Loaded>
    </>
  );
}

type Sounds = Awaited<ReturnType<typeof loadButtonSound>>;

function ButtonSounds({ data }: { data: Sounds }) {
  const me = useMe();
  const [busy, setBusy] = useState(0);
  const [said, setSaid] = useState({ text: "", bad: false });
  const [belongs, setBelongs] = useState<Belong>(BELONGS.some(([key]) => key === data.extraBelongs) ? (data.extraBelongs as Belong) : "drop");

  async function save(slot: Slot, file: File | undefined, name: string) {
    if (!file) return;
    const mime = soundType(file);
    if (!mime) return setSaid({ text: "Use an mp3, m4a, wav or webm sound.", bad: true });
    if (file.size > 400_000) return setSaid({ text: "Keep the sound under 400 KB.", bad: true });
    setBusy(slot);
    setSaid({ text: "", bad: false });
    let audio = "";
    try {
      audio = await readSound(file);
    } catch (error) {
      reportProblem("manage:read-sound", error);
      setBusy(0);
      return setSaid({ text: "Couldn't read that sound. Try another file.", bad: true });
    }
    const result = await act("manage:sound", () => setButtonSound({ data: { mime, audio, slot, belongs: slot === 6 ? belongs : "drop", ...me.seed } }), "The sound didn't save. Try again.");
    setBusy(0);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setSaid({ text: `Saved: ${name}.`, bad: false });
    refreshButtonSound(me.seed);
    void refreshData("manage:sounds");
  }
  async function clear(slot: Slot, name: string) {
    setBusy(slot);
    setSaid({ text: "", bad: false });
    const result = await act("manage:sound-clear", () => setButtonSound({ data: { mime: "", audio: "", slot, ...me.seed } }), "That didn't go through. Try again.");
    setBusy(0);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setSaid({ text: `Removed: ${name}.`, bad: false });
    refreshButtonSound(me.seed);
    void refreshData("manage:sounds");
  }
  async function retarget(next: Belong) {
    setBelongs(next);
    if (!data.extraAudio) return;
    setBusy(6);
    const result = await act("manage:sound-belongs", () => setButtonSound({ data: { mime: "", audio: "", slot: 6, belongs: next, belongsOnly: true, ...me.seed } }), "That didn't save. Try again.");
    setBusy(0);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    refreshButtonSound(me.seed);
  }

  return (
    <>
      <ul className="ui-card pp-list">
        {SLOTS.map((item) => {
          const has = Boolean(data[item.has]);
          return (
            <li key={item.slot} className="mg-sound">
              <span className="pp-menu-words">
                <span className="pp-setting-name">
                  {item.name} <span className={`of-tag${has ? " is-done" : ""}`}>{has ? "Set" : "Not set"}</span>
                </span>
                <span className="pp-menu-hint">{item.hint}</span>
              </span>
              {item.slot === 6 ? (
                <label className="pp-field">
                  <span className="ui-label">This belongs to</span>
                  <select className="ui-field" value={belongs} disabled={busy === 6} onChange={(event) => void retarget(event.target.value as Belong)}>
                    {BELONGS.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <span className="tr-actions">
                <label className="ui-btn is-quiet pp-small">
                  {busy === item.slot ? "Saving…" : has ? "Replace" : "Upload"}
                  <input
                    type="file"
                    accept="audio/mpeg,audio/mp4,audio/wav,audio/webm,.mp3,.m4a,.wav,.webm"
                    className="sr-only"
                    disabled={Boolean(busy)}
                    aria-label={`${has ? "Replace" : "Upload"} the ${item.name.toLowerCase()}`}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      void save(item.slot, file, item.name);
                    }}
                  />
                </label>
                {has ? (
                  <button type="button" className="ui-btn is-quiet pp-small" disabled={Boolean(busy)} onClick={() => void clear(item.slot, item.name)}>
                    Remove
                  </button>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
      <Said text={said.text} bad={said.bad} />
    </>
  );
}

/** The sound everyone hears for a new private message. Porchbook trims, levels and softens it first. */
function MessageSound() {
  const me = useMe();
  const dataKey = `manage:message-sound:${me.id}`;
  const sound = useData(me.id ? dataKey : null, () => getMessageSound({ data: me.seed }), { what: "the message sound" });
  const has = Boolean(sound.data?.audio);
  const [ready, setReady] = useState<{ mime: string; audio: string; seconds: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setSaid({ text: "Preparing a gentle version…", bad: false });
    try {
      const shaped = await shapeMessageSound(file);
      setReady(shaped);
      setSaid({ text: `Ready: ${shaped.seconds.toFixed(1)} s, softened. Listen, then save.`, bad: false });
      previewMessageSound(shaped.mime, shaped.audio);
    } catch (error) {
      reportProblem("manage:message-sound-shape", error);
      setReady(null);
      setSaid({ text: error instanceof Error ? error.message : "That sound couldn't be read.", bad: true });
    }
    setBusy(false);
  }
  async function save(clear = false) {
    setBusy(true);
    const result = await act("manage:message-sound", () => setMessageSound({ data: { mime: clear ? "" : ready?.mime ?? "", audio: clear ? "" : ready?.audio ?? "", ...me.seed } }), "Couldn't save. Check your connection.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    await refreshMessageSound(me.seed, true).catch((error) => reportProblem("manage:message-sound-refresh", error));
    setReady(null);
    setData(dataKey, (old: Awaited<ReturnType<typeof getMessageSound>> | undefined) => ({ ...(old ?? { founder: true, mime: "", audio: "" }), audio: clear ? "" : "set" }) as Awaited<ReturnType<typeof getMessageSound>>);
    void refreshData(dataKey);
    setSaid({ text: clear ? "Message sound removed." : "Saved. Everyone hears it for unread messages (not 10 pm–6 am their time, not in calls).", bad: false });
  }

  return (
    <div className="ui-card pp-card">
      <span className="pp-setting-name">
        Message sound <span className={`of-tag${has ? " is-done" : ""}`}>{has ? "Set" : "Not set"}</span>
      </span>
      <p className="pp-hint">One sound for everyone when a private message arrives. It&apos;s trimmed to 1.5 seconds, made calm and faded. It rings when Porchbook opens with unread messages and for new ones, 3 times 10 seconds apart. Quiet 10 pm–6 am (each phone&apos;s own time), during calls, and while reading messages.</p>
      <span className="tr-actions">
        <label className="ui-btn is-quiet">
          {busy ? "Working…" : "Choose a sound"}
          <input
            type="file"
            accept="audio/*"
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void pick(file);
            }}
          />
        </label>
        {ready ? (
          <>
            <button type="button" className="ui-btn is-quiet" onClick={() => previewMessageSound(ready.mime, ready.audio)}>
              Listen again
            </button>
            <button type="button" className="ui-btn" disabled={busy} onClick={() => void save()}>
              Save for everyone
            </button>
          </>
        ) : null}
        {has && !ready ? (
          <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => void save(true)}>
            Remove the sound
          </button>
        ) : null}
      </span>
      <Said text={said.text} bad={said.bad} />
    </div>
  );
}

/** The Rhemaclip: a short video clip at the top of the porch (the founder sets it). */
export function RhemaSetter() {
  const me = useMe();
  const rhema = useData(me.id ? `getRhema:${me.id}` : null, () => getRhema({ data: me.seed }), { fresh: 5 * 60_000, what: "the Rhemaclip" });
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  async function save(event: FormEvent, clear = false) {
    event.preventDefault();
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("manage:rhema", () => setRhema({ data: { url: clear ? "" : url, ...me.seed } }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setUrl("");
    window.dispatchEvent(new Event("porch-rhema"));
    void refreshData("getRhema");
    setSaid({ text: clear ? "Removed. The porch shows no Rhemaclip." : "Saved. Members see it at the top of the porch.", bad: false });
  }
  return (
    <>
      <p className="pp-lead">Paste a YouTube, TikTok or Instagram link. Members see the clip at the top of the porch until you change it.</p>
      <Loaded state={rhema} shapes={<CardShapes count={1} label="Opening the Rhemaclip" />}>
        {(data) =>
          data.founder ? (
            <form className="ui-card pp-card pp-form" onSubmit={(event) => void save(event)}>
              <p className="pp-words">{data.videoId ? "A Rhemaclip is showing now." : "No Rhemaclip is showing now."}</p>
              <label className="pp-field">
                <span className="ui-label">YouTube, TikTok or Instagram link</span>
                <input className="ui-field" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="Paste the link" inputMode="url" />
              </label>
              <Said text={said.text} bad={said.bad} />
              <span className="tr-actions">
                <button type="submit" className="ui-btn" disabled={busy || !url.trim()}>
                  {busy ? "Saving…" : "Save"}
                </button>
                {data.videoId ? (
                  <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={(event) => void save(event, true)}>
                    Remove
                  </button>
                ) : null}
              </span>
            </form>
          ) : (
            <EmptyNote title="Only your church's founder sets the Rhemaclip" />
          )
        }
      </Loaded>
    </>
  );
}
