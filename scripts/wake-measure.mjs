// 22 Dec 2026 (JT: "pages take about 10 seconds after a quiet spell"): measure a cold start of the live site,
// as a signed-out visitor, reading only. Run after 10+ minutes with nobody on Porchbook.
//
//   node --no-warnings scripts/wake-measure.mjs [--fetch | --browser]
//                                                          the site: server start, database, first screen
//   node --no-warnings --env-file=../NEON-URL.txt scripts/wake-measure.mjs --db
//                                                          the database on its own (select 1, read only)
//
// Nothing is written anywhere. The database address is never printed.
import "./live-guard.mjs";
import { createRequire } from "node:module";

const SITE = "https://porchbook.app";
const require = createRequire(import.meta.url);
const s = (ms) => `${(ms / 1000).toFixed(1)} s`;

async function timed(path) {
  const t0 = performance.now();
  const res = await fetch(`${SITE}${path}`, { redirect: "manual", headers: { "cache-control": "no-cache" } });
  await res.arrayBuffer();
  return { ms: performance.now() - t0, status: res.status, where: (res.headers.get("x-vercel-id") ?? "").split("::").slice(0, -1).join(" → ") };
}

if (process.argv.includes("--db")) {
  const pg = require("pg");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Pass ../NEON-URL.txt with --env-file.");
  for (const round of ["first (may wake it)", "again (awake)"]) {
    const client = new pg.Client({ connectionString: url });
    const t0 = performance.now();
    await client.connect();
    const t1 = performance.now();
    await client.query("select 1");
    const t2 = performance.now();
    await client.end();
    console.log(`Database ${round}: connect ${s(t1 - t0)}, one question ${s(t2 - t1)}`);
  }
  process.exit(0);
}

const only = process.argv.includes("--browser") ? "browser" : process.argv.includes("--fetch") ? "fetch" : "";
console.log(`Cold start of ${SITE}, ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`);
const steps = [
  ["Server start (no database)", "/api/build"],
  ["Database wake + start-up set-up + one question", "/api/porch-photo/1"],
  ["First screen's page (Log in)", "/login"],
];
for (const round of only === "browser" ? [] : ["cold", "warm"]) {
  for (const [label, path] of steps) {
    const r = await timed(path);
    console.log(`  ${round.padEnd(4)}  ${label.padEnd(48)} ${s(r.ms).padStart(7)}   (${r.status}, ${r.where})`);
  }
}

// The whole first screen in a real browser: until the Log in form shows (--browser: only this, as the
// first thing after the quiet spell).
if (only === "fetch") process.exit(0);
const { chromium } = require("playwright");
const browser = await chromium.launch({ channel: "msedge" }).catch(() => chromium.launch({ channel: "chrome" }));
for (const round of ["browser", "browser again"]) {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const t0 = performance.now();
  await page.goto(`${SITE}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
  // Signed out, the page shows the Porchbook circle until the sign-in check answers, then Welcome / Log in.
  await page.waitForFunction(() => !document.querySelector(".brand-loading") && /Log in|Create|Sign in|Welcome/i.test(document.body.innerText), null, { timeout: 60000 });
  console.log(`  ${round.padEnd(13)} Log in screen ready on a phone-sized browser        ${s(performance.now() - t0).padStart(7)}`);
  await page.context().close();
}
await browser.close();
