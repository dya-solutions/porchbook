import { createServerFn } from "@tanstack/react-start";
import { myPorchId, porchTables } from "@/lib/porch/porch-foundation";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { noteAttempt } from "@/lib/porch/guard.server";
import { touchProfile } from "@/lib/porch/api";
import type { Seed } from "@/lib/porch/model";
import { setupDone } from "@/lib/setup-state";

function clip(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function asRecord(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object") return {};
  return input as Record<string, unknown>;
}

function boolish(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "t" || value === "true";
}

function parseSeed(input: unknown): Seed {
  const raw = asRecord(input);
  return {
    displayName: typeof raw.displayName === "string" ? clip(raw.displayName, 80) : "",
    email: typeof raw.email === "string" ? clip(raw.email, 200) : null,
    imageUrl: typeof raw.imageUrl === "string" ? clip(raw.imageUrl, 500) : null,
  };
}

function secondsOf(value: string | null): number | null {
  if (!value) return null;
  const raw = value.trim().toLowerCase();
  if (!raw) return null;
  let total = 0;
  if (/^\d+$/.test(raw)) total = Number(raw);
  else {
    const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(raw);
    if (!match || match[0] === "") return null;
    total = Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
  }
  if (!Number.isFinite(total) || total < 0 || total > 12 * 60 * 60) return null;
  return Math.floor(total);
}

function youtubeClip(value: string): { videoId: string; start: number; end: number | null; tall: boolean } | null {
  const raw = value.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();
    let id = "";
    if (host === "youtu.be") id = url.pathname.split("/").filter(Boolean)[0] ?? "";
    else if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      if (url.pathname.startsWith("/shorts/") || url.pathname.startsWith("/embed/")) {
        id = url.pathname.split("/")[2] ?? "";
      } else if (url.pathname === "/watch") id = url.searchParams.get("v") ?? "";
    }
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
    const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
    const start = secondsOf(url.searchParams.get("start") ?? url.searchParams.get("t") ?? hash.get("t")) ?? 0;
    const end = secondsOf(url.searchParams.get("end") ?? hash.get("end"));
    return { videoId: id, start, end: end !== null && end > start ? end : null, tall: url.pathname.includes("/shorts/") };
  } catch {
    return null;
  }
}

type SavedClip = { kind: "youtube" | "short" | "tiktok" | "instagram"; videoId: string; start: number; end: number | null };

function siteHost(url: URL) {
  return url.hostname.replace(/^www\./, "").toLowerCase();
}

function tiktokId(value: string): string | null {
  try {
    const url = new URL(value);
    const host = siteHost(url);
    if (host !== "tiktok.com" && host !== "m.tiktok.com") return null;
    const parts = url.pathname.split("/").filter(Boolean);
    const at = parts.indexOf("video");
    const id = at >= 0 ? parts[at + 1] : parts[0] === "v" ? parts[1] : "";
    return /^\d{8,22}$/.test(id ?? "") ? id : null;
  } catch {
    return null;
  }
}

function shortTikTok(value: string): boolean {
  try {
    const url = new URL(value);
    const host = siteHost(url);
    return host === "vm.tiktok.com" || host === "vt.tiktok.com" || (host === "tiktok.com" && url.pathname.startsWith("/t/"));
  } catch {
    return false;
  }
}

function instagramPost(value: string): string | null {
  try {
    const url = new URL(value);
    const host = siteHost(url);
    if (host !== "instagram.com" && host !== "instagr.am") return null;
    const parts = url.pathname.split("/").filter(Boolean);
    const at = parts.findIndex((part) => part === "reel" || part === "reels" || part === "p" || part === "tv");
    if (at < 0) return null;
    const code = parts[at + 1] ?? "";
    if (!/^[A-Za-z0-9_-]{5,}$/.test(code)) return null;
    const kind = parts[at] === "p" ? "p" : parts[at] === "tv" ? "tv" : "reel";
    return `${kind}/${code}`;
  } catch {
    return null;
  }
}

