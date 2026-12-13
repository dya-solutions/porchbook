import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";


function boolish(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "t" || value === "true";
}


/** Whether the signed-in viewer is the founder (shows the reset control). */
export const amIFounder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const me = await sql.query<{ is_founder: boolean }>(
      "select is_porch_admin($1) as is_founder",
      [context.userId],
    );
    return { founder: boolish(me[0]?.is_founder) };
  });
