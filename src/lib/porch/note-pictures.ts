import { getSql } from "@/lib/db";
import { setupDone } from "@/lib/setup-state";

/**
 * Pictures inside notes. Each one is kept on its own (the note only holds its code),
 * under a long random name that only the note knows.
 */

type Sql = Awaited<ReturnType<typeof getSql>>;
let preparing: Promise<void> | null = null;

export function ensureNotePictures(sql: Sql) {
  if (setupDone()) return Promise.resolve(); // 22 Dec 2026: already done at this update (setup-all.server.ts)
  preparing ??= (async () => {
    await sql.query(`create table if not exists note_pictures (
      id text primary key,
      user_id text not null,
      picture text not null,
      created_at timestamptz not null default now()
    )`);
  })().catch((error) => {
    preparing = null;
    throw error;
  });
  return preparing;
}