async function readClip(value: string): Promise<SavedClip | { error: string }> {
  const youtube = youtubeClip(value);
  if (youtube) return { kind: youtube.tall ? "short" : "youtube", videoId: youtube.videoId, start: youtube.start, end: youtube.end };
  const direct = tiktokId(value);
  if (direct) return { kind: "tiktok", videoId: direct, start: 0, end: null };
  if (shortTikTok(value)) {
    try {
      const response = await fetch(value, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0" } });
      const id = tiktokId(response.url);
      if (id) return { kind: "tiktok", videoId: id, start: 0, end: null };
    } catch {
      return { error: "That TikTok link could not be opened. Paste the full video link." };
    }
    return { error: "That TikTok link could not be opened. Paste the full video link." };
  }
  const post = instagramPost(value);
  if (post) return { kind: "instagram", videoId: post, start: 0, end: null };
  try {
    const host = siteHost(new URL(value));
    if (host === "instagram.com" || host === "instagr.am") {
      try {
        const response = await fetch(value, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0" } });
        const shared = instagramPost(response.url);
        if (shared) return { kind: "instagram", videoId: shared, start: 0, end: null };
      } catch {
        /* the full reel link is still needed */
      }
      return { error: "Paste an Instagram reel or post." };
    }
    if (host.endsWith("tiktok.com")) return { error: "Paste a TikTok video link." };
  } catch {
    /* not a link */
  }
  return { error: "Paste a YouTube, TikTok, or Instagram link." };
}

export async function ensureRhema(sql: Awaited<ReturnType<typeof getSql>>) {
  if (setupDone()) return; // 22 Dec 2026: already done at this update (setup-all.server.ts)
  await sql`
    create table if not exists rhema_clip (
      id integer primary key,
      video_id text,
      updated_at timestamptz not null default now()
    )
  `;
  await porchTables(sql, { key: [["rhema_clip", "id"]] });
  await sql`alter table rhema_clip add column if not exists start_at integer`;
  await sql`alter table rhema_clip add column if not exists end_at integer`;
  await sql`alter table rhema_clip add column if not exists kind text`;
}

async function founderFlag(sql: Awaited<ReturnType<typeof getSql>>, userId: string): Promise<boolean> {
  const me = await sql.query<{ is_founder: boolean }>("select is_porch_admin($1) as is_founder", [userId]);
  return boolish(me[0]?.is_founder);
}

export const getRhema = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parseSeed(input))
  .handler(async ({ context, data: seed }) => {
    const sql = await getSql();
    const porch = await myPorchId(sql, context.userId);
    await touchProfile(sql, context.userId, seed);
    await ensureRhema(sql);
    const rows = await sql.query<{
      video_id: string | null;
      start_at: number | null;
      end_at: number | null;
      kind: string | null;
      updated_at: string | null;
    }>(`select video_id, start_at, end_at, kind,
              to_char(updated_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as updated_at
       from rhema_clip where porch_id = ${porch} and id = 1`,
    );
    const founder = await founderFlag(sql, context.userId);
    const row = rows[0];
    const kind = row?.kind === "tiktok" || row?.kind === "instagram" || row?.kind === "short" ? row.kind : "youtube";
    const timed = kind === "youtube" || kind === "short";
    const start = timed && row?.start_at && row.start_at > 0 ? row.start_at : 0;
    const end = timed && row?.end_at && row.end_at > start ? row.end_at : null;
    return { kind, videoId: row?.video_id ?? null, start, end, updatedAt: row?.updated_at ?? null, founder };
  });

export const setRhema = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input);
    return {
      url: typeof raw.url === "string" ? clip(raw.url, 800) : "",
      seed: parseSeed(raw),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const porch = await myPorchId(sql, context.userId);
    await touchProfile(sql, context.userId, data.seed);
    await ensureRhema(sql);
    if (!(await founderFlag(sql, context.userId))) {
      noteAttempt(context.userId, "rhema", "Tried to change the Rhemaclip.");
      return { ok: false as const, error: "Only an admin can set the Rhemaclip." };
    }
    if (!data.url) {
      await sql`delete from rhema_clip where porch_id = ${porch} and id = 1`;
      return { ok: true as const, videoId: null };
    }
    const found = await readClip(data.url);
    if ("error" in found) return { ok: false as const, error: found.error };
    await sql`
      insert into rhema_clip (porch_id, id, video_id, start_at, end_at, kind, updated_at)
      values (${porch}, 1, ${found.videoId}, ${found.start}, ${found.end}, ${found.kind}, now())
      on conflict (porch_id, id) do update
        set video_id = excluded.video_id,
            start_at = excluded.start_at,
            end_at = excluded.end_at,
            kind = excluded.kind,
            updated_at = now()
    `;
    return { ok: true as const, videoId: found.videoId };
  });

