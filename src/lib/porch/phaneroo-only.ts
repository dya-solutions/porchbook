// 7 Dec 2026 (audit items A01–A04): My 20, Transport, the H.O.O board and the Missions office's
// "Message the My 20s" were built for Phaneroo Ministries Mbarara alone (its "31st Night of Prayer",
// its pickup points, its office structure). Until they're made to work for any church, only Phaneroo
// sees them: no other church sees them or can switch them on, and their server functions refuse.
import { getSql } from "@/lib/db";

/** Phaneroo Ministries Mbarara is church number one (on this computer and online). */
export const PHANEROO_PORCH_ID = 1;

/** Tour doors only Phaneroo has. */
export const PHANEROO_ONLY_DOORS = ["my20", "transport"] as const;

/** True when the person belongs to Phaneroo Ministries Mbarara. */
export async function inPhaneroo(userId: string): Promise<boolean> {
  if (!userId) return false;
  const sql = await getSql();
  const rows = await sql.query<{ yes: unknown }>("select church_of($1) = $2 as yes", [userId, PHANEROO_PORCH_ID]);
  return rows[0]?.yes === true || rows[0]?.yes === "t";
}

/** Stop here unless the person belongs to Phaneroo (the screens never offer it to anyone else). */
export async function requirePhaneroo(userId: string): Promise<void> {
  if (!(await inPhaneroo(userId))) throw new Error("This is only for Phaneroo Ministries Mbarara.");
}
