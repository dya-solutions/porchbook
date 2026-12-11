import { createFileRoute } from "@tanstack/react-router";
import { auth } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import { bookFromFile } from "@/lib/porch/pdf-book.server";

const KEPT = new Set(["bible", "devotion", "notebook"]);
/** 12 Dec 2026: what a church book can be uploaded as (8 MB at most, as before). */
export const BOOK_MAX_BYTES = 8_000_000;
const BOOK_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  epub: "application/epub+zip",
  txt: "text/plain",
  text: "text/plain",
};

export const Route = createFileRoute("/api/read-pdf")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const headers = new Headers(request.headers);
        const token = url.searchParams.get("t");
        if (token && !headers.get("authorization")) headers.set("authorization", `Bearer ${token}`);
        const session = await auth.api.getSession({ headers });
        if (!session?.user) return new Response("Sign in to read this.", { status: 401 });
        const key = url.searchParams.get("key") ?? "";
        if (!key || key.length > 40) return new Response("That book is not here.", { status: 404 });
        const sql = await getSql();
        // The sign-in may come from the link (?t=), so tell the database lock who is asking here.
        const { runAsUser } = await import("@/lib/db");
        const pdf = await runAsUser(session.user.id, async () => {
          const rows = await sql.query<{ pdf: string | null }>("select pdf from read_docs where key = $1 and porch_id = my_porch($2)", [key, session.user.id]);
          return rows[0]?.pdf ?? null;
        });
        if (!pdf) return new Response("That PDF is not here yet.", { status: 404 });
        // From Blob storage (or the database, for a PDF not yet moved).
        const { storedResponse } = await import("@/lib/porch/stored-file.server");
        return storedResponse(pdf, "application/pdf", "private, no-store");
      },
      POST: async ({ request }) => {
        // 12 Dec 2026: the file goes straight to storage (direct-upload.server.ts: start, sign, saved),
        // never through here (Vercel limits a request to 4.5 MB). Same checks as before: admins only,
        // a PDF, Word, EPUB or text file, 8 MB at most, into one of the church's own books.
        const { directUploadPost, keepUpload, dropUpload } = await import("@/lib/porch/direct-upload.server");
        const sql = await getSql();
        const bookKey = (body: Record<string, unknown>) => String(body.key ?? "").trim().slice(0, 40);
        const bookThere = async (userId: string, key: string) =>
          Boolean(key && !KEPT.has(key) && (await sql.query("select 1 from read_docs where key = $1 and porch_id = my_porch($2)", [key, userId])).length);
        return directUploadPost(request, {
          who: async (req) => {
            const session = await auth.api.getSession({ headers: req.headers });
            if (!session?.user) return Response.json({ ok: false, error: "Sign in." }, { status: 401 });
            const me = await sql.query<{ is_founder: boolean }>("select is_porch_admin($1) as is_founder", [session.user.id]);
            const flag = me[0]?.is_founder;
            const founder = flag === true || String(flag) === "t" || String(flag) === "true" || String(flag) === "1";
            if (!founder) return Response.json({ ok: false, error: "Only the pastor can add a book." }, { status: 403 });
            return session.user.id;
          },
          kind: async (userId) => {
            const porch = await sql.query<{ id: number | null }>("select my_porch($1) as id", [userId]);
            const id = Number(porch[0]?.id ?? 0);
            return id ? { folder: `read/p${id}`, types: BOOK_TYPES, maxBytes: BOOK_MAX_BYTES } : null;
          },
          wrongType: "Use a PDF, Word, EPUB, or text file.",
          tooBig: "That file is too large: 8 MB at most.",
          start: async (userId, body) => ((await bookThere(userId, bookKey(body))) ? null : "Open one of your books, then choose a file."),
          saved: async (userId, file) => {
            const key = bookKey(file.body);
            if (!(await bookThere(userId, key))) return { ok: false, error: "That book is not here.", status: 404 };
            const head = String.fromCharCode(...file.bytes.slice(0, 5));
            if (file.ext === "pdf" && !head.startsWith("%PDF")) return { ok: false, error: "That file isn't a PDF." };
            if ((file.ext === "docx" || file.ext === "epub") && !head.startsWith("PK")) return { ok: false, error: `That file isn't a ${file.ext === "docx" ? "Word" : "EPUB"} file.` };
            const book = await bookFromFile(`book.${file.ext}`, Buffer.from(file.bytes), file.ext === "pdf" ? "book" : "plain");
            if ("error" in book) return { ok: false, error: book.error };
            // A PDF is kept (in Blob online); other files only give their text, so they aren't kept.
            let pdf = "";
            if (file.ext === "pdf") pdf = await keepUpload(file.pathname, file.kind.folder, file.bytes, "application/pdf");
            else await dropUpload(file.pathname);
            const old = await sql.query<{ pdf: string | null }>("select pdf from read_docs where key = $1 and porch_id = my_porch($2)", [key, userId]);
            await sql`update read_docs set pdf = ${pdf}, body = ${book.body} where key = ${key} and porch_id = my_porch(${userId})`;
            if (old[0]?.pdf && old[0].pdf !== pdf) {
              const { deleteStored } = await import("@/lib/porch/stored-file.server");
              await deleteStored(old[0].pdf).catch(() => undefined);
            }
            return { ok: true, body: book.body };
          },
        });
      },
    },
  },
});
