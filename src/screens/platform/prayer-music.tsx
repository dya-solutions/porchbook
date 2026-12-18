// R6 (18 Dec 2026): Prayer music, written fresh. One page for a church's admins (opened from the Pray
// door's "Change prayer music" and from Manage → Tour doors): the music members hear now (with Play),
// Upload a sound file (the main way), Paste a link to a sound file (tested when saved, with Preview),
// or Remove (Porchbook's quiet prayer music plays again).

import { useState, type FormEvent } from "react";
import { upAnswer, uploadDirect } from "@/lib/porch/direct-upload";
import { setPrayer } from "@/lib/porch/rhema";
import { pauseSound, playSound, resumeSound, stopSound, useBgPlayer } from "@/lib/porch/bg-player";
import { prayerSound, reloadPrayer, usePrayerInfo } from "@/screens/tour/prayer";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { OfficeHead } from "@/screens/offices/office-parts";

const MAX_BYTES = 20 * 1024 * 1024;

function nameOf(kind: string, name: string) {
  if (kind === "upload") return name || "Your uploaded music";
  if (kind === "link") return name || "Your linked music";
  return "Porchbook's quiet prayer music";
}

export function PrayerMusic() {
  const me = useMe();
  const info = usePrayerInfo();
  const bg = useBgPlayer();
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState("");
  const [said, setSaid] = useState({ text: "", bad: false });

  const head = <OfficeHead title="Prayer music" back={{ to: "/next" }} />;
  if (!info.loaded)
    return (
      <div className="pp-column pf-page">
        {head}
        <CardShapes count={2} label="Opening the prayer music" />
      </div>
    );
  if (!info.admin)
    return (
      <div className="pp-column pf-page">
        {head}
        <EmptyNote title="Only your church's admins change the prayer music">Pray plays the music they chose.</EmptyNote>
      </div>
    );

  const praying = bg.id === "prayer";
  const previewing = bg.id === "preview";
  function playNow() {
    if (praying && bg.playing) pauseSound();
    else if (praying) resumeSound();
    else void playSound(prayerSound());
  }
  function preview() {
    setSaid({ text: "", bad: false });
    if (previewing) return stopSound();
    const src = link.trim();
    if (!/^https:\/\//i.test(src)) return setSaid({ text: "Paste the whole link first, starting with https://", bad: true });
    void playSound({
      id: "preview",
      src,
      title: "Preview · prayer music",
      artist: "Porchbook",
      onError: () => {
        stopSound();
        setSaid({ text: "That link didn't play. It may be a web page (YouTube, Spotify or Google Drive) rather than a sound file. Download the music as an .mp3 and use Upload instead.", bad: true });
      },
    });
  }
  async function save(url: string, done: string) {
    setBusy(url ? "Testing the link…" : "Removing…");
    setSaid({ text: "", bad: false });
    const result = await act("prayer-music:save", () => setPrayer({ data: { ...me.seed, url } }), "That didn't go through. Try again.");
    setBusy("");
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    if (previewing) stopSound();
    setLink("");
    setSaid({ text: done, bad: false });
    reloadPrayer();
  }
  async function upload(file: File | undefined) {
    if (!file || busy) return;
    setSaid({ text: "", bad: false });
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".mp3") && !lower.endsWith(".m4a") && !lower.endsWith(".aac")) return setSaid({ text: "Use an MP3 or M4A sound file.", bad: true });
    if (file.size > MAX_BYTES) return setSaid({ text: "That file is too large: 20 MB at most. Try a shorter song, or save the MP3 at a lower quality (128 kbps is plenty). It plays round and round, so a few minutes is enough.", bad: true });
    setBusy("Uploading… 0%");
    // Straight to storage (never through Porchbook's server), then checked there.
    const result = await act("prayer-music:upload", async () => upAnswer(await uploadDirect("/api/prayer-music", file, {}, (percent) => setBusy(`Uploading… ${percent}%`))), "The upload stopped. Check the connection and try again.");
    setBusy("");
    if (!result.ok) return setSaid({ text: result.error ?? "The upload stopped. Check the connection and try again.", bad: true });
    setSaid({ text: `Uploaded. "${file.name}" is now your church's prayer music.`, bad: false });
    reloadPrayer();
  }
  function saveLink(event: FormEvent) {
    event.preventDefault();
    if (link.trim() && !busy) void save(link.trim(), "Saved. This link is now your church's prayer music.");
  }

  return (
    <div className="pp-column pf-page">
      {head}
      <p className="pp-lead">What plays when someone taps Pray. It keeps playing when they switch apps or lock their phone.</p>
      <section className="ui-card pp-card" aria-label="Your church's prayer music now">
        <span className="ui-label">Playing for your church</span>
        <span className="pp-row">
          <span className="pp-row-words">
            <span className="pp-row-name">{nameOf(info.kind, info.name)}</span>
            <span className="pp-row-sub">{info.kind === "upload" ? "Uploaded file" : info.kind === "link" ? "Link to a sound file" : "Built in · used until you choose your own"}</span>
          </span>
          <button type="button" className="ui-btn" onClick={playNow}>
            {praying && bg.playing ? "Pause" : "Play"}
          </button>
        </span>
        {info.oldYoutube ? <p className="pp-hint">Your church had chosen a YouTube video. YouTube can&apos;t keep playing when people leave Porchbook, so the quiet built-in music plays instead. Upload your music below to use it.</p> : null}
        {info.kind ? (
          <button type="button" className="ui-btn is-quiet of-start" disabled={Boolean(busy)} onClick={() => void save("", "Removed. Porchbook's quiet prayer music plays again.")}>
            Remove (use the built-in music)
          </button>
        ) : null}
      </section>
      <section className="ui-card pp-card" aria-label="Upload a sound file">
        <h2 className="pp-h2">Upload</h2>
        <p className="pp-hint">The best way: an MP3 or M4A file, up to 20 MB. It plays round and round, so a few minutes is plenty.</p>
        <label className="ui-btn of-start">
          Upload a sound file
          <input
            type="file"
            className="sr-only"
            accept=".mp3,.m4a,.aac,audio/mpeg,audio/mp4,audio/x-m4a,audio/aac"
            disabled={Boolean(busy)}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void upload(file);
            }}
          />
        </label>
      </section>
      <form className="ui-card pp-card pp-form" aria-label="Paste a link" onSubmit={saveLink}>
        <h2 className="pp-h2">Paste a link</h2>
        <p className="pp-hint">Only a direct link to a sound file (ending in .mp3 or .m4a) works. YouTube, Spotify and Google Drive pages can&apos;t play in the background: upload the file instead.</p>
        <label className="pp-field">
          <span className="ui-label">Link to the sound file</span>
          <input className="ui-field" value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://…/prayer.mp3" inputMode="url" />
        </label>
        <span className="tr-actions">
          <button type="button" className="ui-btn is-quiet" disabled={!link.trim() || Boolean(busy)} onClick={preview}>
            {previewing ? "Stop preview" : "Preview"}
          </button>
          <button type="submit" className="ui-btn" disabled={!link.trim() || Boolean(busy)}>
            Save link
          </button>
        </span>
      </form>
      {busy ? (
        <p className="pp-hint" role="status">
          {busy}
        </p>
      ) : null}
      <Said text={said.text} bad={said.bad} />
    </div>
  );
}
