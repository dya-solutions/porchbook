// "Ready for real members" (item 4): Delete my account (Your account → My details → Delete my account).
// It removes the person's details, username, email, follows, reactions, profile picture, church
// membership and roles, and their sign-in, so the email can be used again. Their old posts, comments
// and messages stay, shown as "A former member".
// It reaches across the person's own rows in many tables on purpose, so it runs as the database
// owner, always filtered by their own id.
import { createServerFn } from "@tanstack/react-start";
import { asOwner, getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";

/** Tables with a user_id column whose rows are what the person wrote for others: these stay. */
const KEEP = new Set(["profiles", "platform_owners", "trouble_reports", "mission_reports", "group_reports"]);

const yes = (value: unknown) => value === true || value === "t" || value === "true" || value === 1;

async function blockers(sql: Sql, userId: string): Promise<string> {
  const owner = await sql.query<{ ok: unknown }>("select is_platform_owner($1) as ok", [userId]);
  if (yes(owner[0]?.ok)) return "You're the platform owner, so this account can't be deleted here.";
  // A porch always keeps a Lead admin.
  const only = await sql.query<{ name: string }>(
    `select c.name from porch_admins a join porches c on c.id = a.porch_id
      where a.user_id = $1 and a.level = 'lead'
        and not exists (select 1 from porch_admins o where o.porch_id = a.porch_id and o.user_id <> $1 and o.level = 'lead')`,
    [userId],
  );
  if (only.length) {
    return `You're the only Lead admin of ${only.map((row) => row.name).join(", ")}. Hand over Lead first (Porch settings → Admins → make someone Lead admin), then you can delete your account.`;
  }
  return "";
}

/** What would stop the deletion (shown before the "are you sure"). */
export const deleteAccountCheck = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const reason = await asOwner(() => blockers(sql, context.userId));
    return { ok: !reason, reason };
  });

export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
    return { password: typeof raw.password === "string" ? raw.password.slice(0, 200) : "", confirm: raw.confirm === true };
  })
  .handler(async ({ context, data }) => {
    if (!data.confirm) return { ok: false as const, error: "Tick the box to say you're sure." };
    const userId = context.userId;
    // Their password, so nobody who picks up an unlocked phone can delete the account.
    const { auth } = await import("@/lib/auth/server");
    const ctx = await auth.$context;
    const credential = (await ctx.internalAdapter.findAccounts(userId)).find((account) => account.providerId === "credential");
    if (credential?.password && !(await ctx.password.verify({ hash: credential.password, password: data.password }))) {
      return { ok: false as const, error: "That password isn't right." };
    }
    const sql = await getSql();
    const result = await asOwner(async () => {
      const reason = await blockers(sql, userId);
      if (reason) return reason;
      // The profile picture's file, wherever it's kept.
      const face = await sql.query<{ data: string }>("select data from profile_faces where user_id = $1", [userId]).catch(() => []);
      if (face[0]?.data) {
        const { deleteStored } = await import("@/lib/porch/stored-file.server");
        await deleteStored(face[0].data);
      }
      // Roles that point at them, then every row of theirs that isn't something they wrote for others.
      await sql.query("update offices set head_user_id = null where head_user_id = $1", [userId]).catch(() => undefined);
      const tables = await sql.query<{ table_name: string }>(
        `select c.table_name from information_schema.columns c
           join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
          where c.table_schema = 'public' and c.column_name = 'user_id'`,
      );
      for (const { table_name } of tables) {
        if (KEEP.has(table_name)) continue;
        await sql.query(`delete from "${table_name.replace(/"/g, "")}" where user_id = $1`, [userId]);
      }
      await sql.query("delete from fm_requests where to_user_id = $1", [userId]).catch(() => undefined);
      await sql.query("delete from removed_members where user_id = $1", [userId]).catch(() => undefined);
      // 31 Dec 2026: their Connections (connections, conversations, requests, blocks) go with the account.
      for (const statement of [
        "delete from connections where low_id = $1 or high_id = $1",
        "delete from connect_messages where low_id = $1 or high_id = $1",
        "delete from connect_requests where from_id = $1 or to_id = $1",
        "delete from connect_blocks where blocker_id = $1 or blocked_id = $1",
        "delete from connect_reads where other_id = $1",
      ]) {
        await sql.query(statement, [userId]).catch((error) => console.error("[account] Connections data not deleted:", error instanceof Error ? error.message : String(error)));
      }
      // What stays (their old posts, comments and messages) now shows as "A former member".
      await sql.query(
        `update profiles set display_name = 'A former member', username = null, email = null, image_url = null, bio = '', role = '', team = '',
                spiritual_identity = '', spiritual_responsibility = '', porch_id = null, acting_porch_id = null,
                email_verified_at = null, pinned_post_id = null, is_founder = false, is_transport = false, is_leader = false,
                deleted_at = now()
          where user_id = $1`,
        [userId],
      );
      return "";
    });
    if (result) return { ok: false as const, error: result };
    // Their sign-in goes last: signed out everywhere, and the email is free to use again.
    await ctx.internalAdapter.deleteUserSessions(userId);
    await ctx.internalAdapter.deleteAccounts(userId);
    await ctx.internalAdapter.deleteUser(userId);
    return { ok: true as const };
  });
