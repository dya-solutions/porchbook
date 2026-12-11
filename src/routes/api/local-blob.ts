import { createFileRoute } from "@tanstack/react-router";

// 12 Dec 2026: a stand-in for Vercel Blob's upload address, for test computers only (no Blob store).
// The browser's own Blob library sends files here exactly as it would to Vercel, with an address
// Porchbook signed (direct-upload.server.ts). It checks that signature, the file, its type and size
// the way Blob does. Online (Blob connected, or on Vercel) it refuses everything.

const fail = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status, headers: { "cache-control": "no-store" } });

export const Route = createFileRoute("/api/local-blob")({
  server: {
    handlers: {
      PUT: async ({ request }) => {
        const files = await import("@/lib/porch/stored-file.server");
        if (process.env.VERCEL || files.storeMode() === "blob") return fail(404, "not_found", "Not here.");
        const url = new URL(request.url);
        const pathname = url.searchParams.get("pathname") ?? "";
        const { checkLocalPut, keepLocalPut } = await import("@/lib/porch/direct-upload.server");
        const scope = checkLocalPut(pathname, url.searchParams.get("vercel-blob-delegation") ?? "", url.searchParams.get("vercel-blob-signature") ?? "");
        if (typeof scope === "string") return fail(403, "forbidden", scope);
        const type = (request.headers.get("x-content-type") ?? "").toLowerCase();
        if (!scope.types.includes(type)) return fail(400, "content_type_not_allowed", `${type || "no type"} is not allowed`);
        if (request.headers.get("x-vercel-blob-access") !== "private") return fail(400, "bad_request", "Uploads must be private.");
        const said = Number(request.headers.get("content-length") ?? request.headers.get("x-content-length") ?? 0);
        if (said > scope.maxBytes) return fail(400, "file_too_large", "File is too large.");
        const bytes = new Uint8Array(await request.arrayBuffer());
        if (!bytes.length) return fail(400, "bad_request", "Nothing arrived.");
        if (bytes.length > scope.maxBytes) return fail(400, "file_too_large", "File is too large.");
        await keepLocalPut(pathname, bytes, type);
        const at = `${url.origin}/api/local-blob/${pathname}`;
        return Response.json({ url: at, downloadUrl: at, pathname, contentType: type, contentDisposition: "inline", etag: `"${bytes.length}"` });
      },
    },
  },
});
