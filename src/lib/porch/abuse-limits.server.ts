// "Ready for real members" (item 5): limits on how often sign-ups and email codes can be asked for,
// so nobody can use up the 300 emails a day the free Brevo plan gives us.
// Each request is noted against the email address and against the device (its internet address,
// which Vercel always passes on). On this computer, with no internet address, only the email counts.
import { asOwner, getSql } from "@/lib/db";
import { setupDone } from "@/lib/setup-state";
import type { Sql } from "@/lib/db";

/** How many in one hour. */
export const LIMITS = {
  /** Email codes (confirming an email, or resetting a password) to one email address. */
  codesPerEmail: 4,
  /** Email codes asked for from one device, to any addresses. */
  codesPerDevice: 10,
  /** New accounts made from one device. */
  signUpsPerDevice: 5,
  /** Sign-up tries for one email address. */
  signUpsPerEmail: 3,
} as const;

let ready: Promise<void> | null = null;
// 22 Dec 2026: the update set-up passes its own connection (asking getSql() there would wait on itself).
export async function ensure(given?: Sql) {
  if (setupDone()) return; // 22 Dec 2026: already done at this update (setup-all.server.ts)
  ready ??= (async () => {
    const sql = given ?? (await getSql());
    await asOwner(async () => {
      await sql.query(`create table if not exists abuse_limits (
        id bigserial primary key,
        kind text not null,
        who text not null,
        at timestamptz not null default now()
      )`);
      await sql.query("create index if not exists abuse_limits_who on abuse_limits (who, kind, at)");
    });
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

/** The device's internet address from the request, or "" on this computer. */
export function deviceOf(headers: Headers | null | undefined): string {
  const real = headers?.get("x-real-ip")?.trim();
  const forwarded = headers?.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (real || forwarded || "").slice(0, 80);
}

/** The current request's device, from inside a server function. */
export async function currentDevice(): Promise<string> {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    return deviceOf(getRequest()?.headers);
  } catch {
    return "";
  }
}

/**
 * Note one more "codes" or "signups" request. Returns false (and notes nothing) when the email or
 * the device has already asked too often in the last hour.
 */
export async function allowAttempt(kind: "codes" | "signups", email: string, device: string): Promise<boolean> {
  await ensure();
  const sql = await getSql();
  const perEmail = kind === "codes" ? LIMITS.codesPerEmail : LIMITS.signUpsPerEmail;
  const perDevice = kind === "codes" ? LIMITS.codesPerDevice : LIMITS.signUpsPerDevice;
  const who = [`e:${email.trim().toLowerCase()}`, ...(device ? [`d:${device}`] : [])];
  return asOwner(async () => {
    // Old notes are no longer needed.
    await sql.query("delete from abuse_limits where at < now() - interval '1 day'");
    const rows = await sql.query<{ who: string; n: number }>(
      "select who, count(*)::int as n from abuse_limits where kind = $1 and who = any($2) and at > now() - interval '1 hour' group by who",
      [kind, who],
    );
    const count = (key: string) => Number(rows.find((row) => row.who === key)?.n ?? 0);
    if (count(who[0]) >= perEmail) return false;
    if (device && count(`d:${device}`) >= perDevice) return false;
    for (const key of who) await sql.query("insert into abuse_limits (kind, who) values ($1, $2)", [kind, key]);
    return true;
  });
}
