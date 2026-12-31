// 22 Dec 2026 (JT: "move all database set-up and repair jobs into the update/build step"): every
// screen's own database set-up, in one place, run once per update by db.ts (during Vercel's build, or
// else at the first wake after an update), after setupPorches. Each set-up is safe to run again.
// Afterwards every set-up function sees setupDone() and returns at once, so a wake-up or a visit no
// longer sends set-up statements to the database.
//
// A new set-up function belongs in this list too (and starts with `if (setupDone()) return;`).
import type { Sql } from "@/lib/db";

export async function setupEverything(sql: Sql): Promise<void> {
  const steps: Array<[string, () => Promise<unknown>]> = [
    ["read", async () => (await import("@/lib/porch/read")).ready(sql)],
    ["notebook", async () => (await import("@/lib/porch/notebook-sync")).ensure(sql)],
    ["devotionals", async () => (await import("@/lib/porch/devotionals")).ensure(sql)],
    ["demo bibles", async () => (await import("@/lib/porch/demo-bibles")).ensure(sql)],
    ["note pictures", async () => (await import("@/lib/porch/note-pictures")).ensureNotePictures(sql)],
    ["posts", async () => (await import("@/lib/porch/api")).ensurePostPhoto(sql)],
    ["chat", async () => (await import("@/lib/porch/chat")).ensureChat(sql)],
    ["faces", async () => (await import("@/lib/porch/faces")).ensureFaces(sql)],
    ["presence", async () => (await import("@/lib/porch/presence")).ensure(sql)],
    ["membership", async () => (await import("@/lib/porch/membership")).ensure(sql)],
    ["joining and branches", async () => (await import("@/lib/porch/porch-join")).ensure(sql)],
    ["public page", async () => (await import("@/lib/porch/public-porch")).ensurePublic(sql)],
    ["manage", async () => (await import("@/lib/porch/manage")).ensure(sql)],
    ["church storage", async () => (await import("@/lib/porch/church-storage.server")).ensureAllowance(sql)],
    ["words", async () => (await import("@/lib/porch/words")).ensure(sql)],
    ["roll", async () => (await import("@/lib/porch/roll")).ensureRoll(sql)],
    ["groups", async () => (await import("@/lib/porch/groups")).ensureGroups(sql)],
    ["group leaders", async () => (await import("@/lib/porch/groups")).ensureLeaders(sql)],
    ["group accounts", async () => (await import("@/lib/porch/groups")).ensureAccounts(sql)],
    ["events", async () => (await import("@/lib/porch/events")).ensure(sql)],
    ["serve", async () => (await import("@/lib/porch/serve")).ensureServe(sql)],
    ["offices", async () => (await import("@/lib/porch/offices")).ensureOffices(sql, "")],
    ["office teams", async () => (await import("@/lib/porch/office-desk")).ensure(sql, "")],
    ["porch market", async () => (await import("@/lib/porch/market")).ensureMarket(sql)],
    ["rhemaclip", async () => (await import("@/lib/porch/rhema")).ensureRhema(sql)],
    ["prayer music", async () => (await import("@/lib/porch/rhema")).ensurePrayer(sql)],
    ["button sound", async () => (await import("@/lib/porch/button-sound")).ensure(sql)],
    ["message sound", async () => (await import("@/lib/porch/message-sound")).ensure(sql)],
    ["faq", async () => (await import("@/lib/porch/faq")).ensure(sql)],
    ["feedback", async () => (await import("@/lib/porch/trouble")).ready(sql)],
    ["problem log", async () => (await import("@/lib/porch/client-problems")).ensure(sql)],
    ["abuse limits", async () => (await import("@/lib/porch/abuse-limits.server")).ensure(sql)],
    ["password codes", async () => (await import("@/lib/porch/forgot-password")).ensure(sql)],
    ["call line", async () => (await import("@/lib/porch/line-server.server")).ensureLine(sql)],
    ["old call rings", async () => (await import("@/lib/porch/call-ask")).ensureCallRing(sql)],
    ["connections", async () => (await import("@/lib/porch/connections.server")).ensureConnections(sql)],
    ["activity counts", async () => (await import("@/lib/porch/activity.server")).ensureActivity(sql)],
    ["platform flags", async () => (await import("@/lib/porch/platform-flags.server")).ensurePlatformFlags(sql)],
  ];
  for (const [name, run] of steps) {
    try {
      if (process.env.PORCH_SETUP_TRACE) console.log(`[setup] ${name}…`);
      await run();
    } catch (error) {
      throw new Error(`Set-up "${name}" failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