export async function ensurePrayer(sql: Awaited<ReturnType<typeof getSql>>) {
  if (setupDone()) return; // 22 Dec 2026: already done at this update (setup-all.server.ts)
  await sql`
    create table if not exists prayer_track (
      id integer primary key,
      video_id text,
      start_at integer,
      updated_at timestamptz not null default now()
    )
  `;
  await porchTables(sql, { key: [["prayer_track", "id"]] });
  // 10 Dec 2026: a sound file link plays in the background player (a YouTube video can't).
  await sql`alter table prayer_track add column if not exists audio_url text`;
  // 11 Dec 2026: one player only. A church uploads its prayer music (kept in storage: audio_file) or
  // links a sound file (audio_url). audio_name is what the admin sees; audio_at changes the address
  // when the music changes, so phones fetch the new one.
  await sql`alter table prayer_track add column if not exists audio_file text`;
  await sql`alter table prayer_track add column if not exists audio_name text`;
  await sql`alter table prayer_track add column if not exists audio_at timestamptz`;
}

/** Pages that look like music but aren't a sound file a phone can play in the background. */
const MUSIC_PAGES: [RegExp, string][] = [
  [/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i, "a YouTube"],
  [/(^|\.)spotify\.com$/i, "a Spotify"],
  [/(^|\.)(drive|docs)\.google\.com$/i, "a Google Drive"],
  [/(^|\.)soundcloud\.com$/i, "a SoundCloud"],
  [/(^|\.)music\.apple\.com$/i, "an Apple Music"],
  [/(^|\.)(boomplay\.com|audiomack\.com|deezer\.com|tidal\.com)$/i, "a music website"],
  [/(^|\.)(facebook\.com|fb\.watch|instagram\.com|tiktok\.com)$/i, "a social media"],
  [/(^|\.)(dropbox\.com|onedrive\.live\.com|1drv\.ms|wetransfer\.com|mega\.nz)$/i, "a file-sharing"],
];
const UPLOAD_INSTEAD = "Porchbook can only keep playing a direct sound file (an .mp3 or .m4a) when people switch apps or lock their phone. Download the music as an .mp3 and use Upload instead.";

/** Is this a private or local address (never fetched from the server)? */
function privateHost(host: string) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".")) return true;
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.)/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (h.includes(":")) return true; // IPv6 literals: not needed for a music link
  return false;
}

/** The first bytes of a sound file: MP3 (ID3 tag or a frame), M4A/AAC (ftyp), Ogg, WAV, FLAC. */
function soundBytes(bytes: Uint8Array) {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length < 12) return false;
  if (text(0, 3) === "ID3") return true;
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return true;
  if (text(4, 8) === "ftyp") return true;
  return text(0, 4) === "OggS" || (text(0, 4) === "RIFF" && text(8, 12) === "WAVE") || text(0, 4) === "fLaC";
}

/**
 * 11 Dec 2026: a pasted link is tested when it's saved: it must be a direct, playable sound file.
 * A YouTube, Spotify or Google Drive page (or any web page) is refused, with how to upload instead.
 */
export async function checkSoundLink(raw: string): Promise<{ ok: true; url: string; name: string } | { ok: false; error: string }> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, error: "That isn't a link. Paste the whole address, starting with https://" };
  }
  if (url.protocol !== "https:") return { ok: false, error: "Use a link that starts with https:// (a safe link)." };
  const page = MUSIC_PAGES.find(([pattern]) => pattern.test(url.hostname));
  if (page) return { ok: false, error: `That's ${page[1]} page, not a sound file. ${UPLOAD_INSTEAD}` };
  if (privateHost(url.hostname)) return { ok: false, error: "That link points inside a private network. Use a public link, or upload the file." };
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Range: "bytes=0-4095", "User-Agent": "Porchbook (prayer music check)" },
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { ok: false, error: `Porchbook couldn't open that link. Check it opens in a browser, or upload the file instead.` };
  }
  if (!response.ok) return { ok: false, error: `That link didn't open (the website answered ${response.status}). Check it, or upload the file instead.` };
  const type = (response.headers.get("content-type") ?? "").toLowerCase();
  const reader = response.body?.getReader();
  let first = new Uint8Array();
  if (reader) {
    const chunk = await reader.read().catch(() => ({ value: undefined }));
    first = chunk.value ?? new Uint8Array();
    await reader.cancel().catch(() => undefined);
  }
  const playable = type.startsWith("audio/") || ((type === "" || type.includes("octet-stream") || type.startsWith("video/mp4")) && soundBytes(first)) || soundBytes(first);
  if (!playable) {
    return {
      ok: false,
      error: type.includes("html") ? `That link opens a web page, not a sound file. ${UPLOAD_INSTEAD}` : `That link isn't a sound file Porchbook can play. ${UPLOAD_INSTEAD}`,
    };
  }
  const name = decodeURIComponent(url.pathname.split("/").pop() || url.hostname).slice(0, 80);
  return { ok: true, url: url.toString(), name };
}

