// 11 Dec 2026: Prayer music, one simple page for a church's admins. Opened from the Pray door's
// "Change prayer music" button and from Manage → Tour → Pray → Edit. It shows the music members
// hear now (with Play), and lets an admin upload a sound file (the main way), paste a link to a
// sound file (tested when it's saved, with a Preview), or remove it (Porchbook's own music plays).
import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { getBearerToken } from "@/lib/auth/client";
import { setPrayer } from "@/lib/porch/rhema";
import { playSound, stopSound, useBgPlayer, pauseSound, resumeSound } from "@/lib/porch/bg-player";
import { prayerSound, reloadPrayer, usePrayerInfo } from "@/components/porch/prayer";

const MAX_BYTES = 10 * 1024 * 1024;
const PART = 3 * 1024 * 1024;

function nameOf(kind: string, name: string) {
  if (kind === "upload") return name || "Your uploaded music";
  if (kind === "link") return name || "Your linked music";
  return "Porchbook's quiet prayer music";
}

async function uploadMusic(file: File, onProgress: (percent: number) => void): Promise<string | null> {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith(".mp3") && !lower.endsWith(".m4a") && !lower.endsWith(".aac")) return "Use an MP3 or M4A sound file.";
  if (file.size > MAX_BYTES) return "That file is too large: 10 MB at most. A few minutes of music is plenty: it plays round and round.";
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const of = Math.max(1, Math.ceil(file.size / PART));
  const token = getBearerToken();
  for (let part = 0; part < of; part += 1) {
    const response = await fetch(`/api/prayer-music?id=${id}&part=${part}&of=${of}`, {
      method: "POST",
      body: file.slice(part * PART, (part + 1) * PART),
      headers: {
        "content-type": "application/octet-stream",
        "x-file-name": encodeURIComponent(file.name),
        "x-file-type": file.type,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    }).catch(() => null);
    const result = (await response?.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!response?.ok || !result?.ok) return result?.error ?? "The upload stopped. Check the connection and try again.";
    onProgress(Math.round(((part + 1) / of) * 100));
  }
  return null;
}

