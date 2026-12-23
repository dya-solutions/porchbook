import { createFileRoute } from "@tanstack/react-router";
import { auth } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import { ensurePrayer, isPorchAdmin, savePrayerUpload } from "@/lib/porch/rhema";

// 11 Dec 2026: a church's own prayer music.
//
// POST (admins): the phone sends the file straight to storage (direct-upload.server.ts: start, sign,
//   saved). It is then checked to be a real MP3/M4A of at most 20 MB (10 MB until JT raised it, 12 Dec 2026) before it becomes the music.
// GET (members): the church's music, for the one background player. Online it hands the phone a
//   short-lived signed address in the private store; on a test computer it serves the file itself,
//   in pieces (Range), which iPhones need for sound.

export const PRAYER_MAX_BYTES = 20 * 1024 * 1024;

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
        if (files.isStoredInBlob(stored) && (files.storeMode() === "blob" || files.storeMode() === "r2")) {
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
        // 12 Dec 2026: the file goes straight to storage (direct-upload.server.ts), never through here.
        const { directUploadPost } = await import("@/lib/porch/direct-upload.server");
        const sql = await getSql();
        return directUploadPost(request, {
          who: async (req) => {
            const session = await auth.api.getSession({ headers: req.headers });
            if (!session?.user) return Response.json({ ok: false, error: "Sign in first." }, { status: 401 });
            if (!(await isPorchAdmin(sql, session.user.id))) return Response.json({ ok: false, error: "Only an admin can upload the prayer music." }, { status: 403 });
            return session.user.id;
          },
          kind: async (userId) => {
            const porch = await sql.query<{ id: number | null }>("select my_porch($1) as id", [userId]);
            const id = Number(porch[0]?.id ?? 0);
            return id ? { folder: `prayer/p${id}`, types: { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/mp4" }, maxBytes: PRAYER_MAX_BYTES } : null;
          },
          wrongType: "Use an MP3 or M4A sound file.",
          tooBig: "That file is too large: 20 MB at most. Try a shorter song, or save the MP3 at a lower quality (128 kbps is plenty). It plays round and round, so a few minutes is enough.",
          replacing: async (userId) => (await sql.query<{ audio_file: string | null }>("select audio_file from prayer_track where id = 1 and porch_id = my_porch($1)", [userId]))[0]?.audio_file ?? null,
          saved: async (userId, file) => {
            const mime = soundType(file.name, "", file.bytes);
            if (!mime) return { ok: false, error: "That file isn't an MP3 or M4A sound file Porchbook can play." };
            const { keepUpload } = await import("@/lib/porch/direct-upload.server");
            const stored = await keepUpload(file.pathname, file.kind.folder, file.bytes, mime);
            await savePrayerUpload(sql, userId, stored, file.name || "Prayer music");
            return { ok: true, done: true };
          },
        });
      },
    },
  },
});
