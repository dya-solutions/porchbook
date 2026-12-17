import { createFileRoute } from "@tanstack/react-router";
import { auth } from "@/lib/auth/server";
import { getSql } from "@/lib/db";

// 12 Dec 2026 (JT, Part B): an office's private documents folder (office-desk.ts, OFFICES.md).
// Built on the office book PDFs (office_pdfs) and counted in the church's storage allowance.
//   GET  ?key&part: open one (only that office's team).
//   POST: upload one, straight to storage (direct-upload.server.ts): only the team's Head, Deputy or
//         Secretary. PDF, Word or a picture, 25 MB at most.

export const DOC_MAX_BYTES = 25 * 1024 * 1024;
const DOC_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/** Is the file really what its ending says? */
function looksRight(ext: string, bytes: Uint8Array) {
  const head = String.fromCharCode(...bytes.slice(0, 12));
  if (ext === "pdf") return head.startsWith("%PDF");
  if (ext === "docx") return head.startsWith("PK");
  if (ext === "doc") return bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  if (ext === "jpg" || ext === "jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8;
  if (ext === "png") return bytes[0] === 0x89 && head.slice(1, 4) === "PNG";
  if (ext === "webp") return head.startsWith("RIFF") && head.slice(8, 12) === "WEBP";
  return false;
}

export const Route = createFileRoute("/api/office-doc")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        // R3 (private files): a link signed for the signed-in person, short-lived, and they must still
        // be on this office's team.
        const url = new URL(request.url);
        const key = url.searchParams.get("key") ?? "";
        const part = url.searchParams.get("part") ?? "";
        const { checkFileLink, refuse } = await import("@/lib/porch/file-links.server");
        const check = await checkFileLink(request, "office-doc", `${key}/${part}`);
        if (!check.ok) return refuse(check);
        const sql = await getSql();
        const { docAccess } = await import("@/lib/porch/office-desk");
        const me = await docAccess(sql, check.userId, key);
        if (!me.office || !me.team) return new Response("Only this office's team can open its documents.", { status: 403 });
        const rows = await sql.query<{ pdf: string; mime: string; name: string }>("select pdf, mime, name from office_pdfs where porch_id = $1 and office_key = $2 and part = $3", [me.porch, key, part]);
        const row = rows[0];
        if (!row?.pdf) return new Response("That document isn't here.", { status: 404 });
        const { storedResponse } = await import("@/lib/porch/stored-file.server");
        const answer = await storedResponse(row.pdf, row.mime || "application/pdf", "private, no-store");
        const headers = new Headers(answer.headers);
        const safe = (row.name || "document").replace(/[^\w .()-]/g, "_").slice(0, 80);
        headers.set("content-disposition", `${url.searchParams.get("download") ? "attachment" : "inline"}; filename="${safe}"`);
        headers.set("x-content-type-options", "nosniff");
        return new Response(answer.body, { status: answer.status, headers });
      },
      POST: async ({ request }) => {
        const { directUploadPost, keepUpload } = await import("@/lib/porch/direct-upload.server");
        const { docAccess } = await import("@/lib/porch/office-desk");
        const sql = await getSql();
        const officeOf = (body: Record<string, unknown>) => (typeof body.key === "string" ? body.key.slice(0, 41) : "");
        const canUpload = async (userId: string, key: string) => {
          const me = await docAccess(sql, userId, key);
          return me.office && me.upload ? me : null;
        };
        return directUploadPost(request, {
          who: async (req) => {
            const session = await auth.api.getSession({ headers: req.headers });
            if (!session?.user) return Response.json({ ok: false, error: "Sign in." }, { status: 401 });
            return session.user.id;
          },
          kind: async (userId) => {
            const porch = await sql.query<{ id: number | null }>("select my_porch($1) as id", [userId]);
            const id = Number(porch[0]?.id ?? 0);
            return id ? { folder: `office/p${id}`, types: DOC_TYPES, maxBytes: DOC_MAX_BYTES } : null;
          },
          wrongType: "Use a PDF, a Word file (.doc or .docx) or a picture (JPG, PNG, WebP).",
          tooBig: "That file is too large: 25 MB at most.",
          start: async (userId, body) => ((await canUpload(userId, officeOf(body))) ? null : "Only the office's head, deputy or secretary uploads documents."),
          saved: async (userId, file) => {
            const key = officeOf(file.body);
            const me = await canUpload(userId, key);
            if (!me) return { ok: false, error: "Only the office's head, deputy or secretary uploads documents.", status: 403 };
            if (!looksRight(file.ext, file.bytes)) return { ok: false, error: "That file isn't what its name says. Try another." };
            const stored = await keepUpload(file.pathname, file.kind.folder, file.bytes, file.mime);
            const part = `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
            const name = (file.name || `document.${file.ext}`).slice(0, 80);
            await sql.query(
              `insert into office_pdfs (porch_id, office_key, part, pdf, name, mime, uploaded_by, uploaded_at, byte_size)
               values ($1, $2, $3, $4, $5, $6, $7, now(), $8)`,
              [me.porch, key, part, stored, name, file.mime, userId, file.bytes.length],
            );
            return { ok: true, part };
          },
        });
      },
    },
  },
});
