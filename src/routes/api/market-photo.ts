import { createFileRoute } from "@tanstack/react-router";
import { getSql, runAsUser } from "@/lib/db";

/**
 * A Porch Market photo (24 Dec 2026). Opens only with a link signed for the signed-in person
 * (lib/porch/file-links.server.ts), and only while the photo's post is in their own church: the
 * database lock returns no row for anyone else (another church, a branch or main church, no church).
 */
export const Route = createFileRoute("/api/market-photo")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { checkFileLink, privateCache, refuse } = await import("@/lib/porch/file-links.server");
        const id = Number(new URL(request.url).searchParams.get("id"));
        if (!Number.isInteger(id) || id <= 0) return refuse({ status: 404, why: "That photo isn't here." });
        const check = await checkFileLink(request, "market", String(id));
        if (!check.ok) return refuse(check);
        const sql = await getSql();
        const rows = await runAsUser(check.userId, () =>
          sql.query<{ data: string; mime: string }>(
            "select ph.data, ph.mime from market_photos ph where ph.id = $1 and ph.porch_id = my_porch($2) and in_porch($2, ph.porch_id)",
            [id, check.userId],
          ),
        );
        const row = rows[0];
        if (!row) return refuse({ status: 404, why: "That photo isn't here." });
        const { storedResponse } = await import("@/lib/porch/stored-file.server");
        return storedResponse(row.data, row.mime || "image/jpeg", privateCache(check.secondsLeft));
      },
    },
  },
});
