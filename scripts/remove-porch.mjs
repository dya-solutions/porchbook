// Remove ONE porch (church or ministry) and everything kept for it, from the database it's given.
// Made on 10 Dec 2026 to retire the built-in Phaneroo porch (porch 1) on the live site.
//
//   node --no-warnings --env-file=../NEON-URL.txt scripts/remove-porch.mjs 1          (only counts)
//   node --no-warnings --env-file=../NEON-URL.txt scripts/remove-porch.mjs 1 --yes    (really removes)
//
// - It refuses a porch that still has members or admins: they must leave (or be moved) first.
// - Everything else with that porch's number goes (posts, offices, settings…); a branch that named
//   it as its main church just stops being a branch. Nothing of any other porch is touched.
// - Counts only, by table: it never prints names, messages or the database address.
// - It all happens in one go: if anything can't be removed, nothing is.
import "./live-guard.mjs"; // 16 Dec 2026: read-only on the live database unless run with --yes
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("No DATABASE_URL: pass the settings file with --env-file.");
  process.exit(1);
}
const id = Number(process.argv[2]);
const really = process.argv.includes("--yes");
if (!Number.isInteger(id) || id < 1) {
  console.error("Say which porch, by its number: remove-porch.mjs <number> [--yes]");
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const porch = (await client.query("select id, name, kind, status from porches where id = $1", [id])).rows[0];
  if (!porch) {
    console.log(`There is no porch #${id}. Nothing to do.`);
    process.exit(0);
  }
  const members = (await client.query("select count(*)::int as n from porch_members where porch_id = $1", [id])).rows[0].n;
  const admins = (await client.query("select count(*)::int as n from porch_admins where porch_id = $1", [id])).rows[0].n;
  console.log(`Porch #${porch.id}: ${porch.name} (${porch.kind}, ${porch.status}). ${members} members, ${admins} admins.`);
  if (members || admins) {
    console.log("It still has members or admins, so it isn't removed. They must leave it first.");
    process.exit(1);
  }
  const cols = (
    await client.query(
      `select table_name from information_schema.columns
        where table_schema = 'public' and column_name = 'porch_id' and table_name <> 'porches'
        order by table_name`,
    )
  ).rows.map((r) => r.table_name);

  await client.query("begin");
  const byTable = {};
  // Rows can depend on each other, so go round until nothing more can be removed.
  for (let round = 0; round < 10; round += 1) {
    let removed = 0;
    for (const table of cols) {
      await client.query("savepoint s");
      try {
        const r = await client.query(`delete from "${table}" where porch_id = $1`, [id]);
        await client.query("release savepoint s");
        if (r.rowCount) {
          byTable[table] = (byTable[table] ?? 0) + r.rowCount;
          removed += r.rowCount;
        }
      } catch {
        await client.query("rollback to savepoint s"); // something still points at these rows: next round
      }
    }
    if (!removed) break;
  }
  const branches = await client.query(
    "update porches set main_porch_id = null, branch_status = null, branch_asked_at = null where main_porch_id = $1",
    [id],
  ).catch(() => ({ rowCount: 0 }));
  const acting = await client.query("update profiles set acting_porch_id = null where acting_porch_id = $1", [id]);
  const old = await client.query("update profiles set porch_id = null where porch_id = $1", [id]);
  await client.query("delete from porches where id = $1", [id]);

  const total = Object.values(byTable).reduce((a, b) => a + b, 0);
  console.log(`Removing porch #${id} and ${total} rows kept for it:`);
  for (const [table, n] of Object.entries(byTable)) console.log(`  ${table}: ${n}`);
  console.log(`Branches that named it as their main church: ${branches.rowCount}. People "acting as" it: ${acting.rowCount}. Old profile links to it cleared: ${old.rowCount}.`);
  if (really) {
    await client.query("commit");
    console.log("Removed.");
  } else {
    await client.query("rollback");
    console.log("Nothing removed yet: this was only a count. Add --yes to really remove.");
  }
} catch (error) {
  await client.query("rollback").catch(() => undefined);
  console.error("Stopped, nothing was removed:", error instanceof Error ? error.message.replace(/postgres(ql)?:\/\/\S+/g, "[address hidden]") : error);
  process.exitCode = 1;
} finally {
  await client.end();
}
