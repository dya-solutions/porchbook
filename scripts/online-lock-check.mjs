// Read-only check of the database lock on the LIVE database (nothing is changed: every query runs
// inside a READ ONLY transaction that is rolled back).
//   node --no-warnings --env-file=../NEON-URL.txt scripts/online-lock-check.mjs
// It prints counts and names of test churches only, never private text, emails or passwords.
import "./live-guard.mjs"; // 16 Dec 2026: read-only on the live database unless run with --yes
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("No DATABASE_URL: pass the settings file with --env-file.");
  process.exit(2);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
const q = async (text, params) => (await client.query(text, params)).rows;
let failed = 0;
const check = (name, pass, detail = "") => {
  if (!pass) failed += 1;
  console.log(`  [${pass ? "PASS" : "FAIL"}] ${name}${detail ? ` (${detail})` : ""}`);
};

try {
  await client.query("begin read only");

  console.log("Who the app is");
  const me = (await q(`select current_user as me, r.rolsuper as super, r.rolbypassrls as bypass
                         from pg_roles r where r.rolname = current_user`))[0];
  console.log(`  This connection's database account: ${me.me} (superuser: ${me.super}, skips row security: ${me.bypass})`);
  const others = await q(`select usename, count(*)::int as n from pg_stat_activity where datname = current_database() and usename is not null group by usename`);
  console.log(`  Accounts connected right now: ${others.map((r) => `${r.usename} (${r.n})`).join(", ")}`);
  const app = (await q(`select rolname, rolsuper, rolbypassrls, rolcanlogin from pg_roles where rolname = 'porch_app'`))[0];
  check("The limited account porch_app exists, can't log in, isn't a superuser and can't skip row security", !!app && !app.rolsuper && !app.rolbypassrls && !app.rolcanlogin);
  const member = (await q(`select coalesce(bool_or(a.set_option), false) as ok from pg_auth_members a where a.roleid = (select oid from pg_roles where rolname = 'porch_app') and a.member = (select oid from pg_roles where rolname = current_user)`))[0];
  check("The app's account may switch to porch_app for each question (\"set role\")", member.ok === true);

  console.log("\nThe lock on each private table");
  const tables = await q(`
    select c.relname as t, c.relrowsecurity as rls, c.relforcerowsecurity as forced, pg_get_userbyid(c.relowner) as owner,
           exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as policy
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
       and exists (select 1 from information_schema.columns k where k.table_schema = 'public' and k.table_name = c.relname and k.column_name = 'porch_id')
     order by 1`);
  const NOT_LOCKED = ["profiles", "porch_settings", "porch_admins", "porch_test_data", "porch_kind_changes", "public_posts", "porch_follows", "ministry_team_messages"];
  const meant = tables.filter((t) => !NOT_LOCKED.includes(t.t));
  const open = meant.filter((t) => !t.rls || !t.policy);
  check(`All ${meant.length} private church tables have the lock switched on with its rule`, open.length === 0, open.map((t) => t.t).join(", "));
  console.log(`  Owner of the tables: ${[...new Set(tables.map((t) => t.owner))].join(", ")}; forced for the owner: ${tables.some((t) => t.forced) ? "some" : "no"}`);
  const bypass = (await q(`select bool_or(rolbypassrls) as any from pg_roles where rolname = 'porch_app'`))[0];
  check("porch_app is not the owner of any table (so the lock always applies to it)", !tables.some((t) => t.owner === "porch_app") && bypass.any === false);

  console.log("\nA query that forgets the church check, asked as test people on the live database");
  const churches = await q(`select c.id, c.name from porches c join porch_test_data d on d.porch_id = c.id where c.kind = 'church' order by c.id`);
  const alpha = churches.find((c) => /Alpha/.test(c.name));
  const bravo = churches.find((c) => /Bravo/.test(c.name));
  const personIn = async (porchId, name) =>
    (await q(`select m.user_id from porch_members m join profiles p on p.user_id = m.user_id where m.porch_id = $1 and p.display_name ilike $2 limit 1`, [porchId, `%${name}%`]))[0]?.user_id;
  const forgetful = [
    ["posts", "select porch_id from posts"],
    ["members (names, phones)", "select porch_id from porch_members"],
    ["member details", "select porch_id from member_details"],
    ["private messages", "select porch_id from messages"],
    ["chats", "select porch_id from conversations"],
    ["office notes", "select porch_id from office_messages"],
    ["Serve forms", "select porch_id from serve_forms"],
    ["join requests", "select porch_id from join_requests"],
    ["comments", "select porch_id from comments"],
    ["events", "select porch_id from pb_events"],
  ];
  // Counts as the owner first, so we know the other church really has rows to hide.
  const ownerCount = {};
  for (const [name, text] of forgetful) {
    const rows = await q(`select porch_id, count(*)::int as n from (${text}) x group by porch_id`).catch(() => []);
    ownerCount[name] = rows;
  }
  async function asPerson(label, userId, ownId, otherId, otherName, needOther = true) {
    if (!userId) return check(`${label} found`, false);
    await client.query("savepoint s");
    await client.query("set local role porch_app");
    await client.query("select set_config('app.user_id', $1, true)", [userId]);
    let leaked = [];
    let ownSeen = 0;
    let otherExists = 0;
    for (const [name, text] of forgetful) {
      const rows = await q(text).catch((e) => [{ error: String(e.message) }]);
      if (rows.some((r) => r.error)) leaked.push(`${name}: error ${rows[0].error}`);
      if (rows.some((r) => Number(r.porch_id) === otherId)) leaked.push(name);
      if (rows.some((r) => Number(r.porch_id) !== ownId && r.porch_id != null && Number(r.porch_id) !== otherId)) leaked.push(`${name} (a third church)`);
      ownSeen += rows.filter((r) => Number(r.porch_id) === ownId).length;
      otherExists += (ownerCount[name].find((r) => Number(r.porch_id) === otherId)?.n ?? 0);
    }
    await client.query("rollback to savepoint s");
    check(`Asked as ${label}, none of ${otherName}'s rows come back (${otherExists} of them exist)`, leaked.length === 0 && (otherExists > 0 || !needOther), leaked.join(", "));
    if (needOther) check(`…while ${label} still sees their own church's rows`, ownSeen > 0, `${ownSeen}`);
    else console.log(`  (${label} sees ${ownSeen} kinds of their own church's rows)`);
  }
  if (alpha && bravo) {
    await asPerson("Ben (a member of Alpha)", await personIn(alpha.id, "Ben"), alpha.id, bravo.id, "Bravo");
    await asPerson("Cora (a member of Bravo)", await personIn(bravo.id, "Cora"), bravo.id, alpha.id, "Alpha");
    await asPerson("Pastor Bravo (Bravo's admin)", await personIn(bravo.id, "Bravo"), bravo.id, alpha.id, "Alpha");
  } else {
    // 10 Dec 2026: the test churches are gone (launch). Ask as one real member of each church that
    // has members instead: no other church's rows may come back. Only counts are printed (no names).
    console.log("  The test churches have been removed, so this asks as one real member of each church with members.");
    const real = await q(`select c.id, (select m.user_id from porch_members m where m.porch_id = c.id order by m.user_id limit 1) as someone
                            from porches c where c.kind = 'church' order by c.id`);
    const withPeople = real.filter((r) => r.someone);
    if (!withPeople.length) console.log("  No church has members yet: only the set-up above could be checked.");
    for (const r of withPeople) await asPerson(`a member of church #${r.id}`, r.someone, Number(r.id), -1, "any other church", false);
  }

  console.log("\nSpace");
  const size = (await q(`select pg_database_size(current_database())::bigint as b`))[0];
  console.log(`  The database uses ${(Number(size.b) / 1024 / 1024).toFixed(1)} MB.`);
  const big = await q(`select c.relname as t, pg_total_relation_size(c.oid)::bigint as b from pg_class c join pg_namespace n on n.oid = c.relnamespace
                        where n.nspname = 'public' and c.relkind = 'r' order by 2 desc limit 6`);
  console.log(`  Largest tables: ${big.map((r) => `${r.t} ${(Number(r.b) / 1024 / 1024).toFixed(1)} MB`).join(", ")}`);
  for (const [t, col] of [["posts", "photo"], ["profile_faces", "data"], ["office_pdfs", "pdf"], ["read_docs", "pdf"], ["pb_events", "flyer"], ["note_pictures", "picture"]]) {
    const rows = await q(`select count(*) filter (where coalesce(${col},'') <> '' and ${col} not like 'blob:%')::int as db, count(*) filter (where ${col} like 'blob:%')::int as blob from ${t}`).catch(() => null);
    if (rows) console.log(`  ${t}.${col}: ${rows[0].db} still in the database, ${rows[0].blob} in Blob`);
  }
} finally {
  await client.query("rollback").catch(() => undefined);
  await client.end();
}
console.log(failed ? `\nLIVE LOCK CHECK: ${failed} FAILED` : "\nLIVE LOCK CHECK: OK (nothing was changed)");
process.exit(failed ? 1 : 0);
