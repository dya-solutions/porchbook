import { createFileRoute } from "@tanstack/react-router";
import { newCode } from "@/lib/porch/porch-join";
import { asOwner, dbSource, getSql, runAsUser } from "@/lib/db";

/**
 * Helper for the two-church test (scripts/two-church-test.mjs) ONLY.
 *
 * It answers only when the test started its own separate copy of the app with
 * PORCH_TEST_MODE=1 and a throw-away local database. In the normal app, and anywhere
 * with a real database, it says "not found" and does nothing.
 */
function enabled() {
  // Never online: a deployed app (Vercel) refuses this helper whatever its settings say.
  if (process.env.VERCEL || process.env.NODE_ENV === "production") return false;
  return process.env.PORCH_TEST_MODE === "1" && dbSource === "pglite";
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

async function userIdOf(email: unknown) {
  const sql = await getSql();
  const rows = await sql.query<{ user_id: string }>("select user_id from profiles where lower(email) = lower($1)", [String(email ?? "")]);
  return rows[0]?.user_id ?? "";
}

export const Route = createFileRoute("/api/porch-test")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!enabled()) return new Response("Not found", { status: 404 });
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        // The test helper sets up people and churches across churches on purpose: as the owner.
        // Its "forgetful" action is the exception: it asks AS a person, with no church check.
        if (body.action === "forgetful") {
          const userId = await asOwner(() => userIdOf(body.email));
          const sql = await getSql();
          const rows = await runAsUser(userId, async () => {
            const out: Record<string, unknown[]> = {};
            // Queries that "forget" to say which church: the database lock must still hide other churches' rows.
            for (const [name, text] of [
              ["posts", "select body from posts"],
              ["members", "select user_id, full_name, phone, city from porch_members"],
              ["messages", "select body from messages"],
              ["officeNotes", "select body from office_messages"],
              ["serveForms", "select last_name, phone from serve_forms"],
              ["joinRequests", "select full_name, phone from join_requests"],
              // 24 Dec 2026: Porch Market.
              ["marketPosts", "select title, body from market_posts"],
              ["marketReports", "select details from market_reports"],
              ["marketPhotos", "select 'market-photo-' || id as id from market_photos"],
              ["marketSettings", "select rules from market_settings"],
            ] as const) {
              out[name] = await sql.query(text).catch((error) => [`error: ${error instanceof Error ? error.message : String(error)}`]);
            }
            return out;
          });
          return json({ ok: true, rows });
        }
        return asOwner(async () => {
        const sql = await getSql();
        try {
          switch (body.action) {
            case "oldFileLink": {
              // R3 (private files): a link signed for this person two hours ago, now run out.
              const { fileToken } = await import("@/lib/porch/file-links.server");
              const userId = await userIdOf(body.email);
              const kind = String(body.kind ?? "chat") as "chat" | "post" | "note";
              const ref = String(body.ref ?? "");
              return json({ ok: true, t: fileToken(kind, ref, userId, Date.now() - 2 * 60 * 60 * 1000) });
            }
            case "notePicture": {
              // R4 (signed note pictures): a picture kept in this person's notebook, as older notes have.
              const { ensureNotePictures } = await import("@/lib/porch/note-pictures");
              await ensureNotePictures(sql);
              const userId = await userIdOf(body.email);
              const id = `test${crypto.randomUUID().replace(/-/g, "")}`.slice(0, 32);
              await sql.query("insert into note_pictures (id, user_id, picture) values ($1, $2, $3)", [id, userId, String(body.picture ?? "")]);
              return json({ ok: true, id });
            }
            case "whoAmI": {
              // Which database account the app runs as, and whether it can switch to porch_app.
              const rows = await sql.query<{ owner: string; superuser: boolean; can_switch: boolean }>(
                `select current_user as owner, (select rolsuper from pg_roles where rolname = current_user) as superuser,
                        coalesce((select bool_or(a.set_option) from pg_auth_members a
                                   where a.roleid = (select oid from pg_roles where rolname = 'porch_app')
                                     and a.member = (select oid from pg_roles where rolname = current_user)), false) as can_switch`,
              );
              return json({ ok: true, owner: rows[0]?.owner, superuser: rows[0]?.superuser, canSwitch: rows[0]?.can_switch });
            }
            case "photoValue": {
              // How a post's photo is kept: "blob:…" (Blob storage) or the old base64 in the database.
              const rows = await sql.query<{ photo: string }>("select photo from posts where body = $1 order by id desc limit 1", [String(body.body ?? "")]);
              return json({ ok: true, start: String(rows[0]?.photo ?? "").slice(0, 40) });
            }
            case "oldStylePhoto": {
              // Put a photo back the old way (base64 in the database), to test moving existing files.
              await sql.query("update posts set photo = $1 where body = $2", [String(body.photo ?? ""), String(body.body ?? "")]);
              return json({ ok: true });
            }
            case "porch": {
              const rows = await sql.query("select id, name, kind, status, verified from porches where id = $1", [Number(body.porchId)]);
              return json({ ok: true, porch: rows[0] ?? null });
            }
            case "porchInfo": {
              const rows = await sql.query("select id, name, kind, status, verified, invite_code, main_porch_id, created_by from porches where name = $1 order by id desc limit 1", [String(body.name ?? "")]);
              return json({ ok: true, porch: rows[0] ?? null });
            }
            case "createPorch": {
              const rows = await sql.query<{ id: number }>(
                "insert into porches (name, kind, status, country) values ($1, $2, 'approved', $3) returning id",
                [String(body.name ?? "Test porch"), String(body.kind ?? "church"), String(body.country ?? "")],
              );
              await sql.query("insert into porch_settings (porch_id) values ($1) on conflict do nothing", [rows[0].id]);
              // Only churches have an invite code (decision 40).
              const code = String(body.kind ?? "church") === "church" ? newCode() : null;
              if (code) await sql.query("update porches set invite_code = $2 where id = $1", [rows[0].id, code]);
              return json({ ok: true, id: rows[0].id, code });
            }
            // 9 Dec 2026: details saved the old way (no country code, small letters), then the
            // once-only tidy that fixes them, run again on purpose.
            case "oldStyleDetails": {
              const userId = await userIdOf(body.email);
              await sql.query("update porch_members set full_name = $3, city = $4, phone = $5 where user_id = $1 and porch_id = $2", [
                userId,
                Number(body.porchId),
                String(body.fullName ?? ""),
                String(body.city ?? ""),
                String(body.phone ?? ""),
              ]);
              await sql.query("update profiles set display_name = $2 where user_id = $1", [userId, String(body.fullName ?? "")]);
              if (body.porchName) await sql.query("update porches set name = $2 where id = $1", [Number(body.porchId), String(body.porchName)]);
              return json({ ok: true });
            }
            case "tidyAgain": {
              const { tidyNamesAndPhones } = await import("@/lib/porch/membership");
              await sql.query("delete from porch_steps where step = 'tidy-names-phones-v2'");
              await tidyNamesAndPhones(sql);
              return json({ ok: true });
            }
            case "person": {
              const userId = await userIdOf(body.email);
              const rows = await sql.query(
                "select my_porch(user_id) as porch_id, is_porch_admin(user_id) as admin, is_platform_owner(user_id) as owner, (select coalesce(array_agg(porch_id order by porch_id), '{}') from porch_members m where m.user_id = profiles.user_id) as porches from profiles where user_id = $1",
                [userId],
              );
              return json({ ok: true, userId, ...(rows[0] ?? {}) });
            }
            case "activityBackdate": {
              // 31 Dec 2026: move this person's newest post some days back, and let the counting store
              // finished days again (the dashboard's "rolled up" numbers).
              const userId = await userIdOf(body.email);
              await sql.query(
                "update posts set created_at = now() - make_interval(days => $2::int) where id = (select max(id) from posts where author_id = $1)",
                [userId, Number(body.days)],
              );
              await sql.query("delete from activity_rollup");
              return json({ ok: true });
            }
            case "activityRows": {
              const rows = await sql.query("select day::text as day, what, n::int as n from activity_days where porch_id = $1 and what = $2 order by day", [Number(body.porchId), String(body.what ?? "")]);
              return json({ ok: true, rows });
            }
            case "marketAge": {
              // 24 Dec 2026: move a Porch Market post's end date (days from now; negative = already ended).
              await sql.query("update market_posts set expires_at = now() + make_interval(days => $2::int), reminded_at = null where id = $1", [Number(body.postId), Number(body.days)]);
              return json({ ok: true });
            }
            case "joinPorch": {
              const userId = await userIdOf(body.email);
              // One church each: joining here moves the person (they leave the church they were in).
              await sql.query("delete from porch_members where user_id = $1 and porch_id <> $2", [userId, Number(body.porchId)]);
              await sql.query("insert into porch_members (porch_id, user_id, full_name) select $2, user_id, display_name from profiles where user_id = $1 on conflict do nothing", [userId, Number(body.porchId)]);
              await sql.query("update profiles set porch_id = $2 where user_id = $1", [userId, Number(body.porchId)]);
              return json({ ok: true });
            }
            case "addMember": {
              // A second (or third) porch: a membership only. The porch they're switched to stays.
              const userId = await userIdOf(body.email);
              // No "on conflict": the database must refuse a second church, or a ministry, out loud.
              await sql.query("insert into porch_members (porch_id, user_id, full_name) select $2, user_id, display_name from profiles where user_id = $1", [userId, Number(body.porchId)]);
              return json({ ok: true });
            }
            case "removeMember": {
              const userId = await userIdOf(body.email);
              await sql.query("delete from porch_members where porch_id = $2 and user_id = $1", [userId, Number(body.porchId)]);
              return json({ ok: true });
            }
            case "pair": {
              const a = await userIdOf(body.email);
              const b = await userIdOf(body.other);
              const rows = await sql.query("select same_porch($1, $2) as same, is_admin_of($1, $3) as admin_of", [a, b, Number(body.porchId) || 0]);
              return json({ ok: true, ...(rows[0] ?? {}) });
            }
            case "makeAdmin": {
              const userId = await userIdOf(body.email);
              await sql.query("insert into porch_admins (porch_id, user_id, added_by) values ($1, $2, 'test') on conflict do nothing", [
                Number(body.porchId),
                userId,
              ]);
              return json({ ok: true });
            }
            case "makeOwner": {
              // 16 Dec 2026: only puts a row in platform_owners. That alone must NOT make anyone an owner
              // (the setting PORCH_PLATFORM_OWNERS decides); the test checks exactly that.
              const userId = await userIdOf(body.email);
              await sql.query("insert into platform_owners (user_id) values ($1) on conflict do nothing", [userId]);
              return json({ ok: true });
            }
            case "ownerFacts": {
              // What the database says about one person: their profile email, owner or not, and any owner row.
              const userId = await userIdOf(body.email);
              const rows = await sql.query<{ email: string | null; image: string | null; owner: boolean; row: boolean }>(
                `select (select email from profiles where user_id = $1) as email, (select image_url from profiles where user_id = $1) as image, is_platform_owner($1) as owner,
                        exists (select 1 from platform_owners where user_id = $1) as row`,
                [userId],
              );
              return json({ ok: true, ...(rows[0] ?? {}) });
            }
            case "appWritesOwners": {
              // Can the app's own database account (porch_app) add an owner? It must be refused.
              const userId = await userIdOf(body.email);
              try {
                await sql.query("begin");
                await sql.query("set local role porch_app");
                await sql.query("insert into platform_owner_list (email) values ($1)", [String(body.email).toLowerCase()]);
                await sql.query("insert into platform_owners (user_id) values ($1)", [userId]);
                await sql.query("rollback");
                return json({ ok: true, refused: false });
              } catch (error) {
                await sql.query("rollback").catch(() => undefined);
                return json({ ok: true, refused: true, why: String((error as Error).message).slice(0, 120) });
              }
            }
            case "syncOwners": {
              // The start-up step on demand: owners become exactly the setting; extra rows are removed.
              const { syncPlatformOwners } = await import("@/lib/porch/porch-foundation");
              const removed = await syncPlatformOwners(sql);
              return json({ ok: true, removed });
            }
            case "outsideGuard": {
              // 8 Dec 2026: does the server refuse the creator's and unagreed addresses (before any
              // request leaves), and still allow the agreed ones? Blocked tries never reach the network.
              const { BLOCKED_HOSTS, LINK_ONLY_HOSTS, blockedHost } = await import("@/lib/outside-guard.server");
              const tries = ["https://porchbook-calls.onrender.com/relay", "wss://porchbook-calls.onrender.com", "https://formsubmit.co/x", "https://api.x.ai/v1/chat/completions", "https://gate.grok.me/x", "https://api.anthropic.com/v1/messages"];
              const refused: string[] = [];
              for (const address of tries) {
                const error = await fetch(address.replace(/^wss:/, "https:")).then(() => "").catch((e) => String(e));
                if (error.includes("not an agreed outside service")) refused.push(address);
              }
              const agreed = ["https://api.brevo.com/v3/smtp/email", "https://www.youtube.com/embed/x", "https://fonts.googleapis.com/css2", "https://x.blob.vercel-storage.com/a", "https://phaneroo.org/wp-json", "https://rtc.live.cloudflare.com/v1/turn/keys/x/credentials/generate-ice-servers"];
              return json({ ok: true, tries, refused, hosts: BLOCKED_HOSTS, linkOnly: LINK_ONLY_HOSTS, agreedAllowed: agreed.filter((a) => !blockedHost(a)).length === agreed.length });
            }
            // R8 (22 Dec 2026): a sign-in that has run out, as it would after its time is up.
            case "expireSessions": {
              const userId = await userIdOf(body.email);
              await sql.query(`update session set "expiresAt" = now() - interval '1 minute' where "userId" = $1`, [userId]);
              return json({ ok: true });
            }
            case "seedMySpace": {
              // A11 (7 Dec 2026): a note someone wrote in My Space before it was switched off,
              // then the move into their My notebook (as the app does when the notebook opens).
              const userId = await userIdOf(body.email);
              const { ensureChat } = await import("@/lib/porch/chat");
              await ensureChat(sql);
              const conv = await sql.query<{ id: number }>(
                `insert into conversations (low_user_id, high_user_id, porch_id) values ($1, $1, my_porch($1))
                 on conflict do nothing returning id`,
                [userId],
              );
              const id = conv[0]?.id ?? (await sql.query<{ id: number }>("select id from conversations where low_user_id = $1 and high_user_id = $1", [userId]))[0]?.id;
              await sql.query("insert into messages (conversation_id, author_id, body, porch_id) values ($1, $2, $3, my_porch($2))", [id, userId, String(body.text ?? "")]);
              const { moveMySpaceNotes } = await import("@/lib/porch/read");
              await moveMySpaceNotes(sql);
              return json({ ok: true });
            }
            default:
              return json({ ok: false, error: "Unknown action" }, 400);
          }
        } catch (error) {
          return json({ ok: false, error: error instanceof Error ? error.message : String(error) }, 500);
        }
        });
      },
    },
  },
});
