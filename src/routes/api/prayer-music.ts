import { createFileRoute } from "@tanstack/react-router";
import { auth } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import { ensurePrayer, isPorchAdmin, savePrayerUpload } from "@/lib/porch/rhema";

// 11 Dec 2026: a church's own prayer music.
//
// POST (admins): the phone sends the file in pieces of at most 3 MB (a request to Porchbook online
//   may be at most 4.5 MB). When the last piece arrives the pieces are joined, checked to be a real
//   MP3/M4A, kept in storage (private Blob online) and become the church's prayer music.
//   ?id=<upload id>&part=<0…>&of=<pieces>, headers x-file-name and x-file-type.
// GET (members): the church's music, for the one background player. Online it hands the phone a
//   short-lived signed address in the private store; on a test computer it serves the file itself,
//   in pieces (Range), which iPhones need for sound.

export const PRAYER_MAX_BYTES = 10 * 1024 * 1024;
const PART_MAX = 3 * 1024 * 1024;

function soundType(name: string, type: string, bytes?: Uint8Array): string | null {
  const lower = name.toLowerCase();
  const head = bytes ? String.fromCharCode(...bytes.slice(0, 12)) : "";
  if (bytes) {
    const mp3 = head.startsWith("ID3") || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
    const m4a = head.slice(4, 8) === "ftyp";
    if (mp3) return "audio/mpeg";
    if (m4a) return "audio/mp4";
    return null;
  }
  if (lower.endsWith(".mp3") || type === "audio/mpeg" || type === "audio/mp3") return "audio/mpeg";
  if (lower.endsWith(".m4a") || lower.endsWith(".aac") || type === "audio/mp4" || type === "audio/x-m4a" || type === "audio/m4a" || type === "audio/aac") return "audio/mp4";
  return null;
}

async function ensureParts(sql: Awaited<ReturnType<typeof getSql>>) {
  await sql`
    create table if not exists prayer_upload_parts (
      upload_id text not null,
      user_id text not null,
      part integer not null,
      data text not null,
      created_at timestamptz not null default now(),
      primary key (upload_id, part)
    )
  `;
  // Pieces of an upload that never finished are cleared after a day.
  await sql`delete from prayer_upload_parts where created_at < now() - interval '1 day'`;
}

export const Route = createFileRoute("/api/prayer-music")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user) return new Response("Sign in first.", { status: 401 });
        const sql = await getSql();
        await ensurePrayer(sql);
        const rows = await sql.query<{ audio_file: string | null }>("select audio_file from prayer_track where id = 1 and porch_id = my_porch($1)", [session.user.id]);
        const stored = rows[0]?.audio_file;
        if (!stored) return new Response("No prayer music uploaded.", { status: 404 });
        const files = await import("@/lib/porch/stored-file.server");
        if (files.isStoredInBlob(stored) && files.storeMode() === "blob") {
          const signed = await files.signedDownload(stored).catch(() => null);
          if (signed) return Response.redirect(signed, 302);
        }
        const file = await files.readStored(stored, "audio/mpeg").catch(() => null);
        if (!file) return new Response("That music is missing.", { status: 404 });
        const total = file.bytes.length;
        const match = request.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
        if (match) {
          const start = match[1] ? Number(match[1]) : 0;
          // At most 2 MB a piece: the phone asks for the next piece as it plays.
          const end = Math.min(match[2] ? Number(match[2]) : total - 1, start + 2 * 1024 * 1024 - 1, total - 1);
          if (start >= total) return new Response(null, { status: 416, headers: { "content-range": `bytes */${total}` } });
          return new Response(new Uint8Array(file.bytes.slice(start, end + 1)), {
            status: 206,
            headers: {
              "content-type": file.mime,
              "content-range": `bytes ${start}-${end}/${total}`,
              "accept-ranges": "bytes",
              "cache-control": "private, max-age=31536000, immutable",
            },
          });
        }
        return new Response(new Uint8Array(file.bytes), {
          headers: { "content-type": file.mime, "accept-ranges": "bytes", "cache-control": "private, max-age=31536000, immutable" },
        });
      },
      POST: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user) return Response.json({ ok: false, error: "Sign in first." }, { status: 401 });
        const userId = session.user.id;
        const sql = await getSql();
        if (!(await isPorchAdmin(sql, userId))) return Response.json({ ok: false, error: "Only an admin can upload the prayer music." }, { status: 403 });
        const params = new URL(request.url).searchParams;
        const id = (params.get("id") ?? "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40);
        const part = Number(params.get("part"));
        const of = Number(params.get("of"));
        const name = decodeURIComponent(request.headers.get("x-file-name") ?? "prayer-music.mp3").replace(/[\r\n]/g, "").slice(0, 80);
        const type = (request.headers.get("x-file-type") ?? "").toLowerCase();
        if (!id || !Number.isInteger(part) || !Number.isInteger(of) || part < 0 || of < 1 || part >= of || of > Math.ceil(PRAYER_MAX_BYTES / PART_MAX)) {
          return Response.json({ ok: false, error: "That upload got mixed up. Try again." }, { status: 400 });
        }
        if (!soundType(name, type)) return Response.json({ ok: false, error: "Use an MP3 or M4A sound file." }, { status: 400 });
        const bytes = new Uint8Array(await request.arrayBuffer());
        if (!bytes.length || bytes.length > PART_MAX) return Response.json({ ok: false, error: "That upload got mixed up. Try again." }, { status: 400 });
        await ensureParts(sql);
        await sql`
          insert into prayer_upload_parts (upload_id, user_id, part, data)
          values (${id}, ${userId}, ${part}, ${Buffer.from(bytes).toString("base64")})
          on conflict (upload_id, part) do update set data = excluded.data, created_at = now()
        `;
        const have = await sql.query<{ n: string }>("select count(*)::text as n from prayer_upload_parts where upload_id = $1 and user_id = $2", [id, userId]);
        if (Number(have[0]?.n ?? 0) < of) return Response.json({ ok: true, done: false });
        // The last piece: join them, check it's really a sound file, keep it.
        const parts = await sql.query<{ data: string }>("select data from prayer_upload_parts where upload_id = $1 and user_id = $2 order by part", [id, userId]);
        await sql`delete from prayer_upload_parts where upload_id = ${id}`;
        const whole = Buffer.concat(parts.map((row) => Buffer.from(row.data, "base64")));
        if (whole.length > PRAYER_MAX_BYTES) return Response.json({ ok: false, error: "That file is too large: 10 MB at most." }, { status: 413 });
        const mime = soundType(name, type, new Uint8Array(whole));
        if (!mime) return Response.json({ ok: false, error: "That file isn't an MP3 or M4A sound file Porchbook can play." }, { status: 400 });
        const porch = await sql.query<{ id: number }>("select my_porch($1) as id", [userId]);
        const { storeFile } = await import("@/lib/porch/stored-file.server");
        const stored = await storeFile(`prayer/p${porch[0]?.id ?? 0}`, new Uint8Array(whole), mime);
        await savePrayerUpload(sql, userId, stored, name);
        return Response.json({ ok: true, done: true });
      },
    },
  },
});