export function PrayerMusic() {
  const user = useCurrentUser();
  const seed = { displayName: user?.displayName ?? "", email: user?.primaryEmail ?? null, imageUrl: user?.profileImageUrl ?? null };
  const info = usePrayerInfo();
  const bg = useBgPlayer();
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState("");

  if (!info.loaded) return <p className="pb-quiet">Opening the prayer music…</p>;
  if (!info.admin) {
    return (
      <div className="pm-page">
        <h1 className="pb-ttl pm-title">Prayer music</h1>
        <p className="pb-quiet">Only your church&apos;s admins can change the prayer music.</p>
        <Link to="/next" className="pb-btn2">Back to the Tour</Link>
      </div>
    );
  }

  const praying = bg.id === "prayer";
  const previewing = bg.id === "preview";

  function playCurrent() {
    if (praying && bg.playing) pauseSound();
    else if (praying) resumeSound();
    else void playSound(prayerSound());
  }

  function preview() {
    setProblem("");
    setNote("");
    if (previewing) {
      stopSound();
      return;
    }
    const src = link.trim();
    if (!/^https:\/\//i.test(src)) {
      setProblem("Paste the whole link first, starting with https://");
      return;
    }
    void playSound({
      id: "preview",
      src,
      title: "Preview · prayer music",
      artist: "Porchbook",
      onError: () => {
        stopSound();
        setProblem("That link didn't play. It may be a web page (YouTube, Spotify or Google Drive) rather than a sound file. Download the music as an .mp3 and use Upload instead.");
      },
    });
  }

  async function saveLink(event: FormEvent) {
    event.preventDefault();
    if (!link.trim() || busy) return;
    setBusy("Testing the link…");
    setProblem("");
    setNote("");
    const result = await setPrayer({ data: { ...seed, url: link.trim() } }).catch(() => null);
    setBusy("");
    if (!result?.ok) {
      setProblem(result?.error ?? "That didn't go through. Try again.");
      return;
    }
    if (previewing) stopSound();
    setLink("");
    setNote("Saved. This link is now your church's prayer music.");
    reloadPrayer();
  }

  async function upload(file: File | undefined) {
    if (!file || busy) return;
    setProblem("");
    setNote("");
    setBusy("Uploading… 0%");
    const failed = await uploadMusic(file, (percent) => setBusy(`Uploading… ${percent}%`));
    setBusy("");
    if (failed) {
      setProblem(failed);
      return;
    }
    setNote(`Uploaded. “${file.name}” is now your church's prayer music.`);
    reloadPrayer();
  }

  async function remove() {
    setBusy("Removing…");
    setProblem("");
    const result = await setPrayer({ data: { ...seed, url: "" } }).catch(() => null);
    setBusy("");
    if (!result?.ok) {
      setProblem(result?.error ?? "That didn't go through. Try again.");
      return;
    }
    setNote("Removed. Porchbook's quiet prayer music plays again.");
    reloadPrayer();
  }

  return (
    <div className="pm-page">
      <h1 className="pb-ttl pm-title">Prayer music</h1>
      <p className="pb-quiet pm-lead">What plays when someone taps Pray. It keeps playing when they switch apps or lock their phone.</p>

      <section className="pb-card pm-now" aria-label="Your church's prayer music now">
        <p className="ofc-sec pm-sec">Playing for your church</p>
        <div className="pm-now-row">
          <span className="pm-now-words">
            <b>{nameOf(info.kind, info.name)}</b>
            <small>{info.kind === "upload" ? "Uploaded file" : info.kind === "link" ? "Link to a sound file" : "Built in · used until you choose your own"}</small>
          </span>
          <button type="button" className="pb-btn pm-play" onClick={playCurrent}>
            {praying && bg.playing ? "Pause" : "Play"}
          </button>
        </div>
        {info.oldYoutube ? (
          <p className="pm-warn">Your church had chosen a YouTube video. YouTube can&apos;t keep playing when people leave Porchbook, so the quiet built-in music plays instead. Upload your music below to use it.</p>
        ) : null}
        {info.kind ? (
          <button type="button" className="pb-btn2 pm-remove" disabled={Boolean(busy)} onClick={() => void remove()}>
            Remove (use the built-in music)
          </button>
        ) : null}
      </section>

      <section className="pb-card pm-box" aria-label="Upload a sound file">
        <h2 className="pb-ttl pm-sub">Upload</h2>
        <p className="pb-quiet pm-small">The best way: an MP3 or M4A file, up to 10 MB. It plays round and round, so a few minutes is plenty.</p>
        <label className="pb-btn pm-upload">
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

      <form className="pb-card pm-box" aria-label="Paste a link" onSubmit={(event) => void saveLink(event)}>
        <h2 className="pb-ttl pm-sub">Paste a link</h2>
        <p className="pb-quiet pm-small">Only a direct link to a sound file (ending in .mp3 or .m4a) works. YouTube, Spotify and Google Drive pages can&apos;t play in the background: upload the file instead.</p>
        <label className="ofc-lbl">
          Link to the sound file
          <input className="ofc-input" value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://…/prayer.mp3" inputMode="url" />
        </label>
        <div className="pm-keys">
          <button type="button" className="pb-btn2" disabled={!link.trim() || Boolean(busy)} onClick={preview}>
            {previewing ? "Stop preview" : "Preview"}
          </button>
          <button type="submit" className="pb-btn" disabled={!link.trim() || Boolean(busy)}>
            Save link
          </button>
        </div>
      </form>

      {busy ? <p className="pb-quiet pm-small" role="status">{busy}</p> : null}
      {note ? <p className="mbk-note" role="status">{note}</p> : null}
      {problem ? <p className="mbk-error" role="alert">{problem}</p> : null}
    </div>
  );
}
