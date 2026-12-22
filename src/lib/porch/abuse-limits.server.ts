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
  /** R8 (22 Dec 2026): wrong passwords for one email from one device in 15 minutes, then a pause. */
  wrongPerEmailDevice: 8,
  /** Wrong passwords from one device, to any emails, in 15 minutes (someone trying many accounts). */
  wrongPerDevice: 30,
} as const;

/** How long a pause after too many wrong passwords lasts. */
export const WRONG_PAUSE_MINUTES = 15;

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

/* ---------- R8 (22 Dec 2026): a pause after too many wrong passwords ----------
   Counted per email AND device together, so someone typing wrong passwords for a member's email on
   their own phone pauses only themselves: the member can still log in on their own phone. A device
   that tries many different emails is paused too. A right password, or a new password set with an
   email code, clears that email's count. */
const pair = (email: string, device: string) => `p:${email.trim().toLowerCase()}|${device}`;

/** True when this email is paused on this device (or the device is paused) after too many wrong passwords. */
export async function signInPaused(email: string, device: string): Promise<boolean> {
  await ensure();
  const sql = await getSql();
  const who = [pair(email, device), ...(device ? [`d:${device}`] : [])];
  return asOwner(async () => {
    const rows = await sql.query<{ who: string; n: number }>(
      `select who, count(*)::int as n from abuse_limits where kind = 'wrong-password' and who = any($1) and at > now() - interval '${WRONG_PAUSE_MINUTES} minutes' group by who`,
      [who],
    );
    const count = (key: string) => Number(rows.find((row) => row.who === key)?.n ?? 0);
    return count(who[0]) >= LIMITS.wrongPerEmailDevice || (Boolean(device) && count(`d:${device}`) >= LIMITS.wrongPerDevice);
  });
}

/** Note one wrong password for this email on this device. */
export async function noteWrongPassword(email: string, device: string): Promise<void> {
  await ensure();
  const sql = await getSql();
  await asOwner(async () => {
    await sql.query("delete from abuse_limits where at < now() - interval '1 day'");
    for (const key of [pair(email, device), ...(device ? [`d:${device}`] : [])]) {
      await sql.query("insert into abuse_limits (kind, who) values ('wrong-password', $1)", [key]);
    }
  });
}

/** Forget the wrong passwords for this email: on this device after a right password, or everywhere after a reset. */
export async function clearWrongPasswords(email: string, device?: string): Promise<void> {
  await ensure();
  const sql = await getSql();
  await asOwner(() =>
    device === undefined
      ? sql.query("delete from abuse_limits where kind = 'wrong-password' and who like $1", [`${pair(email, "")}%`])
      : sql.query("delete from abuse_limits where kind = 'wrong-password' and who = $1", [pair(email, device)]),
  );
}
