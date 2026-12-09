import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { shown } from "@/lib/porch/on-hold";

/** Stage 8: the person's own recent calls (Calls page). Nobody else's. */
export const myCalls = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    if (!shown("calls")) return { ok: false as const, calls: [] };
    const { callHistory } = await import("@/lib/porch/line-server.server");
    return { ok: true as const, calls: await callHistory(context.userId, 80) };
  });
