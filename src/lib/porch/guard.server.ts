import { getSql } from "@/lib/db";

// 7 Dec 2026: blocked attempts are only recorded in our own database (guard_attempts). They used to be
// emailed to the original creator's personal address through formsubmit.co; that's switched off.

/** Record a blocked attempt (in our own database only). Never throws. */
export function noteAttempt(userId: string | null, kind: string, detail: string): void {
  void record(userId, kind.slice(0, 40), detail.slice(0, 240));
}

async function record(userId: string | null, kind: string, detail: string) {
  try {
    const sql = await getSql();
    await sql`
      insert into guard_attempts (user_id, kind, detail)
      values (${userId}, ${kind}, ${detail})
    `;
  } catch {
    // A failed note must not stop the porch.
  }
}
