#!/usr/bin/env node
// 22 Dec 2026: the build, in three steps with one update number (PORCH_BUILD_ID):
//   1. build the app (vite)
//   2. apply migrations/*.sql (scripts/migrate.mjs; only on Vercel)
//   3. set the database up for this update (scripts/setup-on-update.mjs; only on Vercel), so the
//      server never has to do it when it wakes up after a quiet spell.
import { spawnSync } from "node:child_process";

const env = { ...process.env, PORCH_BUILD_ID: process.env.PORCH_BUILD_ID || Date.now().toString(36) };
function step(command, { mustWork }) {
  const result = spawnSync(command, { stdio: "inherit", shell: true, env });
  if (result.status !== 0 && mustWork) process.exit(result.status ?? 1);
}
step("node scripts/with-app-env.mjs vite build", { mustWork: true });
step("npm run db:migrate", { mustWork: true });
// Never fails the build: if it can't finish, the first wake after the update does the set-up instead.
step("node scripts/setup-on-update.mjs", { mustWork: false });
