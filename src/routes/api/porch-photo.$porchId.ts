import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { ensurePublic } from "@/lib/porch/public-porch";

/** 9 Dec 2026: a porch's photo, as shown on its public page. The link changes with each new photo. */
export const Route = createFileRoute("/api/porch-photo/$porchId")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const id = Number(params.porchId);
        if (!Number.isInteger(id) || id <= 0) return new Response("No photo", { status: 404 });
        const sql = await getSql();
        await ensurePublic(sql);
        const rows = await sql.query<{ mime: string; data: string }>("select mime, data from porch_photo_file($1)", [id]);
        const row = rows[0];
        if (!row) return new Response("No photo", { status: 404 });
        const { storedResponse } = await import("@/lib/porch/stored-file.server");
        return storedResponse(row.data, row.mime || "image/jpeg", "public, max-age=31536000, immutable");
      },
    },
  },
});
