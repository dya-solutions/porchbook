// The small platform_flags table (name → value). It holds the update stamp (db.ts). It was first made
// for R7's calls switch; that switch went with the old calls (30 Dec 2026), the table stays.
import type { Sql } from "@/lib/db";
import { setupDone } from "@/lib/setup-state";

let ready: Promise<void> | null = null;
export function ensurePlatformFlags(sql: Sql) {
  if (setupDone()) return Promise.resolve(); // already done at this update (setup-all.server.ts)
  ready ??= sql
    .query(
      `create table if not exists platform_flags (
         name text primary key,
         value text not null,
         set_by text,
         set_at timestamptz not null default now()
       )`,
    )
    .then(() => undefined)
    .catch((error) => {
      ready = null;
      throw error;
    });
  return ready;
}
