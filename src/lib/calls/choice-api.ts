// R7: the Platform page's "Calls" switch (platform owners only; anyone else is refused and noted).
import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { isPlatformOwner } from "@/lib/porch/platform";
import { noteAttempt } from "@/lib/porch/guard.server";
import { callsEngine, setCallsEngine, type CallsEngine } from "./choice.server";

export const callsChoice = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    if (!(await isPlatformOwner(sql, context.userId))) return { ok: false as const, error: "Only Porchbook's owners choose this." };
    return { ok: true as const, engine: await callsEngine(sql) };
  });

export const chooseCalls = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const engine = (input as { engine?: unknown } | null)?.engine;
    return { engine: (engine === "new" ? "new" : "current") as CallsEngine };
  })
  .handler(async ({ data, context }) => {
    const sql = await getSql();
    if (!(await isPlatformOwner(sql, context.userId))) {
      noteAttempt(context.userId, "platform", "Tried to switch everyone's calls.");
      return { ok: false as const, error: "Only Porchbook's owners choose this." };
    }
    await setCallsEngine(sql, data.engine, context.userId);
    return { ok: true as const, engine: data.engine };
  });