/** The address members' phones play: the church's uploaded file (through Porchbook), or its sound link. */
function playAddress(row: { audio_file: string | null; audio_url: string | null; audio_at: string | null } | undefined) {
  if (row?.audio_file) return `/api/prayer-music?v=${encodeURIComponent(row.audio_at ?? "1")}`;
  return row?.audio_url ?? null;
}

export const getPrayer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parseSeed(input))
  .handler(async ({ context, data: seed }) => {
    const sql = await getSql();
    await touchProfile(sql, context.userId, seed);
    await ensurePrayer(sql);
    const rows = await sql.query<{ video_id: string | null; audio_url: string | null; audio_file: string | null; audio_name: string | null; audio_at: string | null }>(
      "select video_id, audio_url, (case when coalesce(audio_file, '') <> '' then 'kept' end) as audio_file, audio_name, extract(epoch from audio_at)::bigint::text as audio_at from prayer_track where id = 1 and porch_id = my_porch($1)",
      [context.userId],
    );
    const church = await sql.query<{ name: string | null }>("select name from porches where id = my_porch($1)", [context.userId]);
    const founder = await founderFlag(sql, context.userId);
    const row = rows[0];
    const audioUrl = playAddress(row);
    return {
      church: church[0]?.name ?? "",
      /** What plays: the church's music, or null for Porchbook's quiet prayer music. */
      audioUrl,
      /** "upload" · "link" · "" (Porchbook's own music). */
      kind: row?.audio_file ? ("upload" as const) : row?.audio_url ? ("link" as const) : ("" as const),
      name: row?.audio_name ?? "",
      /** An old YouTube choice (before 11 Dec 2026): it can't play in the background, so the built-in music plays. */
      oldYoutube: !audioUrl && Boolean(row?.video_id),
      founder,
    };
  });

export const setPrayer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = asRecord(input);
    return {
      url: typeof raw.url === "string" ? clip(raw.url, 500) : "",
      seed: parseSeed(raw),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await touchProfile(sql, context.userId, data.seed);
    await ensurePrayer(sql);
    if (!(await founderFlag(sql, context.userId))) {
      noteAttempt(context.userId, "prayer", "Tried to change the prayer music.");
      return { ok: false as const, error: "Only an admin can set the prayer music." };
    }
    const old = await sql.query<{ audio_file: string | null }>("select audio_file from prayer_track where id = 1 and porch_id = my_porch($1)", [context.userId]);
    const { deleteStored } = await import("@/lib/porch/stored-file.server");
    if (!data.url) {
      // Remove: Porchbook's own quiet prayer music plays again.
      await sql`delete from prayer_track where id = 1 and porch_id = my_porch(${context.userId})`;
      if (old[0]?.audio_file) await deleteStored(old[0].audio_file).catch(() => undefined);
      return { ok: true as const };
    }
    const checked = await checkSoundLink(data.url);
    if (!checked.ok) return { ok: false as const, error: checked.error };
    await sql`
      insert into prayer_track (porch_id, id, video_id, start_at, audio_url, audio_file, audio_name, audio_at, updated_at)
      values (my_porch(${context.userId}), 1, null, 0, ${checked.url}, null, ${checked.name}, now(), now())
      on conflict (porch_id, id) do update
        set video_id = null, start_at = 0, audio_url = excluded.audio_url, audio_file = null,
            audio_name = excluded.audio_name, audio_at = now(), updated_at = now()
    `;
    if (old[0]?.audio_file) await deleteStored(old[0].audio_file).catch(() => undefined);
    return { ok: true as const };
  });

/** After an upload (api/prayer-music): the church's prayer music becomes that file. */
export async function savePrayerUpload(sql: Awaited<ReturnType<typeof getSql>>, userId: string, stored: string, name: string) {
  await ensurePrayer(sql);
  const old = await sql.query<{ audio_file: string | null }>("select audio_file from prayer_track where id = 1 and porch_id = my_porch($1)", [userId]);
  await sql`
    insert into prayer_track (porch_id, id, video_id, start_at, audio_url, audio_file, audio_name, audio_at, updated_at)
    values (my_porch(${userId}), 1, null, 0, null, ${stored}, ${name}, now(), now())
    on conflict (porch_id, id) do update
      set video_id = null, start_at = 0, audio_url = null, audio_file = excluded.audio_file,
          audio_name = excluded.audio_name, audio_at = now(), updated_at = now()
  `;
  if (old[0]?.audio_file && old[0].audio_file !== stored) {
    const { deleteStored } = await import("@/lib/porch/stored-file.server");
    await deleteStored(old[0].audio_file).catch(() => undefined);
  }
}

export async function isPorchAdmin(sql: Awaited<ReturnType<typeof getSql>>, userId: string) {
  return founderFlag(sql, userId);
}
