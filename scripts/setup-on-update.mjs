#!/usr/bin/env node
// 22 Dec 2026 (JT: "move all database set-up and repair jobs into the update/build step"): during
// Vercel's build, set the live database up for this update: tables, church tagging and locks, the
// owner list, and every screen's own set-up (src/lib/db.ts → setupPorches + setup-all.server.ts).
// It leaves a stamp with this update's number; the new version's server then only reads the stamp
// when it wakes. Safe to run again. On this computer it does nothing (LIVE GUARD).
//
// It loads the app's own set-up code through Vite (the same code the server runs), so there is only
// one copy of the set-up.
const hasDatabase = Object.entries(process.env).some(([k, v]) => k === "DATABASE_URL" ? Boolean(v?.trim()) : /^postgres(ql)?:\/\//.test(v?.trim() ?? ""));
if (!process.env.VERCEL || !hasDatabase) {
  console.log("[setup] not on Vercel with a database: skipping (the server sets itself up when it starts).");
  process.exit(0);
}
const started = Date.now();
let server;
try {
  const { createServer } = await import("vite");
  server = await createServer({
    configFile: "vite.config.ts",
    appType: "custom",
    logLevel: "warn",
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  const db = await server.ssrLoadModule("/src/lib/db.ts");
  await db.ensureDbReady();
  console.log(`[setup] the database is set up for update ${process.env.PORCH_BUILD_ID} (${Math.round((Date.now() - started) / 100) / 10} s).`);
} catch (error) {
  const message = String(error instanceof Error ? error.message : error).replace(/postgres(ql)?:\/\/\S+/g, "<database>");
  console.warn(`[setup] couldn't finish (${message.slice(0, 300)}). The first wake after this update will do it instead.`);
} finally {
  await server?.close().catch(() => undefined);
}
process.exit(0);
