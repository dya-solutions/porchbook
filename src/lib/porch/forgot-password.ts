// "Ready for real members" (item 3): Forgot password. The person types their email, we email a
// 6-digit code through Brevo, and with that code they choose a new password. Every phone they were
// signed in on is signed out. Nobody can learn from this screen whether an email has an account:
// the answer is the same either way.
import { createServerFn } from "@tanstack/react-start";
import { asOwner, getSql, type Sql } from "@/lib/db";
import { setupDone } from "@/lib/setup-state";

const MIN = 8;
const MAX = 128;

function asRecord(input: unknown): Record<string, unknown> {
  return input && typeof input === "object" ? (input as Record<string, unknown>) : {};
}
const cleanEmail = (value: unknown) => (typeof value === "string" ? value.trim().toLowerCase().slice(0, 200) : "");
const yes = (value: unknown) => value === true || value === "t" || value === "true" || value === 1;

async function hashCode(userId: string, code: string) {
  const data = new TextEncoder().encode(`${userId}:${code}:porchbook-reset`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function ensure(sql: Sql) {
  if (setupDone()) return; // 22 Dec 2026: already done at this update (setup-all.server.ts)
  await sql.query(`create table if not exists password_codes (
    user_id text primary key,
    code_hash text not null,
    expires_at timestamptz not null,
    tries integer not null default 0,
    sent_at timestamptz not null default now()
  )`);
}

const SAME_ANSWER = "If an account uses that email, we've sent it a 6-digit code. It works for 15 minutes.";

/** Step 1: email a code (if that email has an account). */
export const sendPasswordCode = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ email: cleanEmail(asRecord(input).email) }))
  .handler(async ({ data }) => {
    if (!/^\S+@\S+\.\S+$/.test(data.email)) return { ok: false as const, error: "Enter a real email address." };
    const { allowAttempt, currentDevice } = await import("@/lib/porch/abuse-limits.server");
    if (!(await allowAttempt("codes", data.email, await currentDevice()))) {
      return { ok: false as const, error: "Too many codes were asked for. Try again in an hour." };
    }
    const sql = await getSql();
    return asOwner(async () => {
      await ensure(sql);
      const users = await sql.query<{ id: string; name: string | null }>('select id, name from "user" where lower(email) = $1', [data.email]);
      const user = users[0];
      if (!user) return { ok: true as const, message: SAME_ANSWER, testCode: "" };
      const last = await sql.query<{ seconds: number }>("select extract(epoch from now() - sent_at)::int as seconds from password_codes where user_id = $1", [user.id]);
      if (last[0] && Number(last[0].seconds) < 45) return { ok: false as const, error: "A code was just sent. Wait a minute before asking again." };
      const bytes = new Uint32Array(1);
      crypto.getRandomValues(bytes);
      const code = String(bytes[0] % 1_000_000).padStart(6, "0");
      const { sendCodeEmail } = await import("@/lib/porch/email.server");
      const sent = await sendCodeEmail(data.email, user.name ?? "", code, "reset");
      if (!sent.ok) return { ok: false as const, error: sent.error };
      await sql.query(
        `insert into password_codes (user_id, code_hash, expires_at, tries, sent_at)
         values ($1, $2, now() + interval '15 minutes', 0, now())
         on conflict (user_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, tries = 0, sent_at = now()`,
        [user.id, await hashCode(user.id, code)],
      );
      // Test mode only (this computer with no Brevo key; never online): the code shows on screen.
      return { ok: true as const, message: SAME_ANSWER, testCode: sent.how === "test" ? code : "" };
    });
  });

/** Step 2: the code and a new password. Five wrong tries and a new code is needed. */
export const resetPasswordWithCode = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = asRecord(input);
    return {
      email: cleanEmail(raw.email),
      code: typeof raw.code === "string" ? raw.code.replace(/\D/g, "").slice(0, 12) : "",
      password: typeof raw.password === "string" ? raw.password : "",
    };
  })
  .handler(async ({ data }) => {
    if (data.password.length < MIN) return { ok: false as const, error: `Use at least ${MIN} characters.` };
    if (data.password.length > MAX) return { ok: false as const, error: "That password is too long." };
    const wrong = { ok: false as const, error: "That code isn't right. Check the email and try again." };
    const sql = await getSql();
    const userId = await asOwner(async () => {
      await ensure(sql);
      const rows = await sql.query<{ user_id: string; code_hash: string; live: unknown; tries: number }>(
        `select c.user_id, c.code_hash, (c.expires_at > now()) as live, c.tries
           from password_codes c join "user" u on u.id = c.user_id where lower(u.email) = $1`,
        [data.email],
      );
      const row = rows[0];
      if (!row) return "";
      if (!yes(row.live) || Number(row.tries) >= 5) return "expired";
      if (data.code.length !== 6 || (await hashCode(row.user_id, data.code)) !== row.code_hash) {
        await sql.query("update password_codes set tries = tries + 1 where user_id = $1", [row.user_id]);
        return "";
      }
      await sql.query("delete from password_codes where user_id = $1", [row.user_id]);
      return row.user_id;
    });
    if (userId === "expired") return { ok: false as const, error: "That code has run out or had too many wrong tries. Ask for a new one." };
    if (!userId) return wrong;
    const { auth } = await import("@/lib/auth/server");
    const ctx = await auth.$context;
    const hashed = await ctx.password.hash(data.password);
    const accounts = await ctx.internalAdapter.findAccounts(userId);
    if (accounts.some((account) => account.providerId === "credential")) await ctx.internalAdapter.updatePassword(userId, hashed);
    else await ctx.internalAdapter.createAccount({ userId, providerId: "credential", accountId: userId, password: hashed });
    // Signed out everywhere: whoever had the old password is out too.
    await ctx.internalAdapter.deleteUserSessions(userId);
    // R8: a new password clears any pause after wrong passwords, on every device.
    await (await import("@/lib/porch/abuse-limits.server")).clearWrongPasswords(data.email).catch(() => undefined);
    // They proved they own the email, so it counts as confirmed.
    await asOwner(() => sql.query("update profiles set email_verified_at = coalesce(email_verified_at, now()) where user_id = $1", [userId])).catch(() => undefined);
    return { ok: true as const };
  });
