// After every push to GitHub (see DEPLOY.md, "After every push"):
//   1. wait until Vercel has built this exact version and shows it Ready;
//   2. open the site once, then run the read-only live lock check (scripts/online-lock-check.mjs);
//   3. read the new version's live logs and report any errors.
//   node --no-warnings --env-file=../NEON-URL.txt scripts/after-push-check.mjs
// Prints no secrets. Exits 1 if anything looks wrong.
import { execSync, spawnSync } from "node:child_process";

const SITE = "https://porchbook.app";
const sh = (cmd) => execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const vercelJson = (path) =>
  JSON.parse(sh(`npx vercel@latest api "${path}"`).split("\n").filter((l) => !l.includes("claude-code-hint")).join("\n"));
let problems = 0;

const head = sh("git rev-parse HEAD").trim();
console.log(`1. Waiting for Vercel to build ${head.slice(0, 7)}…`);
let deployment = null;
for (let i = 0; i < 60; i += 1) {
  const list = vercelJson("/v6/deployments?teamId=dya3&projectId=porchbook&limit=10").deployments ?? [];
  deployment = list.find((d) => d.meta?.githubCommitSha === head && d.target === "production") ?? list.find((d) => d.meta?.githubCommitSha === head) ?? null;
  if (deployment && ["READY", "ERROR", "CANCELED"].includes(deployment.state)) break;
  await wait(15000);
}
if (deployment?.state !== "READY") {
  console.log(`   NOT READY: ${deployment ? deployment.state : "Vercel never started this version"}. Stopping here.`);
  process.exit(1);
}
console.log(`   Ready (${deployment.uid}).`);

console.log("2. Opening the site, then the live lock check (read-only)…");
for (const path of ["/", "/find", "/privacy"]) {
  const res = await fetch(`${SITE}${path}`, { redirect: "manual" }).catch(() => null);
  const ok = res && res.status < 500;
  if (!ok) problems += 1;
  console.log(`   ${path}: ${res ? res.status : "no answer"}${ok ? "" : "  <-- problem"}`);
}
const lock = spawnSync(process.execPath, ["--no-warnings", "scripts/online-lock-check.mjs"], { encoding: "utf8", env: process.env });
const lockOut = `${lock.stdout}${lock.stderr}`.split("\n").filter((l) => !/postgres(ql)?:\/\//.test(l));
console.log(lockOut.map((l) => `   ${l}`).join("\n"));
if (lock.status !== 0) problems += 1;

console.log("3. The new version's live logs…");
await wait(20000);
let lines = [];
try {
  lines = sh("npx vercel@latest logs --scope dya3 --project porchbook --since 15m")
    .split("\n")
    .filter((l) => l.includes(deployment.uid));
} catch {
  console.log("   Couldn't read the logs.");
  problems += 1;
}
const HARMLESS = [/SSL modes 'prefer', 'require', and 'verify-ca'/];
const bad = lines.filter((l) => {
  const level = /"level":"(error|fatal)"/.test(l);
  const status = Number((l.match(/"statusCode":(\d+)/) ?? [])[1] ?? 0) >= 500;
  return (level || status) && !HARMLESS.some((re) => re.test(l));
});
console.log(`   ${lines.length} log lines from this version, ${bad.length} errors.`);
for (const l of bad.slice(0, 8)) {
  const msg = ((l.match(/"message":"([^"]{0,240})/) ?? [])[1] ?? l.slice(0, 240)).replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, "<email>");
  console.log(`   - ${msg}`);
}
if (bad.length) problems += 1;

console.log(problems ? `\nAFTER-PUSH CHECK: ${problems} thing(s) look wrong (see above).` : "\nAFTER-PUSH CHECK: OK");
process.exit(problems ? 1 : 0);
