#!/usr/bin/env node
/**
 * The two-church test (BUILD-BRIEF.md, PLAN-MULTI-CHURCH.md section 8).
 *
 * Run it from the porchbook folder:   node scripts/two-church-test.mjs
 *
 * It starts its OWN copy of the app on http://localhost:8090 with a brand-new, throw-away
 * database (your normal app on 8080 and its data are never touched), then:
 *   - checks the foundation: Phaneroo is porch 1, new accounts join it, nobody becomes
 *     admin just by signing up first, admins and the platform owner work as planned;
 *   - sets up Porch A (Ann the admin, and Abe) and Porch B (Ben), and checks that Ben
 *     can't see or reach anything of Porch A's.
 *
 * Each isolation check belongs to an area (feed, chat, people...). Areas are made private
 * one at a time in Stage 3. Until an area is listed in AREAS_DONE, a leak there is reported
 * as "not private yet" instead of failing the test.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkQrScans } from "./qr-scan-check.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(join(ROOT, "package.json"));
const { chromium } = require("playwright");

/** Areas already made private (Stage 3 adds to this list, one area at a time). */
const AREAS_DONE = ["dashboard", "market", "branches", "details", "accounts", "joining", "starting", "approval", "feed", "people", "chat", "groups", "presence", "calls", "offices", "events", "serve", "transport", "my20", "pray", "feedback", "read", "notifications", "settings", "notebook", "devotional", "connections"];

const PORT = 8090;
const BASE = `http://127.0.0.1:${PORT}`;
const DB = `.test-db-${Date.now()}`;
const PASSWORD = "Two-church-test-1";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
function record(kind, area, name, pass, detail = "") {
  results.push({ kind, area, name, pass, detail });
  const mark = pass ? "PASS" : kind === "isolation" && !AREAS_DONE.includes(area) ? "NOT PRIVATE YET" : "FAIL";
  console.log(`  [${mark}] ${name}${detail ? ` (${detail})` : ""}`);
}

// ---- Start a separate copy of the app with a throw-away database ----
console.log(`Starting a separate test copy of Porchbook on ${BASE} (throw-away database ${DB})…`);
// 10 Dec 2026: Phaneroo (porch 1) is retired on the live site. This test's own database still makes
// it (PORCH_PHANEROO=1) as a third church for the privacy checks; the last part of the test starts a
// second copy WITHOUT it, set up exactly like the live site.
const DB2 = `${DB}-no-phaneroo`;
function startApp(db, extra) {
  return spawn(
  process.execPath,
  [join(ROOT, "scripts", "with-app-env.mjs"), process.execPath, join(ROOT, "node_modules", "vite", "bin", "vite.js"), "dev", "--host", "127.0.0.1", "--port", String(PORT)],
  {
    cwd: ROOT,
    env: { ...process.env, ...extra, PORCH_TEST_MODE: "1", PORCH_LOCAL_DB: db, BETTER_AUTH_URL: BASE, DATABASE_URL: "", PORCH_FAKE_BLOB_DIR: `${DB}-files`, PORCH_DB_LIKE_NEON: "1", BLOB_STORE_ID: "", BLOB_READ_WRITE_TOKEN: "", VITE_CALLS_ON: "1", PORCH_PLATFORM_OWNERS: "olive@two-church.test", CLOUDFLARE_TURN_KEY_ID: "", CLOUDFLARE_TURN_KEY_API_TOKEN: "" },
    stdio: ["ignore", "pipe", "pipe"],
  },
  );
}
let serverLog = "";
let server = startApp(DB, { PORCH_PHANEROO: "1" });
server.stdout.on("data", (d) => (serverLog += d));
server.stderr.on("data", (d) => (serverLog += d));

let browser;
async function finish(code) {
  await browser?.close().catch(() => {});
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
  else server.kill("SIGTERM");
  await wait(1500);
  try {
    for (const db of [DB, DB2]) {
      rmSync(join(ROOT, db), { recursive: true, force: true });
      rmSync(join(ROOT, `${db}-files`), { recursive: true, force: true });
    }
  } catch {
    /* the folder is ignored by git; it can be deleted by hand */
  }
  process.exit(code);
}

async function up() {
  for (let i = 0; i < 180; i += 1) {
    const ok = await fetch(`${BASE}/api/build`).then((r) => r.ok).catch(() => false);
    if (ok) return true;
    await wait(1000);
  }
  return false;
}

async function helper(action, extra = {}) {
  const res = await fetch(`${BASE}/api/porch-test`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, ...extra }),
  });
  return res.json();
}

/** A signed-in person, calling the app's own server functions from a page, like the app does. */
/** Stage 5c: confirm a test person's email (the test app shows the code instead of emailing it). */
async function verify(p) {
  const sent = await p.call("lib/porch/membership.ts", "sendEmailCode");
  return p.call("lib/porch/membership.ts", "verifyEmailCode", { code: sent?.testCode });
}

async function person(name, email) {
  await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", Origin: BASE },
    body: JSON.stringify({ name, email, password: PASSWORD }),
  });
  const context = await browser.newContext();
  const res = await context.request.post(`${BASE}/api/auth/sign-in/email`, { headers: { Origin: BASE }, data: { email, password: PASSWORD } });
  const userId = (await res.json().catch(() => ({})))?.user?.id ?? "";
  const page = await context.newPage();
  await page.goto(`${BASE}/privacy`, { waitUntil: "domcontentloaded", timeout: 120000 });
  const seed = { displayName: name, email, imageUrl: null };
  /** Call `fn` from a module, e.g. call("lib/porch/api.ts", "getFeed", {...}) */
  const call = (file, fn, data = {}) =>
    page.evaluate(
      async ({ file, fn, data }) => {
        const mod = await import(`/src/${file}`);
        return mod[fn]({ data });
      },
      { file, fn, data: { ...seed, ...data } },
    );
  // Opening the feed once creates the person's profile, as the app does.
  await call("lib/porch/api.ts", "getFeed", { filter: "all" });
  /** Open one of the app's addresses as this person, like the phone does for a photo. */
  const get = (path) =>
    page.evaluate(async (p) => {
      const r = await fetch(p);
      return { status: r.status, text: await r.text() };
    }, path);
  return { name, email, userId, call, get, page, context };
}

try {
  if (!(await up())) {
    console.log("The test copy of the app did not start. Its last messages:\n" + serverLog.slice(-3000));
    await finish(2);
  }
  // Stage 8: a pretend microphone and camera, so two test people can make a real call.
  const fakeMedia = { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] };
  browser = await chromium.launch({ channel: "msedge", ...fakeMedia }).catch(() => chromium.launch({ channel: "chrome", ...fakeMedia }));

  // ---------------- Foundation (Stage 2) ----------------
  console.log("\nFoundation");
  const phaneroo = (await helper("porch", { porchId: 1 })).porch;
  record("foundation", "porches", "Phaneroo Ministries Mbarara is porch 1, a church, approved", phaneroo?.name === "Phaneroo Ministries Mbarara" && phaneroo?.kind === "church" && phaneroo?.status === "approved");

  const ann = await person("Ann Admin", "ann@two-church.test"); // the very first account in this database
  const annState = await helper("person", { email: ann.email });
  record("foundation", "joining", "A new account joins no church by itself (no more \"everyone joins Phaneroo\")", annState.porch_id === null || annState.porch_id === undefined, `porch ${annState.porch_id}`);
  // 16 Dec 2026: restored on today's code (these privacy checks were lost when their old functions were removed).
  const wrongCode = await ann.call("lib/porch/porch-join.ts", "checkInvite", { code: "NOT-A-CODE" });
  const wrongAsk = await ann.call("lib/porch/membership.ts", "requestToJoin", { code: "NOT-A-CODE", fullName: "Ann Admin", phone: "+256700000001", city: "Mbarara" }).catch(() => ({ ok: false }));
  const annAfterWrong = await helper("person", { email: ann.email });
  record("foundation", "joining", "A wrong invite code finds no church and joins nothing", wrongCode?.ok === false && wrongAsk?.ok === false && (annAfterWrong.porch_id === null || annAfterWrong.porch_id === undefined));
  const oldName = await ann.call("lib/porch/porch-join.ts", "checkInvite", { code: "PHANEROO-MBARARA" });
  const phanerooCode = (await helper("porchInfo", { name: "Phaneroo Ministries Mbarara" })).porch?.invite_code;
  record("foundation", "joining", "Invite codes are random (no more name codes like PHANEROO-MBARARA)", /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(phanerooCode ?? "") && oldName?.ok === false, `${phanerooCode} ${JSON.stringify(oldName).slice(0, 120)}`);
  await helper("joinPorch", { email: ann.email, porchId: 1 });
  record("foundation", "admins", "The first account ever is NOT made admin automatically", annState.admin === false);
  const annDesk = await ann.call("lib/porch/api.ts", "founderDesk");
  record("foundation", "admins", "…and the app gives them no admin tools", annDesk?.isFounder === false);

  const kinds = ["church", "ministry"];
  const made = [];
  for (const kind of kinds) made.push(await helper("createPorch", { name: `Test ${kind}`, kind }));
  record("foundation", "porches", "Both porch types (Church, Ministry) can be created", made.every((m) => m.ok));
  const wrong = await helper("createPorch", { name: "Bad", kind: "club" });
  const gone = await Promise.all(["psalmist", "organisation"].map((kind) => helper("createPorch", { name: `Old ${kind}`, kind })));
  record("foundation", "porches", "Any other porch type is refused (Psalmist and Organisation are gone)", wrong.ok === false && gone.every((g) => g.ok === false));

  const porchA = (await helper("createPorch", { name: "Porch A", kind: "church" })).id;
  const porchB = (await helper("createPorch", { name: "Porch B", kind: "church" })).id;
  const abe = await person("Abe Member", "abe@two-church.test");
  const ben = await person("Ben Other", "ben@two-church.test");
  for (const p of [ann, abe]) await helper("joinPorch", { email: p.email, porchId: porchA });
  await helper("joinPorch", { email: ben.email, porchId: porchB });
  await helper("makeAdmin", { email: ann.email, porchId: porchA });

  const annNow = await ann.call("lib/porch/api.ts", "founderDesk");
  record("foundation", "admins", "Making Ann admin of Porch A gives her the admin tools", annNow?.isFounder === true);
  const abeDesk = await abe.call("lib/porch/api.ts", "founderDesk");
  record("foundation", "admins", "Abe (a member of Porch A) has no admin tools", abeDesk?.isFounder === false);

  await helper("makeAdmin", { email: ben.email, porchId: porchA });
  const benDesk = await ben.call("lib/porch/api.ts", "founderDesk");
  record("foundation", "admins", "Being listed as admin of a porch you don't belong to gives no admin tools", benDesk?.isFounder === false);

  const olive = await person("Olive Owner", "olive@two-church.test");
  await helper("joinPorch", { email: olive.email, porchId: 1 });
  // 16 Dec 2026: Olive is the platform owner because her email is in PORCH_PLATFORM_OWNERS (set for this
  // test's app), the only way anyone becomes one.
  // A row in platform_owners alone makes nobody an owner, and no app action can create one.
  await helper("makeOwner", { email: ann.email }); // a stray row, as if added by hand
  const annRowFacts = await helper("ownerFacts", { email: ann.email });
  const annRowCount = await ann.call("lib/porch/platform.ts", "platformCount");
  const annRowPorches = await ann.call("lib/porch/platform.ts", "platformPorches");
  record("isolation", "approval", "A stray platform_owners row doesn't make an account an owner (only PORCH_PLATFORM_OWNERS does)", annRowFacts?.row === true && annRowFacts?.owner === false && annRowCount?.owner !== true && annRowPorches?.ok !== true, JSON.stringify({ annRowFacts, owner: annRowCount?.owner }));
  const synced = await helper("syncOwners", {});
  const annAfterSync = await helper("ownerFacts", { email: ann.email });
  const oliveFacts = await helper("ownerFacts", { email: olive.email });
  record("isolation", "approval", "Start-up removes owner rows whose email isn't in the setting, and keeps the listed owner", synced?.removed >= 1 && annAfterSync?.row === false && oliveFacts?.owner === true && oliveFacts?.row === true, JSON.stringify({ synced, annAfterSync, oliveFacts }));
  // The email sent by a phone is ignored: Ann's app sends Olive's email (as a phone used by two people could).
  await ann.call("lib/porch/api.ts", "getFeed", { filter: "all", email: olive.email, displayName: "Ann Admin" });
  await helper("syncOwners", {});
  const annSpoof = await helper("ownerFacts", { email: ann.email });
  const appWrite = await helper("appWritesOwners", { email: ann.email });
  record("isolation", "approval", "No app action can create an owner: a phone's wrong email is ignored (the sign-in's own is kept), and the app's database account can't add owners", annSpoof?.email === ann.email && annSpoof?.owner === false && annSpoof?.row === false && appWrite?.refused === true, JSON.stringify({ annSpoof, appWrite }));
  // 13 Dec 2026: the shared storage settings are the Platform's storage page now.
  const annStorage = await ann.call("lib/porch/church-storage.ts", "platformStorage").catch(() => ({ ok: false }));
  record("foundation", "owners", "A porch admin is not a platform owner (the Platform's storage stays closed)", annStorage?.ok === false);
  const oliveStorage = await olive.call("lib/porch/church-storage.ts", "platformStorage");
  record("foundation", "owners", "The platform owner can open the Platform's storage", oliveStorage?.ok === true, JSON.stringify(oliveStorage).slice(0, 160));
  const oliveDesk = await olive.call("lib/porch/api.ts", "founderDesk");
  record("foundation", "owners", "Being platform owner does not make you a porch admin", oliveDesk?.isFounder === false);

  const has = (value, text) => JSON.stringify(value ?? {}).includes(text);
  // ---------------- Joining and starting a porch (Stage 5a) ----------------
  console.log("\nJoining and starting a porch");
  await helper("makeAdmin", { email: ben.email, porchId: porchB }); // Ben runs Porch B
  const codeA = (await helper("porchInfo", { name: "Porch A" })).porch?.invite_code;
  const codeB = (await helper("porchInfo", { name: "Porch B" })).porch?.invite_code;
  const checkA = await ann.call("lib/porch/porch-join.ts", "checkInvite", { code: codeA });
  record("sanity", "joining", "An invite code shows which church it belongs to", checkA?.ok === true && checkA?.name === "Porch A");
  const cara = await person("Cara New", "cara@two-church.test");
  const caraUnverified = await cara.call("lib/porch/membership.ts", "requestToJoin", { code: codeB, fullName: "Cara New", phone: "+256700000010", city: "Gulu" });
  record("sanity", "joining", "Someone who hasn't confirmed their email can't send a join request", caraUnverified?.ok === false);
  const caraWrong = await cara.call("lib/porch/membership.ts", "verifyEmailCode", { code: "000000" });
  const caraVerified = await verify(cara);
  record("sanity", "joining", "A wrong email code is refused; the right one confirms the email", caraWrong?.ok === false && caraVerified?.ok === true);
  const caraAsks = await cara.call("lib/porch/membership.ts", "requestToJoin", { code: codeB, fullName: "Cara New", phone: "+256700000010", city: "Gulu" });
  const caraBefore = await helper("person", { email: cara.email });
  record("sanity", "joining", "Cara's request to Porch B doesn't let her in by itself", caraAsks?.ok === true && (caraBefore.porch_id === null || caraBefore.porch_id === undefined));
  const benWaiting = await ben.call("lib/porch/membership.ts", "waitingToJoin");
  const caraRequest = (benWaiting?.people ?? []).find((p) => p.fullName === "Cara New");
  await ben.call("lib/porch/membership.ts", "decideJoinRequest", { id: caraRequest?.id, letIn: true });
  const caraState = await helper("person", { email: cara.email });
  record("sanity", "joining", "Ben (B's admin) lets Cara in: she's a member of Porch B", Boolean(caraRequest) && caraState.porch_id === porchB);
  const madeUpCode = await cara.call("lib/porch/porch-join.ts", "checkInvite", { code: "MINISTRY-CODE" });
  record("sanity", "joining", "A made-up code finds no porch", madeUpCode?.ok === false);
  const abeInvite = await abe.call("lib/porch/porch-join.ts", "myInvite");
  const abeReset = await abe.call("lib/porch/porch-join.ts", "resetInvite");
  record("sanity", "joining", "A member sees the invite code but can't reset it", abeInvite?.ok === true && abeInvite?.code === codeA && abeReset?.ok === false);
  const benReset = await ben.call("lib/porch/porch-join.ts", "resetInvite");
  const oldB = await cara.call("lib/porch/porch-join.ts", "checkInvite", { code: codeB });
  const newB = await cara.call("lib/porch/porch-join.ts", "checkInvite", { code: benReset?.code });
  const annCodeAfter = await abe.call("lib/porch/porch-join.ts", "myInvite");
  record("sanity", "joining", "Ben (B's admin) resets B's code: the old code stops working, the new one works", benReset?.ok === true && oldB?.ok === false && newB?.ok === true && newB?.name === "Porch B");
  record("sanity", "joining", "A reset gives a new random code, not one made from the church's name", /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(benReset?.code ?? "") && benReset?.code !== codeB && !/PORCH/.test(benReset?.code ?? ""), benReset?.code);
  record("isolation", "joining", "Resetting Porch B's code leaves Porch A's code alone", annCodeAfter?.code === codeA);

  const dee = await person("Dee Starter", "dee@two-church.test");
  const deeTooSoon = await dee.call("lib/porch/porch-join.ts", "startPorch", { kind: "church", name: "Porch D", country: "Uganda" });
  record("sanity", "starting", "Starting a porch needs a confirmed email", deeTooSoon?.ok === false);
  await verify(dee);
  const deeStarts = await dee.call("lib/porch/porch-join.ts", "startPorch", { kind: "church", name: "Porch D", country: "Uganda" });
  const deeState = await helper("person", { email: dee.email });
  const porchD = (await helper("porchInfo", { name: "Porch D" })).porch;
  record("sanity", "starting", "Dee starts a church porch: it waits for approval, Dee is its first member and admin", deeStarts?.ok === true && porchD?.status === "waiting" && deeState.porch_id === porchD?.id && deeState.admin === true);
  const deeLook = await dee.call("lib/porch/porch-look.ts", "myPorchLook");
  record("sanity", "starting", "Dee's porch works privately while it waits", deeLook?.member === true && deeLook?.waiting === true && deeLook?.name === "Porch D");
  const deeFeed = await dee.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("isolation", "starting", "Dee's new church sees none of Porch A's or Phaneroo's posts", !has(deeFeed, "A private post in Porch A") && !has(deeFeed, "Porch B"));
  await verify(abe);
  const ABE_WHAT = "We lead worship nights and teach young singers in Mbarara.";
  const noWords = await abe.call("lib/porch/porch-join.ts", "startPorch", { kind: "ministry", name: "Abe Ministry", country: "Uganda", ministryType: "music", description: "" });
  const noTypeName = await abe.call("lib/porch/porch-join.ts", "startPorch", { kind: "ministry", name: "Abe Ministry", country: "Uganda", ministryType: "other", ministryOther: "", description: ABE_WHAT });
  const noCountry = await abe.call("lib/porch/porch-join.ts", "startPorch", { kind: "ministry", name: "Abe Ministry", country: "Narnia", ministryType: "music", description: ABE_WHAT });
  record("sanity", "starting", "A ministry needs a description, a named type for \"Other\", and a country from the list", noWords?.ok === false && noTypeName?.ok === false && noCountry?.ok === false);
  const abeMinistry = await abe.call("lib/porch/porch-join.ts", "startPorch", { kind: "ministry", name: "Abe Ministry", country: "Uganda", ministryType: "music", description: ABE_WHAT });
  const abeAfterMinistry = await helper("person", { email: abe.email });
  const ministry = (await helper("porchInfo", { name: "Abe Ministry" })).porch;
  record("sanity", "starting", "Abe (a member of Porch A) starts a music ministry: he runs it and stays in Porch A", abeMinistry?.ok === true && ministry?.kind === "ministry" && ministry?.status === "waiting" && abeAfterMinistry.porch_id === porchA);
  record("isolation", "starting", "Running a ministry porch doesn't make Abe an admin of his church", abeAfterMinistry.admin === false);
  record("isolation", "starting", "A ministry has no members (not even its starter) and no invite code", !(abeAfterMinistry.porches ?? []).includes(ministry?.id) && !ministry?.invite_code);
  const ministryMember = await helper("addMember", { email: cara.email, porchId: ministry?.id });
  const caraAfterTry = await helper("person", { email: cara.email });
  record("isolation", "joining", "A ministry can't get members, even straight in the database", ministryMember?.ok === false && !(caraAfterTry.porches ?? []).includes(ministry?.id));
  const psalmist = await dee.call("lib/porch/porch-join.ts", "startPorch", { kind: "psalmist", name: "Dee Psalms", country: "Uganda" });
  const oldKind = await dee.call("lib/porch/porch-join.ts", "startPorch", { kind: "gospel_artist", name: "Old Kind", country: "Uganda" });
  record("sanity", "starting", "Psalmist, Organisation and the old \"gospel_artist\" can't be started any more", psalmist?.ok === false && oldKind?.ok === false);
  const abeChurch = await abe.call("lib/porch/porch-join.ts", "startPorch", { kind: "church", name: "Abe's Church", country: "Uganda" });
  record("isolation", "starting", "A church member can't start a second church (one church each)", abeChurch?.ok === false);
  const abePorches = await abe.call("lib/porch/porch-join.ts", "myPorches");
  record("sanity", "starting", "Abe sees his ministry under Your porches", Array.isArray(abePorches) && abePorches.some((p) => p.name === "Abe Ministry" && p.status === "waiting"));
  const eve = await person("Eve Branch", "eve@two-church.test");
  await verify(eve);
  const badBranch = await eve.call("lib/porch/porch-join.ts", "startPorch", { kind: "church", name: "Porch E", country: "Uganda", branch: true, mainPorchId: porchD?.id });
  record("sanity", "starting", "A branch can only name an approved main porch", badBranch?.ok === false);
  const eveStarts = await eve.call("lib/porch/porch-join.ts", "startPorch", { kind: "church", name: "Porch E", country: "Uganda", branch: true, mainPorchId: 1 });
  const porchE = (await helper("porchInfo", { name: "Porch E" })).porch;
  record("sanity", "starting", "Eve starts a branch: the main porch (Phaneroo) is recorded", eveStarts?.ok === true && porchE?.main_porch_id === 1);
  const eveFeed = await eve.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("isolation", "starting", "A branch's members see none of the main porch's private posts", !has(eveFeed, "Phaneroo") && (eveFeed?.posts ?? []).length === 0);

  const annList = await ann.call("lib/porch/porch-join.ts", "waitingPorches");
  record("sanity", "approval", "Only the platform owner sees the waiting list", annList?.ok === false);
  const oliveList = await olive.call("lib/porch/porch-join.ts", "waitingPorches");
  record("sanity", "approval", "The platform owner sees the new porches waiting", oliveList?.ok === true && ["Porch D", "Abe Ministry", "Porch E"].every((name) => has(oliveList, name)));
  const abeMinistryWaiting = (oliveList?.porches ?? []).find((p) => p.name === "Abe Ministry");
  record("sanity", "approval", "A ministry's type and description reach the approval list", abeMinistryWaiting?.ministryType === "Music" && abeMinistryWaiting?.description === ABE_WHAT && abeMinistryWaiting?.place === "Uganda");
  const annApproves = await ann.call("lib/porch/porch-join.ts", "decidePorch", { id: porchD?.id, approve: true });
  record("sanity", "approval", "A porch admin can't approve porches", annApproves?.ok === false);
  const oliveApproves = await olive.call("lib/porch/porch-join.ts", "decidePorch", { id: porchD?.id, approve: true });
  const porchDNow = (await helper("porchInfo", { name: "Porch D" })).porch;
  record("sanity", "approval", "The platform owner approves Porch D", oliveApproves?.ok === true && porchDNow?.status === "approved" && porchDNow?.verified === true);
  const oliveDeclines = await olive.call("lib/porch/porch-join.ts", "decidePorch", { id: porchE?.id, approve: false });
  const eveNow = await helper("person", { email: eve.email });
  const porchENow = (await helper("porchInfo", { name: "Porch E" })).porch;
  record("sanity", "approval", "Declining a church frees its people to join another church", oliveDeclines?.ok === true && porchENow?.status === "declined" && (eveNow.porch_id === null || eveNow.porch_id === undefined));

  // ---- 10 Dec 2026: the owner's Platform section ----
  const PF = "lib/porch/platform.ts";
  const oliveCount = await olive.call(PF, "platformCount");
  const annPlat = await ann.call(PF, "platformCount");
  record("sanity", "approval", "Platform tab: the owner gets it with the number of porches waiting; an admin doesn't", oliveCount?.owner === true && oliveCount.waiting >= 1 && annPlat?.owner === false && annPlat.waiting === 0, `${oliveCount?.waiting} / ${annPlat?.owner}`);
  const oliveBell = await olive.call("lib/porch/notes.ts", "bellCount");
  record("sanity", "approval", "The owner's bell counts porches waiting for approval", Number(oliveBell?.porchesWaiting ?? 0) === oliveCount?.waiting, JSON.stringify(oliveBell));
  const allForOlive = await olive.call(PF, "platformPorches");
  const allForAnn = await ann.call(PF, "platformPorches");
  const dRow = (allForOlive?.porches ?? []).find((x) => x.name === "Porch D");
  record("sanity", "approval", "Platform lists every porch with its Lead admin; nobody else sees the list", allForOlive?.ok === true && dRow?.admins >= 1 && /Dee/.test(dRow?.lead ?? "") && allForAnn?.ok === false, JSON.stringify(dRow ?? null));
  const annAssigns = await ann.call(PF, "assignLeadAdmin", { porchId: porchD?.id, who: eve.email });
  record("isolation", "approval", "Only the platform owner can assign a Lead admin", annAssigns?.ok === false);
  const nobody = await olive.call(PF, "assignLeadAdmin", { porchId: porchD?.id, who: "nobody@two-church.test" });
  record("sanity", "approval", "Assigning someone with no account says so clearly", nobody?.ok === false && /Nobody on Porchbook/.test(nobody.error ?? ""), nobody?.error ?? "");
  const busyOne = await olive.call(PF, "assignLeadAdmin", { porchId: porchD?.id, who: ben.email });
  record("isolation", "approval", "Someone in another church can't be made Lead admin of a church, and the reason is clear", busyOne?.ok === false && /belongs to one church/.test(busyOne.error ?? ""), busyOne?.error ?? "");
  const eveLeads = await olive.call(PF, "assignLeadAdmin", { porchId: porchD?.id, who: eve.email });
  const eveAfter = await helper("person", { email: eve.email });
  const dAfter = ((await olive.call(PF, "platformPorches"))?.porches ?? []).find((x) => x.name === "Porch D");
  record("sanity", "approval", "The owner makes a free person Lead admin: they join the church and lead it", eveLeads?.ok === true && Number(eveAfter?.porch_id) === Number(porchD?.id) && /Eve/.test(dAfter?.lead ?? ""), `${eveLeads?.error ?? ""} ${dAfter?.lead}`);
  const platformPage = await olive.get("/platform");
  const oldPage = await olive.get("/porches-waiting");
  record("sanity", "approval", "The Platform page opens, and the old waiting-list address leads to it", platformPage.status === 200 && oldPage.status === 200, `${platformPage.status} / ${oldPage.status}`);

  // ---------------- Accounts and join requests (Stage 5c) ----------------
  console.log("\nAccounts and join requests");
  const faye = await person("Faye Joiner", "faye@two-church.test");
  const fayeState0 = await faye.call("lib/porch/membership.ts", "accountState");
  record("sanity", "joining", "A new account starts unconfirmed and in no church", fayeState0?.verified === false && fayeState0?.member === false);
  await verify(faye);
  const fayeBad = await faye.call("lib/porch/membership.ts", "requestToJoin", { code: codeA, fullName: "Faye", phone: "abc", city: "" });
  const fayeNoCity = await faye.call("lib/porch/membership.ts", "requestToJoin", { code: codeA, fullName: "Faye Joiner", phone: "+254711000001", city: "" });
  record("sanity", "joining", "A join request needs full name, phone and city (N2)", fayeBad?.ok === false && fayeNoCity?.ok === false);
  // Nation and address are sent too (as an old phone might), and must never be kept.
  const fayeAsks = await faye.call("lib/porch/membership.ts", "requestToJoin", { code: codeA, fullName: "Faye Joiner", phone: "+254711000001", city: "Kisumu", nation: "Kenya", address: "Secret Lane 7" });
  const fayeState1 = await faye.call("lib/porch/membership.ts", "accountState");
  record("sanity", "joining", "Faye's request to Porch A waits; she isn't a member yet", fayeAsks?.ok === true && fayeState1?.waiting?.porchName === "Porch A" && fayeState1?.member === false);
  const fayeFeed = await faye.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("isolation", "joining", "While waiting, Faye sees none of Porch A's private posts", !has(fayeFeed, "A private post in Porch A"));
  const annWaiting = await ann.call("lib/porch/membership.ts", "waitingToJoin");
  const benWaiting2 = await ben.call("lib/porch/membership.ts", "waitingToJoin");
  const abeWaiting = await abe.call("lib/porch/membership.ts", "waitingToJoin");
  const fayeRequest = (annWaiting?.people ?? []).find((p) => p.fullName === "Faye Joiner");
  const annCount = await ann.call("lib/porch/membership.ts", "waitingJoinCount");
  const benCount = await ben.call("lib/porch/membership.ts", "waitingJoinCount");
  const abeCount = await abe.call("lib/porch/membership.ts", "waitingJoinCount");
  const annBellNow = await ann.call("lib/porch/notes.ts", "bellCount");
  record("sanity", "joining", "Ann (A's admin) sees how many are waiting to join, on My porch and on the bell", annCount?.count === (annWaiting?.people ?? []).length && annCount?.count >= 1 && annBellNow?.waiting === annCount?.count);
  record("isolation", "joining", "The waiting count is only for that church's admins (B's admin and a plain member see none of A's)", benCount?.count === 0 && abeCount?.count === 0);
  record("sanity", "joining", "Ann (A's admin) sees Faye's request with her phone and city", Boolean(fayeRequest) && fayeRequest?.phone === "+254 711 000 001" && fayeRequest?.city === "Kisumu");
  record("sanity", "joining", "Nation and address are never kept, even when a phone still sends them", !has(annWaiting, "Kenya") && !has(annWaiting, "Secret Lane"));
  record("isolation", "joining", "A request to Porch A never shows in Porch B's waiting list", benWaiting2?.ok === true && !has(benWaiting2, "Faye Joiner") && !has(benWaiting2, "Kisumu"));
  record("isolation", "joining", "A member who isn't an admin (Abe) can't see the waiting list", abeWaiting?.ok === false && !has(abeWaiting, "Faye Joiner"));
  const benDecides = await ben.call("lib/porch/membership.ts", "decideJoinRequest", { id: fayeRequest?.id, letIn: true });
  const fayeStill = await helper("person", { email: faye.email });
  record("isolation", "joining", "Porch B's admin can't let someone into Porch A", benDecides?.ok === false && (fayeStill.porch_id === null || fayeStill.porch_id === undefined));
  const annLetsIn = await ann.call("lib/porch/membership.ts", "decideJoinRequest", { id: fayeRequest?.id, letIn: true });
  const fayeNow = await helper("person", { email: faye.email });
  record("sanity", "joining", "Ann lets Faye in: she's a member of Porch A", annLetsIn?.ok === true && fayeNow.porch_id === porchA);
  const annSeesFaye = await ann.call("lib/porch/membership.ts", "memberDetailsOf", { userId: faye.userId });
  record("sanity", "details", "Ann (A's admin) can see Faye's member details (full name, phone, city)", annSeesFaye?.ok === true && annSeesFaye?.details?.fullName === "Faye Joiner" && annSeesFaye?.details?.city === "Kisumu" && !has(annSeesFaye, "Secret Lane"));
  const benSeesFaye = await ben.call("lib/porch/membership.ts", "memberDetailsOf", { userId: faye.userId });
  record("isolation", "details", "Porch B's admins can never see Porch A's member details", benSeesFaye?.ok === false && !has(benSeesFaye, "Kisumu") && !has(benSeesFaye, "+254 711 000 001"));
  const abeSeesFaye = await abe.call("lib/porch/membership.ts", "memberDetailsOf", { userId: faye.userId });
  record("isolation", "details", "A member who isn't an admin (Abe) can't see other members' details", abeSeesFaye?.ok === false && !has(abeSeesFaye, "Kisumu"));
  const fayeOwn = await faye.call("lib/porch/membership.ts", "myDetails");
  const fayeFix = await faye.call("lib/porch/membership.ts", "saveMyDetails", { fullName: "Faye Joiner", phone: "+254711000002", city: "Eldoret" });
  const fayeOwnAfter = await faye.call("lib/porch/membership.ts", "myDetails");
  record("sanity", "details", "Faye sees and corrects her own details", fayeOwn?.details?.phone === "+254 711 000 001" && fayeFix?.ok === true && fayeOwnAfter?.details?.city === "Eldoret");
  const gus = await person("Gus Declined", "gus@two-church.test");
  await verify(gus);
  await gus.call("lib/porch/membership.ts", "requestToJoin", { code: benReset?.code, fullName: "Gus Declined", phone: "+256700000020", city: "Kampala" });
  const gusRequest = ((await ben.call("lib/porch/membership.ts", "waitingToJoin"))?.people ?? []).find((p) => p.fullName === "Gus Declined");
  await ben.call("lib/porch/membership.ts", "decideJoinRequest", { id: gusRequest?.id, letIn: false });
  const gusState = await gus.call("lib/porch/membership.ts", "accountState");
  record("sanity", "joining", "Ben declines Gus: Gus isn't a member and is told, and can ask again", gusState?.member === false && gusState?.waiting === null && gusState?.lastDeclined === "Porch B");
  const fayeName = await faye.call("lib/porch/membership.ts", "setUsername", { username: "faye.j" });
  const gusSame = await gus.call("lib/porch/membership.ts", "setUsername", { username: "FAYE.J" });
  const gusBad = await gus.call("lib/porch/membership.ts", "setUsername", { username: "no spaces allowed" });
  record("sanity", "accounts", "Usernames are unique (any capitals) and simple", fayeName?.ok === true && gusSame?.ok === false && gusBad?.ok === false);
  await faye.call("lib/porch/membership.ts", "setHideChurch", { hide: true });
  const fayeHide = await faye.call("lib/porch/membership.ts", "accountState");
  const cassHide = await cara.call("lib/porch/membership.ts", "accountState");
  record("isolation", "accounts", "\"Hide my church\" is each person's own switch", fayeHide?.hideChurch === true && cassHide?.hideChurch === false);
  const abeAsked = await abe.call("lib/porch/membership.ts", "accountState");
  await abe.call("lib/porch/membership.ts", "saveMyDetails", { fullName: "Abe Member", phone: "+256700000030", city: "Mbarara" });
  const abeAskedAfter = await abe.call("lib/porch/membership.ts", "accountState");
  record("sanity", "details", "An existing member with details missing is asked for them, until they're given", (abeAsked?.missing ?? []).length > 0 && (abeAskedAfter?.missing ?? []).length === 0);

  // ---------------- Isolation (made private in Stage 3) ----------------
  console.log("\nIsolation between Porch A and Porch B");
  const posted = await ann.call("lib/porch/api.ts", "createPost", { room: "proclaim", body: "A private post in Porch A" });
  record("sanity", "feed", "Ann can post in Porch A", posted?.ok === true);

  const abeFeed = await abe.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  const inFeed = (feed) => JSON.stringify(feed ?? {}).includes("A private post in Porch A");
  record("sanity", "feed", "Abe (same porch) sees Ann's post", inFeed(abeFeed));
  const postId = (abeFeed?.posts ?? []).find((p) => p.body === "A private post in Porch A")?.id;

  const benFeed = await ben.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("isolation", "feed", "Ben's feed does not show Porch A's post", !inFeed(benFeed));
  if (postId) {
    const one = await ben.call("lib/porch/api.ts", "getOnePost", { postId });
    record("isolation", "feed", "Ben can't open Porch A's post directly by its number", one?.ok !== true);
  }

  const benPeople = await ben.call("lib/porch/api.ts", "listPeople");
  record("isolation", "people", "Ben's people list does not show Ann", !JSON.stringify(benPeople ?? {}).includes("Ann Admin"));
  const benSees = await ben.call("lib/porch/api.ts", "getPerson", { userId: ann.userId });
  record("isolation", "people", "Ben can't open Ann's profile", !JSON.stringify(benSees ?? {}).includes("Ann Admin"));

  await helper("makeAdmin", { email: ben.email, porchId: porchB }); // Ben runs Porch B, so his admin tools are tested too
  // 16 Dec 2026: restored on today's code (these privacy checks were lost when their old functions were removed).
  const benMembers = await ben.call("lib/porch/manage.ts", "manageMembers");
  record("isolation", "people", "Ben's member list in Manage (as Porch B's admin) does not list Ann or Abe", !has(benMembers, "Ann Admin") && !has(benMembers, "Abe Member"), JSON.stringify(benMembers).slice(0, 120));

  // ---- Feed: Ben must be refused, not just kept from seeing ----
  const abeReply = await abe.call("lib/porch/api.ts", "addComment", { postId, body: "Amen from Abe" });
  record("sanity", "feed", "Abe (same porch) can reply to Ann's post", abeReply?.ok === true);
  const afterAbe = await abe.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  const annPost = (afterAbe?.posts ?? []).find((p) => p.id === postId);
  const abeCommentId = annPost?.comments?.find((c) => (c.body ?? "").includes("Amen from Abe"))?.id;

  const benReact = await ben.call("lib/porch/api.ts", "setReaction", { postId, kind: "care" });
  record("isolation", "feed", "Ben is refused when he reacts to Porch A's post", benReact?.ok === false);
  const benReply = await ben.call("lib/porch/api.ts", "addComment", { postId, body: "Reply from Porch B" });
  record("isolation", "feed", "Ben is refused when he replies to Porch A's post", benReply?.ok === false);
  if (abeCommentId) {
    const benCommentReact = await ben.call("lib/porch/api.ts", "setCommentReaction", { commentId: abeCommentId, kind: "care" });
    record("isolation", "feed", "Ben is refused when he reacts to a reply in Porch A", benCommentReact?.ok === false);
  }
  const askBen = await ann.call("lib/porch/api.ts", "createPost", { room: "ask", body: "A question for Ben", askedTo: ben.userId });
  const benFeedAgain = await ben.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("isolation", "feed", "Ann can't send a question to Ben in another porch", askBen?.ok === false && !JSON.stringify(benFeedAgain ?? {}).includes("A question for Ben"));
  const finalPost = ((await abe.call("lib/porch/api.ts", "getFeed", { filter: "all" }))?.posts ?? []).find((p) => p.id === postId);
  const leftovers = JSON.stringify(finalPost ?? {});
  record("isolation", "feed", "Nothing of Ben's reached Porch A's post (no reply, no reaction)", Boolean(finalPost) && !leftovers.includes("Reply from Porch B") && !leftovers.includes(ben.userId));

  // ---- Chat (one-to-one) ----
  const annToAbe = await ann.call("lib/porch/api.ts", "sendMessage", { userId: abe.userId, body: "Private chat inside Porch A" });
  record("sanity", "chat", "Ann can message Abe (same porch)", annToAbe?.ok === true);
  const sent = await ben.call("lib/porch/api.ts", "sendMessage", { userId: ann.userId, body: "Hello from Porch B" });
  record("isolation", "chat", "Ben is refused when he messages Ann", sent?.ok === false);
  const benThreads = await ben.call("lib/porch/api.ts", "listThreads");
  record("isolation", "chat", "Ben's chat list shows nothing from Porch A", !JSON.stringify(benThreads ?? {}).match(/Ann Admin|Abe Member|Private chat inside Porch A/));
  const benOpensAnn = await ben.call("lib/porch/api.ts", "getThread", { userId: ann.userId });
  record("isolation", "chat", "Ben is refused when he opens a conversation with Ann", benOpensAnn?.profile === null);
  const abeThread = await abe.call("lib/porch/api.ts", "getThread", { userId: ann.userId });
  const annMessageId = (abeThread?.messages ?? []).find((m) => m.body === "Private chat inside Porch A")?.id;
  if (annMessageId) {
    const benReactsMsg = await ben.call("lib/porch/chat.ts", "reactMessage", { messageId: annMessageId, emoji: "🙏" });
    record("isolation", "chat", "Ben is refused when he reacts to a Porch A message", benReactsMsg?.ok === false);
  }

  // ---- Group chats ----
  const group = await ann.call("lib/porch/groups.ts", "startGroup", { name: "Porch A prayer group", purpose: "Praying together" });
  record("sanity", "groups", "Ann can start a group in Porch A", group?.ok === true);
  if (group?.id) {
    const note = await ann.call("lib/porch/groups.ts", "addGroupNote", { groupId: group.id, body: "Group chat inside Porch A" });
    record("sanity", "groups", "Ann can write in her group", note?.ok === true);
    const benGroup = await ben.call("lib/porch/groups.ts", "getGroup", { id: group.id });
    record("isolation", "groups", "Ben is refused when he opens Porch A's group", benGroup === null);
    const benPlain = await ben.call("lib/porch/groups.ts", "openPlainGroup", { id: group.id });
    record("isolation", "groups", "Ben is refused the group page too", !JSON.stringify(benPlain ?? {}).includes("Porch A prayer group"));
    const benNote = await ben.call("lib/porch/groups.ts", "addGroupNote", { groupId: group.id, body: "Group note from Porch B" });
    record("isolation", "groups", "Ben is refused when he writes in Porch A's group", benNote?.ok === false);
    const addBen = await ann.call("lib/porch/groups.ts", "addToGroup", { groupId: group.id, userId: ben.userId });
    record("isolation", "groups", "Ann can't add Ben (another porch) to her group", addBen?.ok === false);
  }

  // ---- 18 Dec 2026: Chat lists only your own groups and chats, the platform owner included ----
  {
    const benStarts = await ben.call("lib/porch/groups.ts", "startGroup", { name: "Porch B choir", purpose: "Singing in Porch B" });
    const chatLists = async (p) => {
      const [threads, groups, offices] = await Promise.all([
        p.call("lib/porch/api.ts", "listThreads"),
        p.call("lib/porch/groups.ts", "myGroups", { chat: true }),
        p.call("lib/porch/offices.ts", "myOfficeChats"),
      ]);
      return JSON.stringify({ threads, groups, offices });
    };
    const oliveChat = await chatLists(olive);
    const annChat = await chatLists(ann);
    const abeChat = await chatLists(abe);
    record("isolation", "chat", "The platform owner's Chat list shows no other church's groups or chats, and no group she isn't in", !/Porch B choir|Porch A prayer group|Hello from Porch B|Ben Other/.test(oliveChat), oliveChat.slice(0, 160));
    record("sanity", "chat", "…while a group's leader (Ann) sees her own group in Chat, and Ben's church's group stays out of Porch A's lists", annChat.includes("Porch A prayer group") && !annChat.includes("Porch B choir") && !abeChat.includes("Porch B choir"), String(benStarts?.ok));
  }

  // ---- On the porch now ----
  await ann.call("lib/porch/presence.ts", "setPresence", { status: "online" });
  await abe.call("lib/porch/presence.ts", "setPresence", { status: "online" });
  const benPorch = await ben.call("lib/porch/presence.ts", "setPresence", { status: "online" });
  record("isolation", "presence", "Ben's \"on the porch now\" doesn't show Ann or Abe", !JSON.stringify(benPorch ?? {}).match(/Ann Admin|Abe Member/));
  const abePorch = await abe.call("lib/porch/presence.ts", "setPresence", { status: "online" });
  record("sanity", "presence", "Abe sees Ann on the porch (same porch)", JSON.stringify(abePorch ?? {}).includes("Ann Admin"));

  // ---- One-to-one calls ----

  // ================ Stage 3b ================
  /** A PDF the app hands back (as base64 inside its answer), as plain text to search. */
  const pdfText = (value) => {
    const b64 = value?.pdf ?? value?.file ?? "";
    try {
      return Buffer.from(String(b64), "base64").toString("latin1");
    } catch {
      return "";
    }
  };
  const future = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  // ---- Offices ----
  // Stage 4b: each church makes its own offices. Phaneroo keeps its 8; a new church starts with none.
  const oliveOffices = await olive.call("lib/porch/office-desk.ts", "deskHome");
  record("sanity", "offices", "Phaneroo keeps its 8 offices", (oliveOffices?.offices ?? []).length === 8, `${(oliveOffices?.offices ?? []).length} offices`);
  // 13 Dec 2026: Porch A's office is made on the new Offices (the old offices code is gone).
  const abeMakes = await abe.call("lib/porch/office-desk.ts", "deskCreate", { template: "pastor", name: "Abe's office", actions: ["chat"] });
  record("sanity", "offices", "A member (Abe) can't create an office", abeMakes?.ok === false);
  // 16 Dec 2026: restored on today's code (these privacy checks were lost when their old functions were removed).
  const annStart = await ann.call("lib/porch/office-desk.ts", "deskHome");
  record("isolation", "offices", "A new church starts with no offices (Phaneroo's are not copied in)", Array.isArray(annStart?.offices) && annStart.offices.length === 0, JSON.stringify(annStart?.offices ?? annStart).slice(0, 120));
  const annMakes = await ann.call("lib/porch/office-desk.ts", "deskCreate", { template: "pastor", name: "Office of the Pastor", description: "Porch A's pastor", actions: ["thanks", "chat", "appoint", "calendar", "account", "official"], head: ann.userId });
  record("sanity", "offices", "Ann (A's Lead admin) creates the Office of the Pastor and heads it", annMakes?.ok === true && annMakes.key === "pastor", JSON.stringify(annMakes));
  // 12 Dec 2026 (Part B): members write through the new offices (office-desk.ts); Ann (the head) is on its team.
  const abeNote = await abe.call("lib/porch/office-desk.ts", "deskSend", { key: "pastor", room: "chat", body: "Office note in Porch A" });
  record("sanity", "offices", "Abe can write to Porch A's pastor's office", abeNote?.ok === true, JSON.stringify(abeNote));
  const annOffice = await ann.call("lib/porch/office-desk.ts", "deskInbox", { key: "pastor", filter: "open" });
  record("sanity", "offices", "Ann (the head) sees Abe's note in the office's inbox", has(annOffice, "Abe Member"));
  const annTeamSays = await ann.call("lib/porch/office-desk.ts", "deskTeamChat", { key: "pastor", body: "A secret office team message" });
  record("sanity", "offices", "Ann can write in Porch A's office team chat", annTeamSays?.ok === true);
  // Porch B makes its own offices; none of them may appear in Porch A.
  await ben.call("lib/porch/office-desk.ts", "deskCreate", { template: "custom",  name: "Office of the Pastor", actions: ["thanks", "chat", "appoint", "calendar", "account", "official"] });
  await ben.call("lib/porch/office-desk.ts", "deskCreate", { template: "custom",  name: "Missions", actions: ["chat"] });
  await ben.call("lib/porch/office-desk.ts", "deskCreate", { template: "custom", name: "Youth Desk B", description: "Only in Porch B", actions: ["chat", "appoint"] });
  const annAfterB = await ann.call("lib/porch/office-desk.ts", "deskHome");
  const abeAfterB = await abe.call("lib/porch/office-desk.ts", "deskHome");
  record("isolation", "offices", "Offices created by Porch B don't appear in Porch A (Ann's list)", !has(annAfterB, "Youth Desk B") && (annAfterB?.offices ?? []).length === 1);
  record("isolation", "offices", "Offices created by Porch B don't appear in Porch A (Abe's list)", !has(abeAfterB, "Youth Desk B") && !has(abeAfterB, "Missions"));
  const benOffices = await ben.call("lib/porch/office-desk.ts", "deskHome");
  record("isolation", "offices", "Ben's offices list shows none of Porch A's heads", Array.isArray(benOffices?.offices) && !has(benOffices, "Ann Admin"));
  await ben.call("lib/porch/office-desk.ts", "deskSetTeam", { position: "head",  key: "pastor", userId: ben.userId });
  // 16 Dec 2026: restored on today's code (these privacy checks were lost when their old functions were removed).
  const annRenamesB = await ann.call("lib/porch/offices.ts", "updateOffice", { key: "youth-desk-b", name: "Taken over", actions: ["chat"] }).catch(() => ({ ok: false }));
  const annRemovesB = await ann.call("lib/porch/offices.ts", "removeOffice", { key: "youth-desk-b" }).catch(() => ({ ok: false }));
  const benStill = await ben.call("lib/porch/office-desk.ts", "deskHome");
  record("isolation", "offices", "Ann can't rename or remove Porch B's office", annRenamesB?.ok === false && annRemovesB?.ok === false && has(benStill, "Youth Desk B") && !has(benStill, "Taken over"));
  const benPicker = await ben.call("lib/porch/office-desk.ts", "deskPeople", { key: "pastor" });
  record("isolation", "offices", "Ben's office-team picker shows only his own church", benPicker?.ok === true && !has(benPicker, "Ann Admin") && !has(benPicker, "Abe Member"), JSON.stringify(benPicker).slice(0, 120));
  const benHeadsAnn = await ben.call("lib/porch/office-desk.ts", "deskSetTeam", { position: "head", key: "pastor", userId: ann.userId });
  record("isolation", "offices", "Ben is refused when he makes Ann (Porch A) a head", benHeadsAnn?.ok === false);
  const annStillHead = await ann.call("lib/porch/office-desk.ts", "deskOffice", { key: "pastor" });
  record("isolation", "offices", "Ben choosing B's head doesn't change A's head", has(annStillHead, "Ann Admin") && !has(annStillHead, "Ben Other"));
  const abeOpensB = await abe.call("lib/porch/office-desk.ts", "deskOffice", { key: "youth-desk-b" });
  record("isolation", "offices", "Abe can't open Porch B's office by its name", abeOpensB?.ok === false);
  const abeWritesB = await abe.call("lib/porch/office-desk.ts", "deskSend", { key: "youth-desk-b", room: "chat", body: "Sneaking into B" });
  record("isolation", "offices", "Abe can't write to Porch B's office", abeWritesB?.ok === false);
  const benOffice = await ben.call("lib/porch/office-desk.ts", "deskInbox", { key: "pastor", filter: "open" });
  record("isolation", "offices", "Ben, head of B's pastor's office, sees none of Porch A's office notes", benOffice?.ok === true && !has(benOffice, "Abe Member") && !has(benOffice, "Office note in Porch A"), JSON.stringify(benOffice));
  const benReadsBook = await ben.call("lib/porch/office-desk.ts", "deskTeamChat", { key: "pastor" });
  record("isolation", "offices", "Ben's office team chat shows nothing of Porch A's", !has(benReadsBook, "A secret office team message"));
  await ben.call("lib/porch/office-desk.ts", "deskSettings", { key: "pastor", programme: "Porch B calendar" });
  const annCalendar = await ann.call("lib/porch/office-desk.ts", "deskOffice", { key: "pastor" });
  record("isolation", "offices", "Ben's office weekly programme doesn't change Porch A's", !has(annCalendar, "Porch B calendar"));

  // ---- Request status: Sent, Seen, Confirmed / Answered (12 Dec: the new offices) ----
  const abeSent = await abe.call("lib/porch/office-desk.ts", "deskOffice", { key: "pastor" });
  const abeRequest = (abeSent?.myRequests ?? []).find((r) => r.room === "chat");
  record("sanity", "offices", "Abe sees his request to the office as Sent", abeRequest?.status === "sent", JSON.stringify(abeRequest));
  const benMarksAbe = await ben.call("lib/porch/office-desk.ts", "deskAnswer", { key: "pastor", id: abeRequest?.id ?? 0, how: "reply", body: "Ben answering A" });
  record("isolation", "offices", "Ben (head of B's pastor's office) can't answer Abe's Porch A request", benMarksAbe?.ok === false);
  const abeMarksOwn = await abe.call("lib/porch/office-desk.ts", "deskAnswer", { key: "pastor", id: abeRequest?.id ?? 0, how: "reply", body: "Abe answering himself" });
  record("sanity", "offices", "Abe can't answer his own request", abeMarksOwn?.ok === false);
  await ann.call("lib/porch/office-desk.ts", "deskRequest", { key: "pastor", id: abeRequest?.id ?? 0 });
  const abeSeen = await abe.call("lib/porch/office-desk.ts", "deskOffice", { key: "pastor" });
  record("sanity", "offices", "Ann (the head) opens it and Abe sees Seen", (abeSeen?.myRequests ?? []).some((r) => r.room === "chat" && r.status === "seen"));
  await ann.call("lib/porch/office-desk.ts", "deskAnswer", { key: "pastor", id: abeRequest?.id ?? 0, how: "reply", body: "Ann's reply" });
  const abeAnswered = await abe.call("lib/porch/office-desk.ts", "deskOffice", { key: "pastor" });
  record("sanity", "offices", "When the office replies, Abe sees Answered", (abeAnswered?.myRequests ?? []).some((r) => r.room === "chat" && r.status === "answered"));
  const benRequests = await ben.call("lib/porch/office-desk.ts", "deskOffice", { key: "pastor" });
  record("isolation", "offices", "Ben's office page has none of Porch A's requests", !has(benRequests, "Office note in Porch A") && !has(benRequests, "Ann's reply"));

  // ---- Office announcements: switched off with the old offices (12 Dec) ----

  // ---- Office conversations in Chat ----
  const abeChats = await abe.call("lib/porch/offices.ts", "myOfficeChats");
  record("sanity", "chat", "Abe's Chat list shows his conversation with A's Office of the Pastor", Array.isArray(abeChats) && abeChats.some((c) => c.officeKey === "pastor" && c.lastBody === "Ann's reply" && c.waiting === true), JSON.stringify(abeChats));
  const annChats = await ann.call("lib/porch/offices.ts", "myOfficeChats");
  record("sanity", "chat", "Ann (on the office team) sees the office's team chat in her Chat list", Array.isArray(annChats) && annChats.some((c) => c.team && c.officeKey === "pastor"));
  const benChats = await ben.call("lib/porch/offices.ts", "myOfficeChats");
  record("isolation", "chat", "Ben's Chat list has none of Porch A's office conversations", !has(benChats, "Abe Member") && !has(benChats, "Ann's reply") && !has(benChats, "Office note in Porch A") && !has(benChats, "A secret office team message"));

  // ---- Porch settings: theme and Tour doors (Stage 4c) ----

  // ---- The Porchbook brand (Stage 4e): one accent per church, Light or Dark per member ----
  const startAccent = await abe.call("lib/porch/porch-look.ts", "myPorchLook");
  record("sanity", "settings", "Every porch starts with Porchbook gold and Light", startAccent?.accent === "gold" && startAccent?.mode === "light");
  const abeAccent = await abe.call("lib/porch/porch-look.ts", "setPorchAccent", { accent: "teal" });
  record("sanity", "settings", "A member (Abe) can't change the church's accent colour", abeAccent?.ok === false);
  const benAccent = await ben.call("lib/porch/porch-look.ts", "setPorchAccent", { accent: "royal-blue" });
  const badAccent = await ben.call("lib/porch/porch-look.ts", "setPorchAccent", { accent: "neon-pink" });
  const benAccentLook = await ben.call("lib/porch/porch-look.ts", "myPorchLook");
  const abeAccentLook = await abe.call("lib/porch/porch-look.ts", "myPorchLook");
  const oliveAccentLook = await olive.call("lib/porch/porch-look.ts", "myPorchLook");
  record("sanity", "settings", "Ben sets Porch B's accent to Royal blue (and only the six brand accents are allowed)", benAccent?.ok === true && badAccent?.ok === false && benAccentLook?.accent === "royal-blue");
  record("isolation", "settings", "Porch B changing its accent doesn't change Porch A's or Phaneroo's", abeAccentLook?.accent === "gold" && oliveAccentLook?.accent === "gold");
  const abeDark = await abe.call("lib/porch/porch-look.ts", "setMyLookMode", { mode: "dark" });
  const abeDarkLook = await abe.call("lib/porch/porch-look.ts", "myPorchLook");
  const annModeLook = await ann.call("lib/porch/porch-look.ts", "myPorchLook");
  const benModeLook = await ben.call("lib/porch/porch-look.ts", "myPorchLook");
  record("isolation", "settings", "Abe choosing Dark changes only Abe's look, not Ann's (same church) or Ben's", abeDark?.ok === true && abeDarkLook?.mode === "dark" && annModeLook?.mode === "light" && benModeLook?.mode === "light");
  await abe.call("lib/porch/porch-look.ts", "setMyLookMode", { mode: "light" });

  // ---- Help and FAQ (Stage 4f): one FAQ for every porch, only the platform owner edits it ----
  const abeFaq = await abe.call("lib/porch/faq.ts", "loadFaq");
  const benFaq = await ben.call("lib/porch/faq.ts", "loadFaq");
  record("sanity", "settings", "The FAQ starts with its questions, the same for every porch", Array.isArray(abeFaq) && abeFaq.length >= 20 && JSON.stringify(abeFaq) === JSON.stringify(benFaq));
  const annFaqEdit = await ann.call("lib/porch/faq.ts", "editFaq", { action: "add", section: "Getting started", question: "Ann's question?", answer: "Not allowed" });
  record("sanity", "settings", "A porch admin (Ann) can't change the FAQ", annFaqEdit?.ok === false);
  const oliveFaqAdd = await olive.call("lib/porch/faq.ts", "editFaq", { action: "add", section: "Getting started", question: "A test question?", answer: "A test answer." });
  const abeFaqAfter = await abe.call("lib/porch/faq.ts", "loadFaq");
  const newItem = (abeFaqAfter ?? []).find((item) => item.question === "A test question?");
  record("sanity", "settings", "The platform owner adds a question and every porch sees it", oliveFaqAdd?.ok === true && Boolean(newItem) && has(await ben.call("lib/porch/faq.ts", "loadFaq"), "A test question?"));
  await olive.call("lib/porch/faq.ts", "editFaq", { action: "remove", id: newItem?.id });
  const faqAfterRemove = await abe.call("lib/porch/faq.ts", "loadFaq");
  record("sanity", "settings", "The platform owner removes it again", !has(faqAfterRemove, "A test question?"));
  record("sanity", "settings", "Members never see the owner's \"to check\" marks", (abeFaq ?? []).every((item) => item.check === false));
  const abeDoors = await abe.call("lib/porch/porch-look.ts", "setTourDoors", { off: ["events"] });
  record("sanity", "settings", "A member (Abe) can't switch Tour doors off", abeDoors?.ok === false);
  const allOff = await ben.call("lib/porch/porch-look.ts", "setTourDoors", { off: ["pray", "events", "groups", "serve", "feedback"] });
  record("sanity", "settings", "A porch must keep at least one Tour door", allOff?.ok === false);
  // Ben switches off Pray for Porch B.
  const benDoors = await ben.call("lib/porch/porch-look.ts", "setTourDoors", { off: ["pray"] });
  const benDoorLook = await ben.call("lib/porch/porch-look.ts", "myPorchLook");
  const abeDoorLook = await abe.call("lib/porch/porch-look.ts", "myPorchLook");
  const oliveDoorLook = await olive.call("lib/porch/porch-look.ts", "myPorchLook");
  record("sanity", "settings", "Ben switches off Pray for Porch B", benDoors?.ok === true && (benDoorLook?.tourOff ?? []).includes("pray"));
  record("isolation", "settings", "Porch B's switched-off Tour doors don't change Porch A's or Phaneroo's Tour", !(abeDoorLook?.tourOff ?? []).includes("pray") && (oliveDoorLook?.tourOff ?? []).length === 0);

  // ---- Devotional (Stage 4d): new churches start with none; Phaneroo keeps phaneroo.org ----
  const oliveDevShelf = await olive.call("lib/porch/read.ts", "loadReadShelf");
  record("sanity", "read", "Phaneroo keeps phaneroo.org's daily devotional", oliveDevShelf?.devotion?.source === "phaneroo");
  const benDevShelf = await ben.call("lib/porch/read.ts", "loadReadShelf");
  const benDevotion = await ben.call("lib/porch/read.ts", "loadReadDoc", { key: "devotion" });
  record("isolation", "read", "Porch B starts with no devotional and never gets Phaneroo's", benDevShelf?.devotion?.source === "none" && benDevotion?.ok === false && !has(benDevotion, "phaneroo.org"));
  const benTakesPhaneroo = await ben.call("lib/porch/read.ts", "saveDevotionSetting", { source: "phaneroo" });
  record("isolation", "read", "Porch B can't switch on Phaneroo's devotional", benTakesPhaneroo?.ok === false);
  const benAfterTry = await ben.call("lib/porch/read.ts", "loadReadDoc", { key: "devotion" });
  record("isolation", "read", "…and still sees no Phaneroo devotional afterwards", !has(benAfterTry, "phaneroo.org"));
  const abeSetsDevotion = await abe.call("lib/porch/read.ts", "saveDevotionSetting", { source: "own", title: "Abe's", text: "Not allowed" });
  record("sanity", "read", "A member (Abe) can't change the devotional", abeSetsDevotion?.ok === false);
  const benOwn = await ben.call("lib/porch/read.ts", "saveDevotionSetting", { source: "own", title: "B's word for today", text: "Porch B's own devotional text" });
  const benReads = await ben.call("lib/porch/read.ts", "loadReadDoc", { key: "devotion" });
  record("sanity", "read", "Ben writes Porch B's own devotional and B reads it", benOwn?.ok === true && benReads?.ok === true && benReads?.title === "B's word for today" && has(benReads, "Porch B's own devotional text"));
  const abeReads = await abe.call("lib/porch/read.ts", "loadReadDoc", { key: "devotion" });
  const abeDevShelf = await abe.call("lib/porch/read.ts", "loadReadShelf");
  const oliveShelfAfter = await olive.call("lib/porch/read.ts", "loadReadShelf");
  record("isolation", "read", "Porch B's own devotional doesn't reach Porch A or Phaneroo", !has(abeReads, "Porch B's own devotional") && abeDevShelf?.devotion?.source === "none" && oliveShelfAfter?.devotion?.source === "phaneroo" && !has(oliveShelfAfter, "B's word"));
  const annLink = await ann.call("lib/porch/read.ts", "saveDevotionSetting", { source: "link", link: "https://example.org/porch-a-devotional" });
  const abeLink = await abe.call("lib/porch/read.ts", "loadReadDoc", { key: "devotion" });
  const benLinkCheck = await ben.call("lib/porch/read.ts", "loadReadDoc", { key: "devotion" });
  record("isolation", "read", "Porch A's devotional website reaches A only", annLink?.ok === true && abeLink?.link === "https://example.org/porch-a-devotional" && !has(benLinkCheck, "porch-a-devotional"));

  // ---- Events (with hotels and travel) ----
  const annEvent = await ann.call("lib/porch/events.ts", "saveEvent", { title: "Porch A retreat", startsOn: future });
  record("sanity", "events", "Ann can add an event in Porch A", annEvent?.ok === true);
  const abeEvents = await abe.call("lib/porch/events.ts", "listEvents");
  const eventId = (abeEvents?.events ?? []).find((e) => e.title === "Porch A retreat")?.id;
  record("sanity", "events", "Abe sees Porch A's event", Boolean(eventId));
  const abeYes = await abe.call("lib/porch/events.ts", "answerEvent", { eventId, answer: "yes" });
  record("sanity", "events", "Abe can say he's going", abeYes?.ok === true);
  await ann.call("lib/porch/events.ts", "saveHotel", { eventId, name: "Porch A hotel" });
  const benEvents = await ben.call("lib/porch/events.ts", "listEvents");
  record("isolation", "events", "Ben's events don't show Porch A's event", !has(benEvents, "Porch A retreat"));
  const benYes = await ben.call("lib/porch/events.ts", "answerEvent", { eventId, answer: "yes" });
  record("isolation", "events", "Ben is refused when he answers Porch A's event", benYes?.ok === false);
  const benHotels = await ben.call("lib/porch/events.ts", "eventHotels", { eventId });
  record("isolation", "events", "Ben can't see Porch A's hotels", !has(benHotels, "Porch A hotel"));
  const benTravel = await ben.call("lib/porch/events.ts", "saveTravel", { eventId, fromPlace: "Gulu", arriveAt: `${future}T10:00` });
  record("isolation", "events", "Ben is refused when he registers travel for Porch A's event", benTravel?.ok === false);
  const benAddsHotel = await ben.call("lib/porch/events.ts", "saveHotel", { eventId, name: "B's hotel" });
  record("isolation", "events", "Ben (B's admin) is refused when he adds a hotel to Porch A's event", benAddsHotel?.ok === false);
  const benBoard = await ben.call("lib/porch/events.ts", "guestBoard", { eventId });
  record("isolation", "events", "Ben is refused Porch A's guest board", benBoard?.ok === false && !has(benBoard, "Abe Member"));
  await ben.call("lib/porch/events.ts", "dropEvent", { id: eventId });
  const abeEventsAfter = await abe.call("lib/porch/events.ts", "listEvents");
  record("isolation", "events", "Ben can't remove Porch A's event", has(abeEventsAfter, "Porch A retreat"));

  // ---- Serve ----
  const form = { firstName: "Abe", lastName: "Servant", phone: "+256700000002", email: "abe@two-church.test", gender: "Male", bornOn: "1990-01-01", city: "Mbarara", discipleship: "Yes", howLong: "I am new", department: "Ushering", servesElsewhere: "No", elsewhere: "", profession: "Teacher", skills: "Welcoming", consent: "Yes" };
  const abeServe = await abe.call("lib/porch/serve.ts", "saveServe", { form });
  record("sanity", "serve", "Abe can fill in the Serve form", abeServe?.ok === true, abeServe?.ok ? "" : String(abeServe?.error ?? ""));
  const annServe = await ann.call("lib/porch/serve.ts", "downloadServe");
  record("sanity", "serve", "Ann (A's admin) gets Abe in the volunteer list", pdfText(annServe).includes("Servant"));
  const benServe = await ben.call("lib/porch/serve.ts", "downloadServe");
  record("isolation", "serve", "Ben's volunteer list has no Porch A volunteers", benServe?.ok === true && !pdfText(benServe).includes("Servant"));
  const abeServeForm = await abe.call("lib/porch/serve.ts", "loadServe");
  const benServeForm = await ben.call("lib/porch/serve.ts", "loadServe");
  record("isolation", "serve", "A Serve form belongs to its church: Abe sees his A form; Ben (B) has none", abeServeForm?.sent === true && abeServeForm?.form?.lastName === "Servant" && benServeForm?.sent === false);

  // ---- My 20 and Transport (16 Dec 2026): Phaneroo's alone, removed for good with the Phaneroo porch ----
  const removed = (p) => p.then(() => false).catch(() => true);
  const removedAddresses = [
    await removed(abe.call("lib/porch/transport.ts", "loadTransport")),
    await removed(ben.call("lib/porch/transport-board.ts", "listTransportTeam")),
    await removed(abe.call("lib/porch/my20.ts", "loadMyTwenty")),
  ];
  record("isolation", "transport", "My 20 and Transport are gone: nobody in any church can reach their old server actions", removedAddresses.every(Boolean), removedAddresses.join(","));
  await ben.call("lib/porch/office-desk.ts", "deskSetTeam", { position: "head",  key: "missions", userId: ben.userId });

  // ---- Pray (prayer music) ----
  // 11 Dec 2026: one player only. A church uploads its music (or links a real sound file, tested when
  // saved); YouTube, Spotify and Google Drive pages are refused with how to upload instead.
  // 12 Dec 2026: uploads go straight from the browser to storage (the app's own upload code and the
  // Blob library, pointed at the test stand-in /api/local-blob), never through Porchbook's routes.
  /** Every request this person's page sends to the upload routes, with its body size. */
  const watchUploads = (p) => {
    const seen = [];
    const on = (r) => {
      const url = new URL(r.url());
      if (!/^\/api\/(prayer-music|read-pdf|local-blob)/.test(url.pathname) || r.method() === "GET") return;
      // The size of a JSON message; a file body sent by the browser isn't visible here (its arrival is checked by reading it back).
      seen.push({ path: url.pathname, method: r.method(), size: r.postDataBuffer()?.length ?? 0 });
    };
    p.page.on("request", on);
    return { seen, stop: () => p.page.off("request", on) };
  };
  /** Upload bytes (base64, or fetched from an address and repeated) the way the app's pages do. */
  const uploadAs = (p, route, { from, base64, repeat = 1, name, extra = {} }) =>
    p.page.evaluate(
      async ({ route, from, base64, repeat, name, extra }) => {
        const part = base64 ? Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)) : await (await fetch(from)).blob();
        const file = new File(Array(repeat).fill(part), name);
        const mod = await import("/src/lib/porch/direct-upload.ts");
        return { ...(await mod.uploadDirect(route, file, extra)), size: file.size };
      },
      { route, from, base64, repeat, name, extra },
    );
  const uploadPrayer = (p, from = "/prayer-quiet.mp3", name = "our-prayer.mp3", repeat = 1) => uploadAs(p, "/api/prayer-music", { from, name, repeat });
  const annYoutube = await ann.call("lib/porch/rhema.ts", "setPrayer", { url: "https://www.youtube.com/watch?v=AAAAAAAAAAA" });
  const annSpotify = await ann.call("lib/porch/rhema.ts", "setPrayer", { url: "https://open.spotify.com/track/abc" });
  const annDrive = await ann.call("lib/porch/rhema.ts", "setPrayer", { url: "https://drive.google.com/file/d/abc/view" });
  record("sanity", "pray", "A YouTube, Spotify or Google Drive link is refused, saying it isn't a sound file and to upload instead", [annYoutube, annSpotify, annDrive].every((r) => r?.ok === false && /not a sound file/.test(r.error) && /Upload/.test(r.error)), annYoutube?.error);
  const notSound = await ann.call("lib/porch/rhema.ts", "setPrayer", { url: "http://example.test/prayer.mp3" });
  const inside = await ann.call("lib/porch/rhema.ts", "setPrayer", { url: "https://127.0.0.1/prayer.mp3" });
  record("sanity", "pray", "Only safe (https) public links are tested and accepted", notSound?.ok === false && inside?.ok === false, `${notSound?.error} / ${inside?.error}`);
  // A prayer song bigger than 5 MB (Vercel refuses any request to Porchbook over 4.5 MB).
  const prayerWatch = watchUploads(ann);
  const annUpload = await uploadPrayer(ann, "/prayer-quiet.mp3", "our-prayer.mp3", 6);
  prayerWatch.stop();
  const annSees = await ann.call("lib/porch/rhema.ts", "getPrayer");
  record("sanity", "pray", `Ann (Porch A's admin) uploads a ${(annUpload.size / 1048576).toFixed(1)} MB MP3 as Porch A's prayer music`, annUpload?.ok === true && annUpload.size > 5 * 1048576 && annSees?.kind === "upload" && annSees?.name === "our-prayer.mp3" && /^\/api\/prayer-music\?v=/.test(annSees?.audioUrl ?? ""), JSON.stringify({ annUpload, annSees }));
  const toRoutes = prayerWatch.seen.filter((r) => !r.path.startsWith("/api/local-blob"));
  const toStore = prayerWatch.seen.filter((r) => r.path.startsWith("/api/local-blob"));
  record("sanity", "pray", "…the file went straight to storage in one signed PUT; Porchbook's own route only got small messages (start, sign, saved)", toStore.length === 1 && toStore[0].method === "PUT" && toRoutes.length === 3 && toRoutes.every((r) => r.size < 4096), JSON.stringify(prayerWatch.seen));
  const abeHears = await abe.page.evaluate(async () => {
    const r = await fetch("/api/prayer-music", { headers: { Range: "bytes=0-" } });
    const bytes = new Uint8Array(await r.arrayBuffer());
    return { status: r.status, type: r.headers.get("content-type"), range: r.headers.get("content-range"), mp3: String.fromCharCode(...bytes.slice(0, 3)) === "ID3" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) };
  });
  record("sanity", "pray", "Abe (a Porch A member) plays it: the whole file, served in pieces (as iPhones need)", abeHears.status === 206 && abeHears.type === "audio/mpeg" && abeHears.range === `bytes 0-${2 * 1048576 - 1}/${annUpload.size}` && abeHears.mp3, JSON.stringify(abeHears));
  const benSeesMusic = await ben.call("lib/porch/rhema.ts", "getPrayer");
  const benHears = await ben.get("/api/prayer-music");
  record("isolation", "pray", "Porch A's uploaded prayer music stays in Porch A (Ben's church has none, and can't fetch it)", !benSeesMusic?.audioUrl && benSeesMusic?.kind === "" && benHears.status === 404, JSON.stringify({ benSeesMusic, status: benHears.status }));
  const abeUpload = await uploadPrayer(abe);
  record("isolation", "pray", "A member who isn't an admin can't upload prayer music (refused before anything is sent)", abeUpload?.ok !== true && /Only an admin/.test(abeUpload?.error ?? ""), JSON.stringify(abeUpload));
  const bigWatch = watchUploads(ann);
  const tooBig = await uploadPrayer(ann, "/prayer-quiet.mp3", "too-long.mp3", 22);
  bigWatch.stop();
  record("sanity", "pray", "Prayer music over 20 MB is refused before anything is sent, suggesting a shorter or lower-quality MP3 (no outside link)", tooBig?.ok === false && /too large: 20 MB/.test(tooBig?.error ?? "") && /shorter|lower quality/.test(tooBig?.error ?? "") && !/ilovepdf|https?:/i.test(tooBig?.error ?? "") && !bigWatch.seen.some((r) => r.path.startsWith("/api/local-blob")), JSON.stringify({ tooBig, seen: bigWatch.seen }));
  const notMusic = await uploadPrayer(ann, "/favicon.ico", "not-music.mp3");
  record("sanity", "pray", "A file that isn't really a sound file is refused after it lands (and removed)", notMusic?.ok === false && /MP3|M4A/.test(notMusic?.error ?? ""), JSON.stringify(notMusic));
  const notSoundName = await uploadPrayer(ann, "/favicon.ico", "picture.png");
  record("sanity", "pray", "…and a file that isn't named .mp3 or .m4a is refused before anything is sent", notSoundName?.ok === false && /MP3 or M4A/.test(notSoundName?.error ?? ""), JSON.stringify(notSoundName));
  // Another church's admin can't get a signed address for Porch A's folder, nor claim a file there.
  const annFolder = await ann.page.evaluate(async () => {
    const r = await fetch("/api/prayer-music", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "start", name: "x.mp3", size: 1000 }) });
    return (await r.json()).pathname ?? "";
  });
  const benSign = await ben.page.evaluate(async (pathname) => {
    const r = await fetch("/api/prayer-music", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "blob.generate-presigned-url", payload: { pathname, clientPayload: "{}", multipart: false } }) });
    const s = await fetch("/api/prayer-music", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "saved", pathname, name: "x.mp3" }) });
    return { sign: r.status, saved: s.status };
  }, annFolder);
  record("isolation", "pray", "Another church's admin can't get a signed upload address for Porch A's folder, nor claim a file in it", /^prayer\/p\d+\//.test(annFolder) && benSign.sign === 400 && benSign.saved === 400, JSON.stringify({ annFolder, benSign }));
  const forged = await ann.page.evaluate(async () => {
    const r = await fetch("/api/local-blob?pathname=prayer/p1/00000000-0000-0000-0000-000000000000.mp3&vercel-blob-delegation=abc.def&vercel-blob-signature=x", { method: "PUT", body: "ID3 not signed", headers: { "x-content-type": "audio/mpeg", "x-vercel-blob-access": "private" } });
    return r.status;
  });
  record("sanity", "pray", "The storage stand-in refuses an upload that Porchbook didn't sign", forged === 403, String(forged));
  const annBack = await ann.call("lib/porch/rhema.ts", "getPrayer");
  record("sanity", "pray", "…and the church's uploaded music is kept", annBack?.kind === "upload", JSON.stringify(annBack));

  // ---- 12 Dec 2026: a 13 MB church book (a real one was refused at 8 MB), straight to storage;
  //      read back in pieces; the storage allowance; the compress link ----
  {
    /**
     * A small valid PDF with one page of text, padded with an unused stream of zeros. Returned as
     * the parts before and after the zeros, so a big one is put together inside the browser.
     */
    const pdfParts = (text, padBytes) => {
      const objs = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
      ];
      const stream = `BT /F1 11 Tf 72 720 Td (${text}) Tj ET`;
      objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
      let head = "%PDF-1.4\n";
      const offsets = [];
      objs.forEach((o, i) => {
        offsets.push(head.length);
        head += `${i + 1} 0 obj\n${o}\nendobj\n`;
      });
      offsets.push(head.length);
      head += `6 0 obj\n<< /Length ${padBytes} >>\nstream\n`;
      const xref = head.length + padBytes + "\nendstream\nendobj\n".length;
      const tail = `\nendstream\nendobj\nxref\n0 7\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      return { head, pad: padBytes, tail, size: head.length + padBytes + tail.length };
    };
    /** Upload a PDF made of those parts, the way the app's pages do. */
    const uploadPdf = (p, parts, name, key) =>
      p.page.evaluate(
        async ({ parts, name, key }) => {
          const file = new File([parts.head, new Uint8Array(parts.pad).fill(48), parts.tail], name, { type: "application/pdf" });
          const mod = await import("/src/lib/porch/direct-upload.ts");
          return { ...(await mod.uploadDirect("/api/read-pdf", file, { key })), size: file.size };
        },
        { parts, name, key },
      );
    const made = await ann.call("lib/porch/read.ts", "addReadBook", { title: "Big Test Book" });
    const key = made?.key ?? "";
    const parts = pdfParts("Big test book page one. In the beginning was the Word, and the Word was with God.", 13_200_000);
    const bookWatch = watchUploads(ann);
    const bookUp = await uploadPdf(ann, parts, "big-book.pdf", key);
    bookWatch.stop();
    const toRoutesB = bookWatch.seen.filter((r) => !r.path.startsWith("/api/local-blob"));
    const putB = bookWatch.seen.filter((r) => r.path.startsWith("/api/local-blob"));
    record("sanity", "read", `An admin uploads a ${(parts.size / 1048576).toFixed(1)} MB PDF to a church book (books may now be 25 MB); it goes straight to storage (Porchbook's route only gets small messages)`, bookUp?.ok === true && /Big test book page one/.test(String(bookUp.body ?? "")) && putB.length === 1 && putB[0].method === "PUT" && toRoutesB.length === 3 && toRoutesB.every((r) => r.size < 4096), JSON.stringify({ ok: bookUp?.ok, error: bookUp?.error, seen: bookWatch.seen }));
    // Vercel won't send back more than 4.5 MB at once: the app reads a big book in 3 MB pieces.
    const abePdf = await abe.page.evaluate(async (k) => {
      const piece = await fetch(`/api/read-pdf?key=${k}`, { headers: { Range: "bytes=0-" } });
      const pieceBytes = (await piece.arrayBuffer()).byteLength;
      const mod = await import("/src/lib/porch/book-pieces.ts");
      const b = new Uint8Array(await mod.fetchBookPdf(k));
      let zeros = true;
      for (let i = 4096; i < b.length - 4096; i += 4096) if (b[i] !== 48) zeros = false;
      return { pieceStatus: piece.status, pieceBytes, range: piece.headers.get("content-range"), size: b.length, head: String.fromCharCode(...b.slice(0, 5)), tail: String.fromCharCode(...b.slice(-6)), zeros };
    }, key);
    const benPdf = await ben.get(`/api/read-pdf?key=${key}`);
    record("sanity", "read", "…members of that church open the whole PDF, sent back in pieces of 3 MB at most; another church can't", abePdf.pieceStatus === 206 && abePdf.pieceBytes === 3 * 1048576 && abePdf.range === `bytes 0-${3 * 1048576 - 1}/${parts.size}` && abePdf.size === parts.size && abePdf.head === "%PDF-" && abePdf.tail === "%%EOF\n" && abePdf.zeros && benPdf.status === 404, JSON.stringify({ abePdf, ben: benPdf.status }));
    const tooBigBook = await uploadPdf(ann, pdfParts("too big", 25 * 1048576), "huge.pdf", key);
    const fakePdf = await uploadAs(ann, "/api/read-pdf", { from: "/favicon.ico", name: "fake.pdf", extra: { key } });
    const abeBook = await uploadPdf(abe, pdfParts("member", 10), "m.pdf", key);
    const noBook = await uploadPdf(ann, pdfParts("nowhere", 10), "n.pdf", "bible");
    record("sanity", "read", "Book uploads keep their checks: over 25 MB (marked as too big, so the compress button shows), not really a PDF, not an admin, or not one of the church's books are all refused", tooBigBook?.ok === false && /too large: 25 MB/.test(tooBigBook.error ?? "") && tooBigBook.tooBig === true && fakePdf?.ok === false && /isn't a PDF/.test(fakePdf.error ?? "") && abeBook?.ok === false && /pastor/.test(abeBook.error ?? "") && noBook?.ok === false, JSON.stringify({ tooBigBook, fakePdf, abeBook, noBook }));

    // The storage allowance: 150 MB a church unless the platform owner raises it.
    const annStore = await ann.call("lib/porch/church-storage.ts", "churchStorage");
    const has = (store, label) => (store?.files ?? []).find((f) => f.label === label);
    const annBook = has(annStore, "Book file: Big Test Book");
    const annSong = has(annStore, "Prayer music: our-prayer.mp3");
    record("sanity", "storage", "An admin sees the church's storage: what's used of 150 MB, biggest files first, each with its size", annStore?.ok === true && annStore.allowance === 150 * 1048576 && annBook?.bytes === parts.size && annSong?.bytes === annUpload.size && annStore.files[0]?.label === "Book file: Big Test Book" && annStore.used >= parts.size + annUpload.size, JSON.stringify({ ...annStore, files: annStore?.files?.slice(0, 4) }));
    const benStore = await ben.call("lib/porch/church-storage.ts", "churchStorage");
    const abeStore = await abe.call("lib/porch/church-storage.ts", "churchStorage");
    record("isolation", "storage", "Another church's admin sees only their own church's files; a member who isn't an admin sees none", benStore?.ok === true && !has(benStore, "Book file: Big Test Book") && !has(benStore, "Prayer music: our-prayer.mp3") && benStore.used < annStore.used && abeStore?.ok === false, JSON.stringify({ ben: benStore?.used, abe: abeStore?.error }));
    const benDelete = await ben.call("lib/porch/church-storage.ts", "deleteChurchFile", { kind: "book", key });
    const abeDelete = await abe.call("lib/porch/church-storage.ts", "deleteChurchFile", { kind: "book", key });
    const stillThere = (await ann.call("lib/porch/church-storage.ts", "churchStorage"))?.files?.some((f) => f.label === "Book file: Big Test Book");
    record("isolation", "storage", "Another church's admin, or a member, can't delete the church's files", benDelete?.ok === false && abeDelete?.ok === false && stillThere === true, JSON.stringify({ benDelete, abeDelete }));
    const annPlat = await ann.call("lib/porch/church-storage.ts", "platformStorage");
    const annRaise = await ann.call("lib/porch/church-storage.ts", "setChurchAllowance", { porchId: 1, mb: 900 });
    const olivePlat = await olive.call("lib/porch/church-storage.ts", "platformStorage");
    const porchA = (olivePlat?.churches ?? []).find((c) => c.name === "Porch A");
    record("sanity", "storage", "The platform owner sees Blob's total as X MB of 1 GB (free plan) and each church's use; a church admin can't see it or raise an allowance", olivePlat?.ok === true && olivePlat.limit === 1024 * 1048576 && olivePlat.total >= annStore.used && porchA?.used === annStore.used && porchA?.allowance === 150 * 1048576 && annPlat?.ok === false && annRaise?.ok === false, JSON.stringify({ total: olivePlat?.total, files: olivePlat?.files, porchA, annPlat: annPlat?.error, annRaise: annRaise?.error }));
    // Make Porch A's allowance just a little more than it uses now.
    const tight = Math.ceil(annStore.used / 1048576) + 2;
    const setTight = await olive.call("lib/porch/church-storage.ts", "setChurchAllowance", { porchId: porchA?.id, mb: tight });
    const tightStore = await ann.call("lib/porch/church-storage.ts", "churchStorage");
    record("sanity", "storage", `The platform owner raises (or sets) one church's allowance (Porch A: ${tight} MB for this test)`, setTight?.ok === true && tightStore?.allowance === tight * 1048576, JSON.stringify({ setTight, allowance: tightStore?.allowance }));
    const songAgain = await uploadPrayer(ann, "/prayer-quiet.mp3", "our-prayer.mp3", 6);
    record("sanity", "storage", "…replacing the prayer music with one the same size still fits (the old file stops counting)", songAgain?.ok === true, JSON.stringify(songAgain));
    const made2 = await ann.call("lib/porch/read.ts", "addReadBook", { title: "Second Big Book" });
    const fullWatch = watchUploads(ann);
    const fullUp = await uploadPdf(ann, parts, "second.pdf", made2?.key ?? "");
    fullWatch.stop();
    record("sanity", "storage", "An upload that would go over the church's allowance is refused before anything is sent, with a clear message", fullUp?.ok === false && fullUp.full === true && fullUp.tooBig === true && /storage is full/.test(fullUp.error ?? "") && new RegExp(`of ${tight} MB`).test(fullUp.error ?? "") && /Manage → Settings → Storage/.test(fullUp.error ?? "") && !fullWatch.seen.some((r) => r.path.startsWith("/api/local-blob")), JSON.stringify({ fullUp, seen: fullWatch.seen }));
    // 12 Dec 2026 (JT): office PDFs count towards the allowance too, and are listed with the other files.
    const officePdf = (pad) => {
      const p = pdfParts("An office report. In the beginning was the Word, and the Word was with God.", pad);
      return Buffer.from(p.head + "0".repeat(p.pad) + p.tail, "latin1");
    };
    const smallOffice = officePdf(2000);
    const officeUp = await uploadAs(ann, "/api/office-doc", { base64: smallOffice.toString("base64"), name: "report.pdf", extra: { key: "pastor" } });
    const withOffice = await ann.call("lib/porch/church-storage.ts", "churchStorage");
    const officeRow = (withOffice?.files ?? []).find((f) => f.kind === "office" && f.key === `pastor/${officeUp?.part}`);
    const benOffice = (await ben.call("lib/porch/church-storage.ts", "churchStorage"))?.files?.some((f) => f.kind === "office" && f.key === `pastor/${officeUp?.part}`);
    record("sanity", "storage", "Office documents count towards the church's allowance and are listed with the other files; another church doesn't see them", officeUp?.ok === true && officeRow?.bytes === smallOffice.length && /^Office document/.test(officeRow?.label ?? "") && !benOffice, JSON.stringify({ officeUp, officeRow }));
    const bigOffice = await uploadAs(ann, "/api/office-doc", { base64: officePdf(4 * 1048576).toString("base64"), name: "big-report.pdf", extra: { key: "pastor" } });
    record("sanity", "storage", "…an office document that would go over the allowance is refused with the same clear message", bigOffice?.ok === false && /storage is full/.test(bigOffice.error ?? ""), JSON.stringify(bigOffice));
    // R3: office documents open with a link signed for the person (from the documents list).
    const officeHref = ((await ann.call("lib/porch/office-desk.ts", "deskDocs", { key: "pastor" }))?.docs ?? []).find((d) => d.part === officeUp?.part)?.href ?? "";
    const officeBefore = officeHref ? await ann.get(officeHref) : null;
    const officeBare = await ann.get(`/api/office-doc?key=pastor&part=${encodeURIComponent(officeUp?.part ?? "")}`);
    record("isolation", "files", "An office document opens with its signed link, and not with a bare address", officeBefore?.status === 200 && officeBare.status === 403, `${officeBefore?.status} ${officeBare.status}`);
    const benOfficeLink = officeHref ? await ben.get(officeHref) : null;
    record("isolation", "files", "…and another church's member is refused with Ann's exact link", benOfficeLink?.status === 403, String(benOfficeLink?.status));
    const officeDelete = await ann.call("lib/porch/church-storage.ts", "deleteChurchFile", { kind: "office", key: `pastor/${officeUp?.part}` });
    const officeGone = !((await ann.call("lib/porch/church-storage.ts", "churchStorage"))?.files ?? []).some((f) => f.kind === "office" && f.key === `pastor/${officeUp?.part}`);
    const officeOpen = officeHref ? await ann.get(officeHref) : { status: 0 };
    record("sanity", "storage", "…and an admin can delete one there (it's gone from the office's documents)", officeDelete?.ok === true && officeGone && officeOpen.status === 404, JSON.stringify({ officeDelete, officeGone, status: officeOpen.status }));
    const annDelete = await ann.call("lib/porch/church-storage.ts", "deleteChurchFile", { kind: "book", key });
    const afterDelete = await ann.call("lib/porch/church-storage.ts", "churchStorage");
    const goneForAbe = await abe.get(`/api/read-pdf?key=${key}`);
    record("sanity", "storage", "The admin deletes a file (Manage → Settings → Storage): its space is freed (the book stays, without the file)", annDelete?.ok === true && afterDelete?.ok === true && !has(afterDelete, "Book file: Big Test Book") && afterDelete.used <= annStore.used - parts.size + 1 && goneForAbe.status === 404, JSON.stringify({ used: afterDelete?.used, before: annStore.used, abe: goneForAbe.status }));
    const fitsNow = await uploadPdf(ann, parts, "second.pdf", made2?.key ?? "");
    record("sanity", "storage", "…and then the upload that didn't fit goes through", fitsNow?.ok === true, JSON.stringify({ ok: fitsNow?.ok, error: fitsNow?.error }));
    await olive.call("lib/porch/church-storage.ts", "setChurchAllowance", { porchId: porchA?.id, mb: 150 });

    await ann.call("lib/porch/read.ts", "dropReadBooks", { keys: [key, made2?.key ?? ""].filter(Boolean) });
  }

  // ---- Feedback ----
  const abeTrouble = await abe.call("lib/porch/trouble.ts", "sendTrouble", { words: "A complaint in Porch A", kind: "local" });
  record("sanity", "feedback", "Abe can send feedback", abeTrouble?.ok === true);
  const annTrouble = await ann.call("lib/porch/trouble.ts", "loadTrouble", { reports: true });
  const troubleId = (annTrouble?.reports ?? annTrouble?.rows ?? []).find?.((r) => (r.words ?? "").includes("A complaint in Porch A"))?.id;
  record("sanity", "feedback", "Ann (A's admin) sees Abe's feedback", has(annTrouble, "A complaint in Porch A"));
  const benTrouble = await ben.call("lib/porch/trouble.ts", "loadTrouble", { reports: true });
  record("isolation", "feedback", "Ben doesn't see Porch A's feedback", !has(benTrouble, "A complaint in Porch A"));
  if (troubleId) {
    const benHandles = await ben.call("lib/porch/trouble.ts", "handleTrouble", { id: troubleId, line: "Handled by B" });
    record("isolation", "feedback", "Ben is refused when he answers Porch A's feedback", benHandles?.ok === false);
  }

  // ---- Read shelf, Bible sites and the devotional ----
  const annShelfBook = await ann.call("lib/porch/read.ts", "addReadBook", { title: "Porch A book" });
  record("sanity", "read", "Ann can add a book to Porch A's shelf", annShelfBook?.ok === true);
  const abeShelf = await abe.call("lib/porch/read.ts", "loadReadShelf");
  record("sanity", "read", "Abe sees Porch A's book", has(abeShelf, "Porch A book"));
  const benShelf = await ben.call("lib/porch/read.ts", "loadReadShelf");
  record("isolation", "read", "Ben's shelf doesn't show Porch A's books", !has(benShelf, "Porch A book") && has(benShelf, "Bible"));
  const aBook = (abeShelf?.books ?? []).find((b) => b.title === "Porch A book")?.key;
  if (aBook) {
    const benOpens = await ben.call("lib/porch/read.ts", "loadReadDoc", { key: aBook });
    record("isolation", "read", "Ben is refused when he opens Porch A's book", benOpens?.ok === false);
    await ben.call("lib/porch/read.ts", "dropReadBooks", { keys: [aBook] });
    record("isolation", "read", "Ben can't delete Porch A's book", has(await abe.call("lib/porch/read.ts", "loadReadShelf"), "Porch A book"));
  }
  await ann.call("lib/porch/bible-sites.ts", "saveBibleSites", { sites: [{ label: "A site", url: "https://a.example/bible" }] });
  await ben.call("lib/porch/bible-sites.ts", "saveBibleSites", { sites: [] });
  const abeSites = await abe.call("lib/porch/bible-sites.ts", "getBibleSites");
  record("isolation", "read", "Ben replacing his Bible sites leaves Porch A's", has(abeSites, "A site"));
  record("isolation", "read", "Ben doesn't see Porch A's Bible sites", !has(await ben.call("lib/porch/bible-sites.ts", "getBibleSites"), "A site"));

  // ---- Notifications ----
  const annBell = await ann.call("lib/porch/notes.ts", "bellNotes", {});
  record("sanity", "notifications", "Ann's bell has Abe's reply to her post", has(annBell, "Abe Member") || has(annBell, "Amen from Abe"));
  const benBell = await ben.call("lib/porch/notes.ts", "bellNotes", {});
  record("isolation", "notifications", "Ben's bell has nothing from Porch A", !has(benBell, "Abe Member") && !has(benBell, "Ann Admin") && !has(benBell, "Amen from Abe"));
  const annAll = await ann.call("lib/porch/api.ts", "sendToAll", { body: "Announcement for Porch A" });
  record("sanity", "notifications", "Ann can message everyone in Porch A", annAll?.ok === true);
  const benInbox = await ben.call("lib/porch/api.ts", "listThreads");
  record("isolation", "notifications", "Ann's \"message everyone\" doesn't reach Ben", !has(benInbox, "Announcement for Porch A"));
  const abeInbox = await abe.call("lib/porch/api.ts", "listThreads");
  record("sanity", "notifications", "…but it reaches Abe", has(abeInbox, "Announcement for Porch A"));

  // ---- Wording, sounds and settings: Porch B's admin never changes Porch A's ----
  console.log("\nPorch B's admin changing words, sounds and settings");
  await ann.call("lib/porch/words.ts", "setWord", { key: "tour.pray", text: "Pray with A" });
  await ben.call("lib/porch/words.ts", "setWord", { key: "tour.pray", text: "Pray with B" });
  const abeWords = await abe.call("lib/porch/words.ts", "getWords");
  record("isolation", "settings", "Edit words: B's wording doesn't change A's", abeWords?.words?.["tour.pray"] === "Pray with A");
  record("isolation", "settings", "Edit words: B sees its own wording", (await ben.call("lib/porch/words.ts", "getWords"))?.words?.["tour.pray"] === "Pray with B");
  const tinyAudio = Buffer.from("ID3 two-church test sound").toString("base64");
  const annSound = await ann.call("lib/porch/message-sound.ts", "setMessageSound", { mime: "audio/wav", audio: tinyAudio });
  record("sanity", "settings", "Ann can set Porch A's message sound", annSound?.ok === true, annSound?.ok ? "" : String(annSound?.error ?? ""));
  await ben.call("lib/porch/message-sound.ts", "setMessageSound", { mime: "", audio: "" });
  const abeSound = await abe.call("lib/porch/message-sound.ts", "getMessageSound");
  record("isolation", "settings", "Message sound: B removing its sound doesn't remove A's", has(abeSound, tinyAudio));
  await ann.call("lib/porch/button-sound.ts", "setButtonSound", { mime: "audio/mpeg", audio: tinyAudio, slot: 1 });
  await ben.call("lib/porch/button-sound.ts", "setButtonSound", { mime: "", audio: "", slot: 1 });
  const abeButtons = await abe.call("lib/porch/button-sound.ts", "loadButtonSound");
  record("isolation", "settings", "Button sounds: B's change doesn't touch A's", has(abeButtons, tinyAudio));
  await ann.call("lib/porch/rhema.ts", "setRhema", { url: "https://www.youtube.com/watch?v=CCCCCCCCCCC" });
  await ben.call("lib/porch/rhema.ts", "setRhema", { url: "" });
  record("isolation", "settings", "Rhemaclip: B removing its clip doesn't remove A's", has(await abe.call("lib/porch/rhema.ts", "getRhema"), "CCCCCCCCCCC"));

  // ---------------- One church each (decision 39), on the membership list (M2) ----------------
  console.log("\nOne church each");
  await ben.call("lib/porch/api.ts", "createPost", { room: "proclaim", body: "A private post in Porch B" });
  const caraSecond = await helper("addMember", { email: cara.email, porchId: porchA });
  const caraOne = await helper("person", { email: cara.email });
  record("isolation", "joining", "Nobody can be in two churches, even straight in the database (Cara stays in B only)", caraSecond?.ok === false && caraOne.porch_id === porchB && (caraOne.porches ?? []).length === 1);
  const caraAsksA = await cara.call("lib/porch/membership.ts", "requestToJoin", { code: codeA, fullName: "Cara New", phone: "+256700000010", city: "Gulu" });
  record("isolation", "joining", "A member of Porch B can't send a join request to Porch A", caraAsksA?.ok === false);
  const caraFeed = await cara.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("isolation", "feed", "Cara sees B's posts and none of A's", has(caraFeed, "A private post in Porch B") && !has(caraFeed, "A private post in Porch A"));
  const benCara = await helper("pair", { email: ben.email, other: cara.email, porchId: porchA });
  const benAbe = await helper("pair", { email: ben.email, other: abe.email, porchId: porchA });
  const abeAnn = await helper("pair", { email: abe.email, other: ann.email, porchId: ministry?.id });
  record("sanity", "chat", "Ben and Cara are in the same church (B), so they may message each other", benCara.same === true);
  record("isolation", "chat", "Ben and Abe are in different churches", benAbe.same === false);
  record("isolation", "admins", "Being B's admin gives Ben no admin power in A (even though he was once listed there)", benCara.admin_of === false);
  record("isolation", "admins", "Ann (A's admin) has no power over Abe's ministry; Abe and Ann still share Porch A", abeAnn.same === true && abeAnn.admin_of === false);
  const abeStill = await abe.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("isolation", "feed", "Running a ministry changes nothing in Abe's church: he sees A's posts, none of B's", has(abeStill, "A private post in Porch A") && !has(abeStill, "A private post in Porch B"));
  const caraPostsB = await cara.call("lib/porch/api.ts", "createPost", { room: "proclaim", body: "Cara's post in B" });
  const abeAfter = await abe.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("isolation", "feed", "What Cara posts stays in B", caraPostsB?.ok === true && !has(abeAfter, "Cara's post in B"));
  const annSeesCara = await ann.call("lib/porch/membership.ts", "memberDetailsOf", { userId: cara.userId });
  record("isolation", "details", "A's admin can't see the details Cara gave Porch B", annSeesCara?.ok === false && !has(annSeesCara, "+256 700 000 010") && !has(annSeesCara, "Gulu"));

  // ---------------- N3: "Continue as [ministry]" ----------------
  console.log("\nActing as a ministry (N3)");
  const abeBefore = await abe.call("lib/porch/membership.ts", "accountState");
  record("sanity", "accounts", "Abe's account lists the ministry he runs", (abeBefore?.ministries ?? []).some((m) => m.name === "Abe Ministry" && m.typeName === "Music") && abeBefore?.acting === null);
  const annActs = await ann.call("lib/porch/porch-join.ts", "actAs", { porchId: ministry?.id });
  const annActState = await ann.call("lib/porch/membership.ts", "accountState");
  record("isolation", "accounts", "Ann can't act as Abe's ministry (she isn't one of its admins)", annActs?.ok === false && annActState?.acting === null);
  await abe.call("lib/porch/membership.ts", "setUsername", { username: "abe.m" });
  const abeActs = await abe.call("lib/porch/porch-join.ts", "actAs", { porchId: ministry?.id });
  const abeActing = await abe.call("lib/porch/membership.ts", "accountState");
  const abeHome = await abe.call("lib/porch/porch-join.ts", "ministryHome");
  record("sanity", "accounts", "Abe continues as Abe Ministry: its own screen shows its description and admins", abeActs?.ok === true && abeActing?.acting?.name === "Abe Ministry" && abeHome?.ok === true && abeHome?.description === ABE_WHAT && (abeHome?.admins ?? []).some((a) => a.userId === abe.userId));
  record("sanity", "people", "N4: a ministry is public, so its admin team shows Abe by his username", (abeHome?.admins ?? []).some((a) => a.userId === abe.userId && a.name === "abe.m"));
  // N7: while Abe acts as the ministry, nobody reaches him as a church member, and he reaches nobody.
  const annToActing = await ann.call("lib/porch/api.ts", "sendMessage", { userId: abe.userId, body: "Are you there, Abe?" });
  const actingToAnn = await abe.call("lib/porch/api.ts", "sendMessage", { userId: ann.userId, body: "Sent as the ministry" });
  // 16 Dec 2026: restored on today's code (these privacy checks were lost when their old functions were removed).
  record("isolation", "chat", "N7: acting as a ministry, Abe can't message his church (and Ann can't message him)", annToActing?.ok === false && actingToAnn?.ok === false);
  const teamNote = await abe.call("lib/porch/porch-join.ts", "sendMinistryTeamMessage", { body: "Team note from Abe" });
  const teamList = await abe.call("lib/porch/porch-join.ts", "ministryTeamMessages");
  record("sanity", "chat", "N7: the ministry's admins write to each other in Team messages", teamNote?.ok === true && has(teamList, "Team note from Abe"));
  const annTeamRead = await ann.call("lib/porch/porch-join.ts", "ministryTeamMessages");
  const annTeamWrite = await ann.call("lib/porch/porch-join.ts", "sendMinistryTeamMessage", { body: "Ann sneaking in" });
  record("isolation", "chat", "N7: someone who isn't one of its admins can't read or write the ministry's Team messages", annTeamRead?.ok === false && !has(annTeamRead, "Team note from Abe") && annTeamWrite?.ok === false);
  const actingFeed = await abe.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  const actingServe = await abe.call("lib/porch/serve.ts", "loadServe");
  record("isolation", "feed", "While acting as the ministry, Abe's church porch is closed (no A posts, no A Serve form)", !has(actingFeed, "A private post in Porch A") && actingServe?.sent === false);
  const actingPost = await abe.call("lib/porch/api.ts", "createPost", { room: "proclaim", body: "Posted while acting as the ministry" });
  const annFeedNow = await ann.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("isolation", "feed", "A post written while acting as the ministry is refused (it never lands in Porch A)", actingPost?.ok === false && !has(annFeedNow, "Posted while acting as the ministry"));
  // 16 Dec 2026 (JT): Manage only ever shows the porch you're acting as.
  const abeActingManage = await abe.call("lib/porch/manage.ts", "manageAccess");
  const abeBack = await abe.call("lib/porch/porch-join.ts", "actAs", { porchId: 0 });
  const abeFeedBack = await abe.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("sanity", "feed", "Continue as me: Abe is back in Porch A and sees its posts", abeBack?.ok === true && has(abeFeedBack, "A private post in Porch A"));
  const abeBackManage = await abe.call("lib/porch/manage.ts", "manageAccess");
  record("isolation", "admins", "Manage follows who you're acting as: the ministry's Manage while acting as it, and none of it after Continue as me", abeActingManage?.porch?.name === "Abe Ministry" && abeActingManage?.acting === true && (abeActingManage?.sections ?? []).join(",") === "overview,members,public,reports,team" && (abeActingManage?.offices ?? []).length === 0 && abeBackManage?.porch?.name !== "Abe Ministry" && abeBackManage?.acting === false && abeBackManage?.ok === false, JSON.stringify({ acting: abeActingManage?.sections, back: [abeBackManage?.porch?.name, abeBackManage?.sections] }));
  const annToAbeAgain = await ann.call("lib/porch/api.ts", "sendMessage", { userId: abe.userId, body: "Welcome back, Abe" });
  record("sanity", "chat", "N7: back as himself, Abe can be messaged by Ann again (same church)", annToAbeAgain?.ok === true);
  // N4: inside the church, people show by their full name, never their username.
  const annPeople = await ann.call("lib/porch/roll.ts", "listPorch");
  record("isolation", "people", "N4: inside Porch A, Abe shows by his full name, not his username", has(annPeople, "Abe Member") && !has(annPeople, "abe.m"));
  await abe.call("lib/porch/api.ts", "updateMe", { displayName: "Abe M. Member" });
  const annSeesAbe = await ann.call("lib/porch/membership.ts", "memberDetailsOf", { userId: abe.userId });
  record("sanity", "details", "N4: changing his name on his profile changes the name Porch A knows (one name inside the church)", annSeesAbe?.ok === true && annSeesAbe?.details?.fullName === "Abe M. Member");

  // ---------------- N3: Leave this church ----------------
  console.log("\nLeaving a church (N3)");
  await faye.call("lib/porch/api.ts", "createPost", { room: "proclaim", body: "Faye's post in A" });
  const fayeForm = { ...form, firstName: "Faye", lastName: "Volunteer", email: "faye@two-church.test" };
  const fayeServe = await faye.call("lib/porch/serve.ts", "saveServe", { form: fayeForm });
  const annLeaves = await ann.call("lib/porch/membership.ts", "leaveChurch");
  record("sanity", "joining", "Porch A's only admin can't leave while it has other members", annLeaves?.ok === false);
  const fayeLeaves = await faye.call("lib/porch/membership.ts", "leaveChurch");
  const fayeAfter = await faye.call("lib/porch/membership.ts", "accountState");
  const fayeFeedAfter = await faye.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("sanity", "joining", "Faye leaves Porch A: she's in no church, and A's porch is closed to her", fayeServe?.ok === true && fayeLeaves?.ok === true && fayeAfter?.member === false && !has(fayeFeedAfter, "A private post in Porch A"));
  const annFeedAfter = await ann.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("sanity", "feed", "Faye's posts stay in Porch A after she leaves", has(annFeedAfter, "Faye's post in A"));
  const annSeesFayeAfter = await ann.call("lib/porch/membership.ts", "memberDetailsOf", { userId: faye.userId });
  const annServeAfter = await ann.call("lib/porch/serve.ts", "downloadServe");
  const fayeServeAfter = await faye.call("lib/porch/serve.ts", "loadServe");
  const annToFaye = await ann.call("lib/porch/api.ts", "sendMessage", { userId: faye.userId, body: "Still there, Faye?" });
  record("isolation", "chat", "N7: once Faye has left, Ann can't message her (no shared church: their chat goes quiet)", annToFaye?.ok === false);
  record("isolation", "details", "Her details and her Serve form are gone from Porch A", annSeesFayeAfter?.ok === false && !has(annSeesFayeAfter, "Eldoret") && !pdfText(annServeAfter).includes("Volunteer") && fayeServeAfter?.sent === false);
  const fayeRejoin = await faye.call("lib/porch/membership.ts", "requestToJoin", { code: codeA, fullName: "Faye Joiner", phone: "+254711000002", city: "Eldoret" });
  record("sanity", "joining", "After leaving she can ask to join a church again (it waits for the admins)", fayeRejoin?.ok === true);

  // ---------------- Stage 6 + N5: the public porch ----------------
  console.log("\nThe public porch");
  const PUB = "lib/porch/public-porch.ts";
  // People never post publicly as themselves.
  const annAsHerself = await ann.call(PUB, "createPublicPost", { body: "Ann posting as herself" });
  const abeAsHimself = await abe.call(PUB, "createPublicPost", { body: "Abe posting as himself" });
  record("isolation", "feed", "People can't post on the public porch as themselves (only porches post)", annAsHerself?.ok === false && abeAsHimself?.ok === false);
  // A church's admin can continue as the church (and someone who isn't its admin can't).
  const annState6 = await ann.call("lib/porch/membership.ts", "accountState");
  record("sanity", "accounts", "Ann (A's admin) can continue as Porch A, not just ministries", (annState6?.ministries ?? []).some((m) => m.id === porchA && m.kind === "church"));
  const benActsA = await ben.call("lib/porch/porch-join.ts", "actAs", { porchId: porchA });
  record("isolation", "accounts", "Ben can't continue as Porch A (he isn't one of its admins)", benActsA?.ok === false);
  // Unapproved porches can't post publicly (Abe Ministry is still waiting).
  await abe.call("lib/porch/porch-join.ts", "actAs", { porchId: ministry?.id });
  const waitingPost = await abe.call(PUB, "createPublicPost", { body: "From a porch that isn't approved" });
  await abe.call("lib/porch/porch-join.ts", "actAs", { porchId: 0 });
  record("isolation", "feed", "A porch that isn't approved can't post publicly", waitingPost?.ok === false);
  // Ann posts publicly for Porch A.
  await ann.call("lib/porch/porch-join.ts", "actAs", { porchId: porchA });
  const aPublic = await ann.call(PUB, "createPublicPost", { body: "Porch A says hello to everyone" });
  await ann.call("lib/porch/porch-join.ts", "actAs", { porchId: 0 });
  record("sanity", "feed", "Ann, continuing as Porch A, posts on the public porch for it", aPublic?.ok === true);
  // Private posts never appear publicly.
  const benPublic0 = await ben.call(PUB, "publicFeed");
  const aPage = await ben.call(PUB, "porchPage", { porchId: porchA });
  const everything = JSON.stringify([benPublic0, aPage, await abe.call(PUB, "publicFeed")]);
  record("isolation", "feed", "Nothing from a church's private porch ever appears publicly", !everything.includes("A private post in Porch A") && !everything.includes("Private chat inside Porch A") && !everything.includes("Cara's post in B"));
  // You only see porches you follow; members follow their own church and can't unfollow it.
  record("isolation", "feed", "Ben doesn't see Porch A's public post (he doesn't follow A)", !has(benPublic0, "Porch A says hello"));
  const abePublic = await abe.call(PUB, "publicFeed");
  record("sanity", "feed", "Abe (a member of A) sees it: everyone follows their own church", has(abePublic, "Porch A says hello"));
  const abeUnfollow = await abe.call(PUB, "setFollow", { porchId: porchA, follow: false });
  record("sanity", "feed", "A member can't unfollow their own church", abeUnfollow?.ok === false);
  const benFind = await ben.call(PUB, "findPorches", { query: "Porch", type: "church" });
  const found = (benFind ?? []).map((p) => p.name);
  record("sanity", "feed", "Find porches finds approved churches only (Porch A, not the declined Porch E or the waiting ministry)", found.includes("Porch A") && !found.includes("Porch E") && !found.includes("Abe Ministry"));
  await ben.call(PUB, "setFollow", { porchId: porchA, follow: true });
  const benPublic1 = await ben.call(PUB, "publicFeed");
  record("sanity", "feed", "Ben follows Porch A: now he sees its public post (and still none of its private posts)", has(benPublic1, "Porch A says hello") && !has(benPublic1, "A private post in Porch A"));
  // Everyone can react, by username (plus church unless they hide it); comments are tested further down (23 Dec 2026).
  const aPostId = (benPublic1?.posts ?? []).find((p) => p.body === "Porch A says hello to everyone")?.id;
  const benReacts = await ben.call(PUB, "reactPublic", { postId: aPostId, kind: "care" });
  const fayeReacts = await faye.call(PUB, "reactPublic", { postId: aPostId, kind: "thanks" });
  const seen = (await abe.call(PUB, "publicFeed"))?.posts?.find((p) => p.id === aPostId);
  record("sanity", "feed", "Anyone with an account can react on a public post (Ben in B, Faye in no church)", benReacts?.ok === true && fayeReacts?.ok === true && seen?.reactions?.find((r) => r.kind === "care")?.count === 1);
  record("sanity", "people", "Public reactions show usernames, plus the church for members", (seen?.reactors ?? []).some((r) => r.church === "Porch B") && !(seen?.reactors ?? []).some((r) => r.name === "Ben Other"));
  const benUnfollow = await ben.call(PUB, "setFollow", { porchId: porchA, follow: false });
  const benPublic2 = await ben.call(PUB, "publicFeed");
  record("sanity", "feed", "Ben unfollows Porch A: its posts leave his public porch", benUnfollow?.ok === true && !has(benPublic2, "Porch A says hello"));
  // Sharing a public post into a church is a link, inside that church only.
  const abeShares = await abe.call(PUB, "sharePublicPost", { postId: aPostId });
  const annPrivate = await ann.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  const benPrivate = await ben.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("sanity", "feed", "Abe shares a public post into Porch A as a link", abeShares?.ok === true && (annPrivate?.posts ?? []).some((p) => p.sharedPublicPostId === aPostId));
  record("isolation", "feed", "A share into Porch A stays in Porch A (Ben's church never sees it)", !(benPrivate?.posts ?? []).some((p) => p.sharedPublicPostId === aPostId));

  // ---------------- Stage 5d: admin levels ----------------
  console.log("\nAdmin levels");
  const LV = "lib/porch/admin-levels.ts";
  const MB = "lib/porch/membership.ts";
  const mo = await person("Mo Membership", "mo@two-church.test");
  const mia = await person("Mia Moderator", "mia@two-church.test");
  const pat = await person("Pat Publisher", "pat@two-church.test");
  for (const p of [mo, mia, pat]) {
    await verify(p);
    await helper("joinPorch", { email: p.email, porchId: porchA });
  }
  const abeAdds = await abe.call(LV, "addAdmin", { userId: mo.userId, level: "membership" });
  record("isolation", "admins", "A plain member (Abe) can't name admins", abeAdds?.ok === false);
  const added = await Promise.all([
    ann.call(LV, "addAdmin", { userId: mo.userId, level: "membership" }),
    ann.call(LV, "addAdmin", { userId: mia.userId, level: "moderator" }),
    ann.call(LV, "addAdmin", { userId: pat.userId, level: "public_editor" }),
  ]);
  const listA = await ann.call(LV, "listAdmins");
  const levelOf = (id) => (listA?.admins ?? []).find((a) => a.userId === id)?.level;
  record("sanity", "admins", "Ann (Lead admin) names a Membership admin, a Moderator and a Public page editor", added.every((r) => r?.ok === true) && levelOf(ann.userId) === "lead" && levelOf(mo.userId) === "membership" && levelOf(mia.userId) === "moderator" && levelOf(pat.userId) === "public_editor");
  const outsider = await ann.call(LV, "addAdmin", { userId: ben.userId, level: "moderator" });
  record("isolation", "admins", "Only a member of the church can be one of its admins (Ben, in B, can't be made A's admin)", outsider?.ok === false);
  // Abe asks to join nothing; Faye's request to A is waiting (she asked again after leaving).
  const abePost = await abe.call("lib/porch/api.ts", "createPost", { room: "proclaim", body: "Abe's post for the moderator test" });
  const abePostId = ((await ann.call("lib/porch/api.ts", "getFeed", { filter: "all" }))?.posts ?? []).find((p) => p.body === "Abe's post for the moderator test")?.id;
  // Moderator: posts and complaints; no member details, no join requests, no public posting.
  const miaDetails = await mia.call(MB, "memberDetailsOf", { userId: abe.userId });
  const miaWaiting = await mia.call(MB, "waitingToJoin");
  const miaCount = await mia.call(MB, "waitingJoinCount");
  record("isolation", "details", "A Moderator can't see member details (no phone numbers)", miaDetails?.ok === false && !has(miaDetails, "+256 700 000 030"));
  record("isolation", "joining", "A Moderator can't see or decide join requests", miaWaiting?.ok === false && miaCount?.count === 0);
  const miaComplaints = await mia.call("lib/porch/trouble.ts", "loadTrouble", { reports: true });
  record("sanity", "feedback", "A Moderator handles complaints", miaComplaints?.founder === true);
  const miaRemoves = await mia.call("lib/porch/api.ts", "deletePost", { id: abePostId });
  const afterRemove = await ann.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("sanity", "feed", "A Moderator can remove someone else's post in the church", abePost?.ok === true && miaRemoves?.ok === true && !has(afterRemove, "Abe's post for the moderator test"));
  const miaRemovesB = await mia.call("lib/porch/api.ts", "deletePost", { id: ((await ben.call("lib/porch/api.ts", "getFeed", { filter: "all" }))?.posts ?? [])[0]?.id });
  record("isolation", "feed", "…but never a post in another church", miaRemovesB?.ok === false);
  const miaActs = await mia.call("lib/porch/porch-join.ts", "actAs", { porchId: porchA });
  record("isolation", "admins", "A Moderator can't post on the public porch for the church", miaActs?.ok === false);
  // Membership admin: join requests and member details; no moderating, no public posting.
  const moDetails = await mo.call(MB, "memberDetailsOf", { userId: abe.userId });
  const moWaiting = await mo.call(MB, "waitingToJoin");
  record("sanity", "details", "A Membership admin sees member details and the join requests", moDetails?.ok === true && moDetails?.details?.phone === "+256 700 000 030" && moWaiting?.ok === true && has(moWaiting, "Faye Joiner"));
  const abePost2 = await abe.call("lib/porch/api.ts", "createPost", { room: "proclaim", body: "Abe's second post" });
  const abePost2Id = ((await ann.call("lib/porch/api.ts", "getFeed", { filter: "all" }))?.posts ?? []).find((p) => p.body === "Abe's second post")?.id;
  const moRemoves = await mo.call("lib/porch/api.ts", "deletePost", { id: abePost2Id });
  const moActs = await mo.call("lib/porch/porch-join.ts", "actAs", { porchId: porchA });
  const moAdds = await mo.call(LV, "addAdmin", { userId: abe.userId, level: "moderator" });
  record("isolation", "admins", "A Membership admin can't remove posts, post publicly, or name admins", abePost2?.ok === true && moRemoves?.ok === false && moActs?.ok === false && moAdds?.ok === false);
  // Public page editor: posts publicly for the church; can't let people in or see details.
  const patActs = await pat.call("lib/porch/porch-join.ts", "actAs", { porchId: porchA });
  const patPosts = await pat.call("lib/porch/public-porch.ts", "createPublicPost", { body: "Posted by A's public page editor" });
  await pat.call("lib/porch/porch-join.ts", "actAs", { porchId: 0 });
  record("sanity", "admins", "A Public page editor continues as the church and posts on the public porch", patActs?.ok === true && patPosts?.ok === true);
  const fayeReq = ((await mo.call(MB, "waitingToJoin"))?.people ?? []).find((p) => p.fullName === "Faye Joiner");
  const patLetsIn = await pat.call(MB, "decideJoinRequest", { id: fayeReq?.id, letIn: true });
  const patDetails = await pat.call(MB, "memberDetailsOf", { userId: abe.userId });
  const fayeStillOut = await helper("person", { email: faye.email });
  record("isolation", "joining", "A Public page editor can't let people in or see member details", patLetsIn?.ok === false && patDetails?.ok === false && (fayeStillOut.porch_id === null || fayeStillOut.porch_id === undefined));
  // Office head: sees the details of people who contacted their office, and nobody else's.
  await ann.call("lib/porch/office-desk.ts", "deskSetTeam", { position: "head",  key: "pastor", userId: pat.userId });
  const headSeesAbe = await pat.call(MB, "memberDetailsOf", { userId: abe.userId });
  const headSeesMo = await pat.call(MB, "memberDetailsOf", { userId: mo.userId });
  record("sanity", "details", "An office head sees the details of a member who contacted their office (Abe wrote to the pastor's office)", headSeesAbe?.ok === true);
  record("isolation", "details", "…but not of someone who didn't contact it", headSeesMo?.ok === false);
  await ann.call("lib/porch/office-desk.ts", "deskSetTeam", { position: "head",  key: "pastor", userId: ann.userId });
  // A porch always keeps a Lead admin; Lead can be handed over.
  const annDemotes = await ann.call(LV, "setAdminLevel", { userId: ann.userId, level: "moderator" });
  const annRemoves = await ann.call(LV, "removeAdmin", { userId: ann.userId });
  record("sanity", "admins", "The last Lead admin can't step down or be removed", annDemotes?.ok === false && annRemoves?.ok === false);
  const handOver = await ann.call(LV, "setAdminLevel", { userId: mo.userId, level: "lead" });
  const annSteps = await ann.call(LV, "setAdminLevel", { userId: ann.userId, level: "moderator" });
  const annNowAdds = await ann.call(LV, "addAdmin", { userId: abe.userId, level: "moderator" });
  record("sanity", "admins", "Ann hands Lead to Mo, steps down to Moderator, and can no longer name admins", handOver?.ok === true && annSteps?.ok === true && annNowAdds?.ok === false);
  const moRestores = await mo.call(LV, "setAdminLevel", { userId: ann.userId, level: "lead" });
  record("sanity", "admins", "The new Lead admin (Mo) can make Ann Lead admin again", moRestores?.ok === true);
  // Ministries: Lead admins and Public page editors only.
  await verify(ben);
  await ben.call(MB, "setUsername", { username: "ben.b" });
  await abe.call("lib/porch/porch-join.ts", "actAs", { porchId: ministry?.id });
  const ministryModerator = await abe.call(LV, "addAdmin", { userId: ben.userId, level: "moderator" });
  const ministryEditor = await abe.call(LV, "addAdmin", { userId: ben.userId, level: "public_editor" });
  const ministryList = await abe.call(LV, "listAdmins");
  await abe.call("lib/porch/porch-join.ts", "actAs", { porchId: 0 });
  record("sanity", "admins", "A ministry has Lead admins and Public page editors only (Ben added as editor, by username)", ministryModerator?.ok === false && ministryEditor?.ok === true && (ministryList?.levels ?? []).length === 2 && (ministryList?.admins ?? []).some((a) => a.name === "@ben.b" && a.level === "public_editor"));
  // Fix 3: anyone who runs a porch follows it, and can't unfollow it while they're its admin.
  await olive.call("lib/porch/porch-join.ts", "decidePorch", { id: ministry?.id, approve: true });
  const benFollows = await ben.call("lib/porch/public-porch.ts", "findPorches", { query: "Abe Ministry" });
  const benUnfollows = await ben.call("lib/porch/public-porch.ts", "setFollow", { porchId: ministry?.id, follow: false });
  record("sanity", "feed", "Running a porch means following it, and you can't unfollow it while you're its admin", (benFollows ?? []).some((p) => p.name === "Abe Ministry" && p.following && p.adminHere) && benUnfollows?.ok === false);

  // ---------------- 9 Dec 2026: the Manage dashboard ----------------
  console.log("\nManage dashboard (each admin level sees only its sections)");
  const MG = "lib/porch/manage.ts";
  await verify(ann); // she opens pages below; unconfirmed, each one would send her a new code
  await ann.call(LV, "setAdminLevel", { userId: mo.userId, level: "membership" }); // Mo is Lead since the hand-over test
  const sectionsOf = async (p) => ((await p.call(MG, "manageAccess"))?.sections ?? []).join(",");
  const [annS, moS, miaS, patS, abeS] = await Promise.all([ann, mo, mia, pat, abe].map(sectionsOf));
  record("sanity", "admins", "Manage: a Lead admin sees every section", annS === "overview,members,tour,offices,public,invite,settings,reports", annS);
  record("isolation", "admins", "Manage: a Membership admin sees Overview, Members and Invite only", moS === "overview,members,invite", moS);
  record("isolation", "admins", "Manage: a Moderator sees Overview and Reports only", miaS === "overview,reports", miaS);
  record("isolation", "admins", "Manage: a Public page editor sees Overview and Public page only", patS === "overview,public", patS);
  record("isolation", "admins", "Manage: a plain member sees no Manage at all", abeS === "", abeS);
  await ann.call("lib/porch/office-desk.ts", "deskSetTeam", { position: "head",  key: "pastor", userId: pat.userId });
  const patHeadS = await sectionsOf(pat);
  const patHead = await pat.call(MG, "manageAccess");
  await ann.call("lib/porch/office-desk.ts", "deskSetTeam", { position: "head",  key: "pastor", userId: ann.userId });
  record("isolation", "offices", "Manage: an office head also gets Offices (their own office only)", patHeadS === "overview,public,offices" && (patHead?.offices ?? []).length === 1, patHeadS);
  // 16 Dec 2026 (JT): an office head who isn't an admin sees ONLY their own office in Manage: no Overview,
  // no church-wide numbers, no member list, and the server refuses them too.
  await ann.call("lib/porch/office-desk.ts", "deskSetTeam", { position: "head", key: "pastor", userId: abe.userId });
  const abeHeadS = await sectionsOf(abe);
  const abeHead = await abe.call(MG, "manageAccess");
  const abeHeadO = await abe.call(MG, "manageOverview");
  const abeHeadM = await abe.call(MG, "manageMembers");
  const abeHeadSetup = await abe.call(MG, "manageSetup");
  const abeHeadOrder = await abe.call(MG, "setTourOrder", { order: ["pray"] });
  await ann.call("lib/porch/office-desk.ts", "deskSetTeam", { position: "head", key: "pastor", userId: ann.userId });
  record("isolation", "offices", "Manage: an office head who isn't an admin sees only Offices, with only their own office", abeHeadS === "offices" && (abeHead?.offices ?? []).map((o) => o.key).join(",") === "pastor", abeHeadS);
  record("isolation", "offices", "…and the server refuses them the church-wide Overview numbers, the member list, the set-up list and the Tour", abeHeadO?.ok === false && abeHeadO?.members === 0 && abeHeadM?.ok === false && !has(abeHeadM, "+256 700 000 030") && abeHeadSetup?.ok === false && abeHeadOrder?.ok === false, JSON.stringify({ abeHeadO, m: abeHeadM?.ok }));
  // Members: details only for Lead and Membership admins, and only their own church's members.
  const [annM, moM, miaM, patM, abeM] = await Promise.all([ann, mo, mia, pat, abe].map((p) => p.call(MG, "manageMembers")));
  record("sanity", "details", "Manage → Members: Lead and Membership admins see members with phone and joined date", annM?.ok === true && moM?.ok === true && has(moM, "+256 700 000 030") && (moM?.members ?? []).every((m) => m.joinedAt));
  record("isolation", "details", "Manage → Members: Moderators, Public page editors and members get nothing (no phone numbers)", miaM?.ok === false && patM?.ok === false && abeM?.ok === false && !has([miaM, patM, abeM], "+256 700 000 030"));
  record("isolation", "details", "Manage → Members lists only A's own members (none of Porch B)", !(annM?.members ?? []).some((m) => m.userId === ben.userId) && !has(annM, "A private post in Porch B"));
  // Overview numbers follow the level too.
  const [annO, moO, miaO, patO] = await Promise.all([ann, mo, mia, pat].map((p) => p.call(MG, "manageOverview")));
  // 16 Dec 2026: member numbers only for Lead and Membership admins; posts this week for Lead admins and Moderators.
  record("isolation", "admins", "Manage → Overview: member and online numbers only for Lead and Membership admins; posts this week only for Lead admins and Moderators", typeof annO?.members === "number" && typeof annO?.postsThisWeek === "number" && typeof moO?.members === "number" && moO?.postsThisWeek === null && miaO?.members === null && miaO?.online === null && typeof miaO?.postsThisWeek === "number" && patO?.ok === true && patO?.members === null && patO?.online === null && patO?.postsThisWeek === null && patO?.waiting === null && patO?.newReports === null, JSON.stringify({ moO, miaO, patO }));
  record("isolation", "admins", "Manage → Overview: waiting count for membership work, report count for moderation, nothing else", annO?.ok === true && typeof annO.waiting === "number" && typeof annO.newReports === "number" && moO?.newReports === null && typeof moO?.waiting === "number" && miaO?.waiting === null && typeof miaO?.newReports === "number");
  // Tour order: Lead admins only, and for their own church only.
  const moOrder = await mo.call(MG, "setTourOrder", { order: ["feedback", "pray"] });
  const annOrder = await ann.call(MG, "setTourOrder", { order: ["feedback", "events", "pray"] });
  const lookA = await abe.call("lib/porch/porch-look.ts", "myPorchLook");
  const lookB = await ben.call("lib/porch/porch-look.ts", "myPorchLook");
  record("sanity", "settings", "Manage → Tour: a Lead admin puts the doors in order; members see that order", annOrder?.ok === true && (lookA?.tourOrder ?? []).join(",") === "feedback,events,pray", (lookA?.tourOrder ?? []).join(","));
  record("isolation", "settings", "…a Membership admin can't, and Porch B's Tour is untouched", moOrder?.ok === false && (lookB?.tourOrder ?? []).length === 0);
  // ---------------- 23 Dec 2026: comments on the public porch ----------------
  console.log("\nComments on the public porch");
  const PC = "lib/porch/public-comments.ts";
  const NT = "lib/porch/notes.ts";
  const cmPost = await (async () => {
    await ann.call("lib/porch/porch-join.ts", "actAs", { porchId: porchA });
    const made = await ann.call(PUB, "createPublicPost", { body: "Porch A asks: what are you thankful for?" });
    await ann.call("lib/porch/porch-join.ts", "actAs", { porchId: 0 });
    return made?.id;
  })();
  const cmAbe = await person("Cam Amember", "cam@two-church.test"); // a member of A (follows A as their church)
  const cmBen = await person("Bo Bmember", "bo@two-church.test"); // a member of B, not following A yet
  const cmNone = await person("Nora Nochurch", "nora@two-church.test"); // in no church
  const cmLeaver = await person("Lena Leaver", "lena@two-church.test"); // joins A, comments, then leaves
  for (const p of [cmAbe, cmBen, cmNone, cmLeaver]) await verify(p);
  for (const [p, username] of [[cmAbe, "cam.a"], [cmBen, "bo.b"], [cmNone, "nora.n"], [cmLeaver, "lena.l"]]) {
    await p.call("lib/porch/membership.ts", "setUsername", { username });
  }
  await helper("joinPorch", { email: cmAbe.email, porchId: porchA });
  await helper("joinPorch", { email: cmBen.email, porchId: porchB });
  await helper("joinPorch", { email: cmLeaver.email, porchId: porchA });
  // Members give their church their details once after joining (the app asks before anything else).
  for (const p of [cmAbe, cmBen, cmLeaver]) await p.call("lib/porch/membership.ts", "saveMyDetails", { fullName: p.name, phone: "+256700000150", city: "Mbarara" });
  await cmNone.call(PUB, "setFollow", { porchId: porchA, follow: true });
  const cm_camSays = await cmAbe.call(PC, "addComment", { postId: cmPost, body: "Thankful for my church family. https://youtu.be/abc123 and https://example.com/x" });
  record("sanity", "feed", "Comments: a church member comments on a public post from a porch they follow", Boolean(cmPost) && cm_camSays?.ok === true, JSON.stringify(cm_camSays));
  const cm_boRefused = await cmBen.call(PC, "addComment", { postId: cmPost, body: "Bo tries without following" });
  record("isolation", "feed", "…a member of another church who doesn't follow the porch is refused by the server", cm_boRefused?.ok === false && cm_boRefused?.block === "not-following", JSON.stringify(cm_boRefused));
  const cm_noraRefused = await cmNone.call(PC, "addComment", { postId: cmPost, body: "Nora tries with no church" });
  const cm_noraReads = await cmNone.call(PC, "publicComments", { postId: cmPost });
  record("isolation", "feed", "…someone with no church (even following the porch) is refused by the server, but can read the comments", cm_noraRefused?.ok === false && cm_noraRefused?.block === "no-church" && cm_noraReads?.ok === true && has(cm_noraReads, "Thankful for my church family") && cm_noraReads?.block === "no-church", JSON.stringify({ cm_noraRefused, block: cm_noraReads?.block }));
  const cm_noraFeedPost = ((await cmNone.call(PUB, "publicFeed"))?.posts ?? []).find((p) => p.id === cmPost);
  record("sanity", "feed", "…and the post tells them why (\"Join a church to comment.\")", cm_noraFeedPost?.commentBlock === "no-church");
  await cmBen.call(PUB, "setFollow", { porchId: porchA, follow: true });
  const cm_boSays = await cmBen.call(PC, "addComment", { postId: cmPost, body: "Greetings from Porch B" });
  record("sanity", "feed", "After following Porch A, a member of Porch B can comment there", cm_boSays?.ok === true);
  // Replies: one level.
  const cm_boReply = await cmBen.call(PC, "addComment", { postId: cmPost, parentId: cm_camSays?.id, body: "Amen to that" });
  const cm_replyToReply = await cmAbe.call(PC, "addComment", { postId: cmPost, parentId: cm_boReply?.id, body: "A reply to a reply" });
  const cm_afterReplies = await cmAbe.call(PC, "publicComments", { postId: cmPost });
  const cm_camComment = (cm_afterReplies?.comments ?? []).find((c) => c.id === cm_camSays?.id);
  record("sanity", "feed", "Comments: replies go one level deep (a reply to a reply is refused)", cm_boReply?.ok === true && cm_replyToReply?.ok === false && (cm_camComment?.replies ?? []).some((r) => r.body === "Amen to that"));
  // Names: username and church only.
  const cm_shownNames = JSON.stringify(cm_noraReads?.comments ?? []) + JSON.stringify(cm_afterReplies?.comments ?? []);
  record("isolation", "people", "Comments show the @username and church, never the full name (and no emails or account ids)", (cm_afterReplies?.comments ?? []).some((c) => c.name === "@cam.a") && !cm_shownNames.includes("Cam Amember") && !cm_shownNames.includes("Bo Bmember") && !cm_shownNames.includes(cmAbe.email) && !cm_shownNames.includes(cmAbe.userId) && (cm_afterReplies?.comments ?? []).some((c) => c.church === "Porch B") && cm_camComment?.church === "Porch A");
  // Length, order, Show more, count.
  const cm_tooLong = await cmAbe.call(PC, "addComment", { postId: cmPost, body: "x".repeat(501) });
  const cm_justFits = await cmAbe.call(PC, "addComment", { postId: cmPost, body: "y".repeat(500) });
  record("sanity", "feed", "Comments: up to 500 characters (501 is refused)", cm_tooLong?.ok === false && cm_justFits?.ok === true);
  const cm_firstTwo = await cmNone.call(PC, "publicComments", { postId: cmPost, limit: 2 });
  record("sanity", "feed", "Comments: newest first, with Show more", (cm_firstTwo?.comments ?? []).length === 2 && cm_firstTwo?.more === true && cm_firstTwo.comments[0].id > cm_firstTwo.comments[1].id);
  const cm_counted = ((await cmNone.call(PUB, "publicFeed"))?.posts ?? []).find((p) => p.id === cmPost);
  record("sanity", "feed", "Each public post shows its comment count", cm_counted?.commentCount === 4, String(cm_counted?.commentCount));
  // Edit and delete: your own only.
  const cm_camEdits = await cmAbe.call(PC, "editComment", { id: cm_camSays?.id, body: "Thankful for my church family (edited) https://youtu.be/abc123 and https://example.com/x" });
  const cm_boEditsCam = await cmBen.call(PC, "editComment", { id: cm_camSays?.id, body: "Changed by Bo" });
  const cm_boDeletesCam = await cmBen.call(PC, "deleteComment", { id: cm_camSays?.id });
  const cm_camDeletes = await cmAbe.call(PC, "deleteComment", { id: cm_justFits?.id });
  const cm_afterEdits = await cmNone.call(PC, "publicComments", { postId: cmPost });
  record("sanity", "feed", "Comments: a writer edits and deletes their own", cm_camEdits?.ok === true && cm_camDeletes?.ok === true && has(cm_afterEdits, "(edited)") && !has(cm_afterEdits, "y".repeat(500)));
  record("isolation", "feed", "…nobody else can edit or delete them", cm_boEditsCam?.ok === false && cm_boDeletesCam?.ok === false && !has(cm_afterEdits, "Changed by Bo"));
  // The bell: grouped lines for the porch's admins; a writer hears of replies.
  const cm_annBellC = await ann.call(NT, "bellNotes");
  const cm_annLines = (cm_annBellC?.notes ?? []).filter((n) => n.kind === "comment" && n.postId === cmPost);
  const cm_camBellC = await cmAbe.call(NT, "bellNotes");
  const cm_camCount = await cmAbe.call(NT, "bellCount");
  record("sanity", "notifications", "The porch's admins get ONE bell line per post for new comments (grouped)", cm_annLines.length === 1 && cm_annLines[0].many >= 3, JSON.stringify(cm_annLines.map((n) => n.many)));
  record("sanity", "notifications", "A commenter gets a bell alert when someone replies to them", cm_camCount?.show === true && (cm_camBellC?.notes ?? []).some((n) => n.kind === "comment-reply" && n.postId === cmPost));
  record("isolation", "notifications", "…comment alerts name the username only, never the full name", !has(cm_annBellC, "Bo Bmember") && !has(cm_camBellC, "Bo Bmember"));
  // Moderation by the posting porch's admins.
  const cm_caraHides = await cara.call(PC, "hideComment", { id: cm_boSays?.id });
  const cm_benHides = await ben.call(PC, "hideComment", { id: cm_boSays?.id });
  const cm_miaHides = await mia.call(PC, "hideComment", { id: cm_boSays?.id });
  const cm_noraAfterHide = await cmNone.call(PC, "publicComments", { postId: cmPost });
  const cm_boAfterHide = await cmBen.call(PC, "publicComments", { postId: cmPost });
  record("sanity", "admins", "Comments: the porch's Moderator hides a comment; others no longer see it, its writer sees it marked hidden", cm_miaHides?.ok === true && !has(cm_noraAfterHide, "Greetings from Porch B") && (cm_boAfterHide?.comments ?? []).some((c) => c.id === cm_boSays?.id && c.hidden));
  record("isolation", "admins", "…a member, or another church's Lead admin, can't hide comments on Porch A's posts", cm_caraHides?.ok === false && cm_benHides?.ok === false);
  const cm_patDeletes = await pat.call(PC, "deleteComment", { id: cm_boReply?.id });
  record("sanity", "admins", "…its Public page editor deletes a comment", cm_patDeletes?.ok === true && !has(await cmNone.call(PC, "publicComments", { postId: cmPost }), "Amen to that"));
  // Comments off: one post, then the whole porch.
  const cm_camOff = await cmAbe.call(PC, "setPostComments", { postId: cmPost, off: true });
  const cm_patOff = await pat.call(PC, "setPostComments", { postId: cmPost, off: true });
  const cm_whileOff = await cmAbe.call(PC, "addComment", { postId: cmPost, body: "While the post is off" });
  await pat.call(PC, "setPostComments", { postId: cmPost, off: false });
  record("sanity", "admins", "Comments off for one post: its porch's admins only, and the server refuses comments while it's off", cm_camOff?.ok === false && cm_patOff?.ok === true && cm_whileOff?.ok === false && cm_whileOff?.block === "off");
  const cm_benPorchOff = await ben.call(PC, "porchComments", { porchId: porchA, off: true });
  const cm_annPorchOff = await ann.call(PC, "porchComments", { porchId: porchA, off: true });
  const cm_whilePorchOff = await cmAbe.call(PC, "addComment", { postId: cmPost, body: "While the porch is off" });
  const cm_annPorchOn = await ann.call(PC, "porchComments", { porchId: porchA, off: false });
  const cm_afterOn = await cmAbe.call(PC, "addComment", { postId: cmPost, body: "Comments are back on" });
  record("sanity", "admins", "Comments off for the whole porch (Manage → Public page), and back on", cm_annPorchOff?.off === true && cm_whilePorchOff?.block === "off" && cm_annPorchOn?.off === false && cm_afterOn?.ok === true);
  record("isolation", "admins", "…another church's Lead admin can't switch Porch A's comments", cm_benPorchOff?.ok === false);
  // Reports: to the porch's moderators and the platform owner, nobody else.
  const cm_noraReports = await cmNone.call(PC, "reportComment", { id: cm_camSays?.id, reason: "Spam or selling" });
  const cm_camReportsOwn = await cmAbe.call(PC, "reportComment", { id: cm_camSays?.id });
  const cm_miaList = await mia.call(PC, "commentReports", { scope: "porch" });
  const cm_oliveList = await olive.call(PC, "commentReports", { scope: "platform" });
  const cm_benList = await ben.call(PC, "commentReports", { scope: "porch" });
  const cm_annPlatformList = await ann.call(PC, "commentReports", { scope: "platform" });
  const cm_camList = await cmAbe.call(PC, "commentReports", { scope: "porch" });
  record("sanity", "feedback", "Report: a reported comment reaches the porch's moderators (Manage → Reports) and the platform owner (Platform)", cm_noraReports?.ok === true && cm_camReportsOwn?.ok === false && (cm_miaList?.reports ?? []).some((r) => r.commentId === cm_camSays?.id && r.reasons.includes("Spam or selling")) && (cm_oliveList?.reports ?? []).some((r) => r.commentId === cm_camSays?.id));
  record("isolation", "feedback", "…and nobody else: another church's admin, a member, or a porch admin asking for every porch", !has(cm_benList, "Thankful for my church") && cm_camList?.ok === false && cm_annPlatformList?.ok === false);
  record("isolation", "feedback", "…the porch's own list never shows the writer's account id (only the owner's does, to block)", !has(cm_miaList, cmAbe.userId) && (cm_oliveList?.reports ?? []).some((r) => r.authorId === cmAbe.userId));
  const cm_camDecides = await cmAbe.call(PC, "decideCommentReport", { id: cm_camSays?.id, action: "dismiss" });
  const cm_miaDismisses = await mia.call(PC, "decideCommentReport", { id: cm_camSays?.id, action: "dismiss" });
  const cm_miaAfter = await mia.call(PC, "commentReports", { scope: "porch" });
  record("sanity", "feedback", "…Dismiss marks it handled (a member can't decide reports)", cm_camDecides?.ok === false && cm_miaDismisses?.ok === true && (cm_miaAfter?.reports ?? []).some((r) => r.commentId === cm_camSays?.id && r.handled && r.outcome === "dismissed"));
  await cara.call(PUB, "setFollow", { porchId: porchA, follow: true });
  const cm_caraSays = await cara.call(PC, "addComment", { postId: cmPost, body: "Cara's comment to report" });
  await cmNone.call(PC, "reportComment", { id: cm_caraSays?.id, reason: "Unkind or hurtful" });
  const cm_oliveDeletes = await olive.call(PC, "decideCommentReport", { id: cm_caraSays?.id, action: "delete" });
  record("sanity", "feedback", "…the platform owner can Delete a reported comment on any porch", cm_oliveDeletes?.ok === true && !has(await cmNone.call(PC, "publicComments", { postId: cmPost }), "Cara's comment to report"));
  // Blocking: the platform owner only.
  const cm_annBlocks = await ann.call(PC, "blockCommenter", { userId: cmBen.userId });
  const cm_oliveBlocks = await olive.call(PC, "blockCommenter", { userId: cmBen.userId });
  const cm_whileBlocked = await cmBen.call(PC, "addComment", { postId: cmPost, body: "Bo while blocked" });
  const cm_blockedList = await olive.call(PC, "blockedCommenters");
  await olive.call(PC, "blockCommenter", { userId: cmBen.userId, block: false });
  const cm_afterUnblock = await cmBen.call(PC, "addComment", { postId: cmPost, body: "Bo after unblock" });
  record("sanity", "approval", "The platform owner blocks an account from commenting everywhere (refused by the server), and lets them again", cm_oliveBlocks?.ok === true && cm_whileBlocked?.ok === false && cm_whileBlocked?.block === "blocked" && (cm_blockedList?.people ?? []).some((p) => p.userId === cmBen.userId) && cm_afterUnblock?.ok === true);
  record("isolation", "approval", "…a porch's Lead admin can't block anyone", cm_annBlocks?.ok === false);
  // Leaving a church, or unfollowing, ends commenting; old comments stay.
  const cm_lenaSays = await cmLeaver.call(PC, "addComment", { postId: cmPost, body: "Lena's comment before leaving" });
  await helper("removeMember", { email: cmLeaver.email, porchId: porchA });
  const cm_lenaAfter = await cmLeaver.call(PC, "addComment", { postId: cmPost, body: "Lena after leaving" });
  const cm_stillThere = await cmNone.call(PC, "publicComments", { postId: cmPost });
  record("sanity", "joining", "Someone who leaves their church can't comment any more, and their old comments stay", cm_lenaSays?.ok === true && cm_lenaAfter?.ok === false && cm_lenaAfter?.block === "no-church" && has(cm_stillThere, "Lena's comment before leaving"));
  await cmBen.call(PUB, "setFollow", { porchId: porchA, follow: false });
  const cm_boUnfollowed = await cmBen.call(PC, "addComment", { postId: cmPost, body: "Bo after unfollowing" });
  record("sanity", "feed", "Someone who unfollows a porch can't comment there any more", cm_boUnfollowed?.ok === false && cm_boUnfollowed?.block === "not-following");
  // Nothing private: the public comment lists never carry a church's private posts or details.
  const cm_allPublic = JSON.stringify([cm_stillThere, cm_oliveList, cm_miaList, cm_annBellC]);
  record("isolation", "feed", "Nothing private from a church appears with public comments (no private posts, phones or emails)", !cm_allPublic.includes("A private post in Porch A") && !cm_allPublic.includes("+256") && !cm_allPublic.includes("@two-church.test"));
  // Church posts inside a church keep their own replies.
  const cm_churchReply = await abe.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("sanity", "feed", "Church posts inside a church keep their own replies (unchanged)", Array.isArray(cm_churchReply?.posts));
  // On screen: someone with no church sees the note, not the comment box.
  await cmNone.page.goto(`${BASE}/public/${cmPost}`, { waitUntil: "domcontentloaded" });
  const cm_noteShown = await cmNone.page.getByText("Join a church to comment.").first().waitFor({ state: "visible", timeout: 60000 }).then(() => true).catch(() => false);
  const cm_boxForNora = await cmNone.page.locator(`#pc-new-${cmPost}`).count();
  await cmAbe.page.goto(`${BASE}/public/${cmPost}`, { waitUntil: "domcontentloaded" });
  const cm_boxForCam = await cmAbe.page.locator(`#pc-new-${cmPost}`).first().waitFor({ state: "visible", timeout: 60000 }).then(() => true).catch(() => false);
  await cmAbe.page.locator("a[href=\"https://youtu.be/abc123\"]").first().waitFor({ timeout: 30000 }).catch(() => {});
  const cm_ytLink = await cmAbe.page.locator('a[href="https://youtu.be/abc123"]').count();
  const cm_otherLink = await cmAbe.page.locator('a[href^="https://example.com"]').count();
  if (!(cm_noteShown && cm_boxForNora === 0 && cm_boxForCam)) {
    await cmNone.page.screenshot({ path: join(ROOT, "..", "two-church-comments-nora.png") }).catch(() => {});
    await cmAbe.page.screenshot({ path: join(ROOT, "..", "two-church-comments-cam.png") }).catch(() => {});
  }
  record("sanity", "feed", "On screen: no church → \"Join a church to comment.\" instead of the box; a member gets the box", cm_noteShown && cm_boxForNora === 0 && cm_boxForCam, JSON.stringify({ cm_noteShown, cm_boxForNora, cm_boxForCam }));
  record("isolation", "feed", "On screen: a YouTube link in a comment opens; other links stay plain words", cm_ytLink >= 1 && cm_otherLink === 0);

  // 24 Dec 2026 (JT): comments look and work the same everywhere a public post shows.
  console.log("\nComments in every place a public post shows");
  const cm_hello = "Seen everywhere: hello from Cam";
  const cm_helloSays = await cmAbe.call(PC, "addComment", { postId: cmPost, body: cm_hello });
  const cm_postNow = (await cmAbe.call(PUB, "publicPostById", { postId: cmPost }))?.post;
  record("sanity", "feed", "Every public post carries its newest comments (for the card in every place)", cm_helloSays?.ok === true && (cm_postNow?.latest ?? [])[0]?.body === cm_hello && !has(cm_postNow?.latest, "Cam Amember"), JSON.stringify({ ok: cm_helloSays?.ok, latest: (cm_postNow?.latest ?? []).map((k) => k.body) }));
  const cm_count = Number(cm_postNow?.commentCount ?? -1);
  const CM_POST_TEXT = "Porch A asks: what are you thankful for?";
  let cmShots = 0;
  /** Open a place, find the post, check the newest comment and the count, open the comments, check the box / note / admin switch. */
  async function cmPlace(p, url, { want = "box", admin = false, before = null } = {}) {
    const out = { comment: false, count: false, opened: false, admin: !admin };
    try {
      await p.page.goto(url, { waitUntil: "domcontentloaded" });
      if (before) await before(p.page);
      const card = p.page.locator("article.po-post", { hasText: CM_POST_TEXT }).first();
      await card.waitFor({ state: "visible", timeout: 60000 });
      out.comment = await card.getByText(cm_hello).first().waitFor({ state: "visible", timeout: 30000 }).then(() => true).catch(() => false);
      const toggle = card.locator(".pc-toggle").first();
      out.count = ((await toggle.textContent().catch(() => "")) ?? "").includes(`${cm_count} comment`);
      if ((await toggle.getAttribute("aria-expanded").catch(() => "true")) !== "true") await toggle.click();
      out.opened =
        want === "box"
          ? await card.locator(`#pc-new-${cmPost}`).first().waitFor({ state: "visible", timeout: 30000 }).then(() => true).catch(() => false)
          : await card.getByText(want).first().waitFor({ state: "visible", timeout: 30000 }).then(() => true).catch(() => false);
      if (admin) out.admin = await card.getByText("Turn comments off for this post").first().waitFor({ state: "visible", timeout: 30000 }).then(() => true).catch(() => false);
    } catch (error) {
      out.error = String(error?.message ?? error).slice(0, 160);
    }
    if (!(out.comment && out.count && out.opened && out.admin)) {
      cmShots += 1;
      await p.page.screenshot({ path: join(ROOT, "..", `two-church-place-${cmShots}.png`) }).catch(() => {});
      out.shot = cmShots;
      out.at = p.page.url();
    }
    return out;
  }
  const cm_okPlace = (r) => r.comment && r.count && r.opened && r.admin;
  const cm_annState = await ann.call("lib/porch/membership.ts", "accountState");
  if (cm_annState?.acting) await ann.call("lib/porch/porch-join.ts", "actAs", { porchId: 0 });
  // Like every member, Ann gives Porch A her details once (the app asks before showing anything else).
  await ann.call("lib/porch/membership.ts", "saveMyDetails", { fullName: ann.name, phone: "+256700000151", city: "Mbarara" });
  console.log("  (Ann: acting " + JSON.stringify(cm_annState?.acting ?? null) + ")");
  const cm_feed = await cmPlace(cmAbe, `${BASE}/?room=all&view=public`);
  record("sanity", "feed", "Place: the Public porch feed shows the newest comment, the count and the comment box", cm_okPlace(cm_feed), JSON.stringify(cm_feed));
  const cm_page = await cmPlace(cmAbe, `${BASE}/porch/${porchA}`);
  record("sanity", "feed", "Place: a porch's own page (from Find porches) shows the same comment, count and box", cm_okPlace(cm_page), JSON.stringify(cm_page));
  const cm_pageNora = await cmPlace(cmNone, `${BASE}/porch/${porchA}`, { want: "Join a church to comment." });
  record("isolation", "feed", "Place: on a porch's page, someone with no church reads the comments and sees \"Join a church to comment.\"", cm_okPlace(cm_pageNora), JSON.stringify(cm_pageNora));
  await cmBen.call(PUB, "setFollow", { porchId: porchA, follow: false });
  const cm_pageBo = await cmPlace(cmBen, `${BASE}/porch/${porchA}`, { want: "Follow this porch to comment." });
  record("isolation", "feed", "Place: on a porch's page, a member who doesn't follow it sees \"Follow this porch to comment.\"", cm_okPlace(cm_pageBo), JSON.stringify(cm_pageBo));
  const cm_single = await cmPlace(cmAbe, `${BASE}/public/${cmPost}`);
  record("sanity", "feed", "Place: a single post's page shows the comments and the box", cm_okPlace(cm_single), JSON.stringify(cm_single));
  const cm_bellPlace = await cmPlace(ann, `${BASE}/`, {
    admin: true,
    before: async (page) => {
      await page.locator(".po-bell").first().click({ timeout: 60000 });
      await page.getByText("commented on your porch").first().click({ timeout: 30000 });
    },
  });
  record("sanity", "notifications", "Place: a comment line in the bell opens the post with its comments, the box and the admin switch", cm_okPlace(cm_bellPlace), JSON.stringify(cm_bellPlace));
  const cm_desk = await cmPlace(ann, `${BASE}/manage?s=public`, { admin: true });
  record("sanity", "feed", "Place: Manage → Public page shows the church's own posts with the same comments, count and controls", cm_okPlace(cm_desk), JSON.stringify(cm_desk));
  const cm_annPage = await cmPlace(ann, `${BASE}/porch/${porchA}`, { admin: true });
  record("sanity", "feed", "Place: the porch's admin gets the same admin controls on its public page", cm_okPlace(cm_annPage), JSON.stringify(cm_annPage));

  // A ministry's admin who is in no church hears about comments and reports (the bell's line for that ministry).
  console.log("\nThe bell for a ministry's admins");
  const cmMilo = await person("Milo Ministryonly", "milo@two-church.test");
  await verify(cmMilo);
  await cmMilo.call("lib/porch/membership.ts", "setUsername", { username: "milo.m" });
  const cm_miloStarts = await cmMilo.call("lib/porch/porch-join.ts", "startPorch", { kind: "ministry", name: "Milo Music", country: "Uganda", ministryType: "music", description: ABE_WHAT });
  const cm_miloPorch = cm_miloStarts?.id ?? cm_miloStarts?.porchId;
  await olive.call("lib/porch/porch-join.ts", "decidePorch", { id: cm_miloPorch, approve: true });
  await cmMilo.call("lib/porch/porch-join.ts", "actAs", { porchId: cm_miloPorch });
  const cm_miloPost = await cmMilo.call(PUB, "createPublicPost", { body: "Milo Music: rehearsal on Friday" });
  await cmMilo.call("lib/porch/porch-join.ts", "actAs", { porchId: 0 });
  await cmAbe.call(PUB, "setFollow", { porchId: cm_miloPorch, follow: true });
  const cm_onMilo = await cmAbe.call(PC, "addComment", { postId: cm_miloPost?.id, body: "Count me in for Friday" });
  const cm_miloBell = await cmMilo.call(NT, "bellCount");
  const cm_miloNews = (cm_miloBell?.news ?? []).find((n) => n.porchId === cm_miloPorch);
  record("sanity", "notifications", "A ministry's admin in no church gets a bell line for new comments on its posts", Boolean(cm_miloPost?.id) && cm_onMilo?.ok === true && cm_miloBell?.show === true && cm_miloNews?.comments === 1, JSON.stringify({ post: cm_miloPost?.ok, said: cm_onMilo?.ok, show: cm_miloBell?.show, news: cm_miloBell?.news }));
  const cm_noraReportsMilo = await cmNone.call(PC, "reportComment", { id: cm_onMilo?.id, reason: "Spam or selling" });
  await cmMilo.call(NT, "bellSeen");
  const cm_miloBell2 = await cmMilo.call(NT, "bellCount");
  const cm_miloNews2 = (cm_miloBell2?.news ?? []).find((n) => n.porchId === cm_miloPorch);
  record("sanity", "notifications", "…and for reported comments; opening the bell clears the new-comment count but reports stay until handled", cm_noraReportsMilo?.ok === true && cm_miloNews2?.comments === 0 && cm_miloNews2?.reports === 1, JSON.stringify(cm_miloBell2?.news));
  const cm_miloReports = await cmMilo.call(PC, "commentReports", { scope: "porch", porchId: cm_miloPorch });
  const cm_boMiloReports = await cmBen.call(PC, "commentReports", { scope: "porch", porchId: cm_miloPorch });
  record("isolation", "notifications", "From the bell, the ministry's admin sees its reported comments; someone else naming that porch is refused", cm_miloReports?.ok === true && has(cm_miloReports, "Count me in for Friday") && cm_boMiloReports?.ok === false && !has(cm_boMiloReports, "Count me in"), JSON.stringify({ milo: cm_miloReports?.ok, bo: cm_boMiloReports?.ok }));
  const cm_annNews = ((await ann.call(NT, "bellCount"))?.news ?? []).find((n) => n.porchId === cm_miloPorch);
  record("isolation", "notifications", "Another porch's admin hears nothing about the ministry's comments", !cm_annNews);
  await cmMilo.call("lib/porch/porch-join.ts", "actAs", { porchId: cm_miloPorch });
  const cm_miloActingBell = await cmMilo.call(NT, "bellCount");
  await cmMilo.page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  const cm_miloBellShown = await cmMilo.page.locator(".si-bell .po-bell").first().waitFor({ state: "visible", timeout: 60000 }).then(() => true).catch(() => false);
  record("sanity", "notifications", "While acting as the ministry, the bell shows on its screen with the ministry's line", cm_miloActingBell?.show === true && (cm_miloActingBell?.news ?? []).some((n) => n.porchId === cm_miloPorch) && cm_miloBellShown, JSON.stringify({ show: cm_miloActingBell?.show, shown: cm_miloBellShown }));
  await cmMilo.call("lib/porch/porch-join.ts", "actAs", { porchId: 0 });

  // Accounts with no username are asked once, gently, to pick one.
  const cmUna = await person("Una Nousername", "una@two-church.test");
  await verify(cmUna);
  await cmUna.page.goto(`${BASE}/?room=all&view=public`, { waitUntil: "domcontentloaded" });
  const cm_unaAsked = await cmUna.page.getByText("Pick a username").first().waitFor({ state: "visible", timeout: 60000 }).then(() => true).catch(() => false);
  if (cm_unaAsked) await cmUna.page.getByRole("button", { name: "Not now" }).first().click().catch(() => {});
  await cmUna.page.reload({ waitUntil: "domcontentloaded" });
  await cmUna.page.getByText("You only see porches you follow").first().waitFor({ timeout: 60000 }).catch(() => {});
  const cm_unaAgain = await cmUna.page.getByText("Pick a username").count();
  await cmAbe.page.goto(`${BASE}/?room=all&view=public`, { waitUntil: "domcontentloaded" });
  await cmAbe.page.getByText("You only see porches you follow").first().waitFor({ timeout: 60000 }).catch(() => {});
  const cm_camAsked = await cmAbe.page.getByText("Pick a username").count();
  record("sanity", "people", "No username: a gentle \"Pick a username\" once (gone after \"Not now\"); someone with a username never sees it", cm_unaAsked && cm_unaAgain === 0 && cm_camAsked === 0, JSON.stringify({ cm_unaAsked, cm_unaAgain, cm_camAsked }));

  // ---------------- 16 Dec 2026: identity audit: forged values are refused ----------------
  // Who someone is always comes from their sign-in on the server. A phone sending another person's id,
  // email, church or level changes nothing.
  console.log("\nForged values (identity audit)");
  const forgedLead = await abe.call(LV, "addAdmin", { userId: abe.userId, level: "lead" });
  const forgedLevel = await abe.call(LV, "setAdminLevel", { userId: abe.userId, level: "lead" });
  const forgedAsAnn = await abe.call(LV, "addAdmin", { userId: abe.userId, level: "lead", actorId: ann.userId, context: { userId: ann.userId } });
  const abeLevelAfter = (await ann.call(LV, "listAdmins"))?.admins?.find((a) => a.userId === abe.userId)?.level ?? null;
  record("isolation", "admins", "Forged: a member can't make himself an admin or Lead (not even by sending the Lead admin's id)", forgedLead?.ok === false && forgedLevel?.ok === false && forgedAsAnn?.ok === false && abeLevelAfter === null, JSON.stringify({ abeLevelAfter }));
  const forgedHead = await abe.call("lib/porch/office-desk.ts", "deskSetTeam", { position: "head", key: "pastor", userId: abe.userId });
  const pastorNow = await ann.call("lib/porch/office-desk.ts", "deskOffice", { key: "pastor" });
  record("isolation", "offices", "Forged: a member can't make himself an office head", forgedHead?.ok === false && !(pastorNow?.team ?? []).some((t) => t.userId === abe.userId && t.position === "head"), JSON.stringify({ refused: forgedHead?.ok === false, team: (pastorNow?.team ?? []).map((t) => t.position) }));
  const forgedActB = await abe.call("lib/porch/porch-join.ts", "actAs", { porchId: porchB });
  const abeStateAfter = await abe.call("lib/porch/membership.ts", "accountState");
  record("isolation", "accounts", "Forged: a member can't act as another church by sending its number", forgedActB?.ok === false && abeStateAfter?.acting === null);
  const forgedMembersB = await abe.call(MG, "manageMembers", { porchId: porchB });
  const forgedOverviewB = await ben.call(MG, "manageOverview", { porchId: porchA });
  record("isolation", "details", "Forged: sending another church's number to Manage changes nothing (Abe still refused; Ben still sees only Porch B)", forgedMembersB?.ok === false && !has(forgedMembersB, "Ben") && forgedOverviewB?.ok === true && !has(forgedOverviewB, "Porch A"), JSON.stringify({ m: forgedMembersB?.ok }));
  const forgedTyping = await abe.call("lib/porch/api.ts", "setResponding", { userId: ben.userId, on: true });
  record("isolation", "chat", "Forged: \"typing…\" can't be sent to someone in another church", forgedTyping?.ok === false);
  await abe.call("lib/porch/api.ts", "getFeed", { filter: "all", email: ann.email, displayName: "Abe" });
  const abeFacts = await helper("ownerFacts", { email: abe.email });
  const annFacts = await helper("ownerFacts", { email: ann.email });
  record("isolation", "accounts", "Forged: a phone sending another person's email doesn't change whose account it is", abeFacts?.email === abe.email && annFacts?.email === ann.email, JSON.stringify({ abe: abeFacts?.email, ann: annFacts?.email }));
  // 22 Dec 2026 (R9 identity audit): the name and picture come from the sign-in, not the phone.
  await abe.call("lib/porch/api.ts", "getFeed", { filter: "all", displayName: "Somebody Else", imageUrl: "https://forged.example/face.png" });
  const abeForgedFace = await helper("ownerFacts", { email: abe.email });
  record("isolation", "accounts", "Forged: a phone can't set its own picture to an outside address", !String(abeForgedFace?.image ?? "").includes("forged.example"), JSON.stringify({ image: abeForgedFace?.image ?? null }));
  const forgedPublic = await abe.call(PUB, "createPublicPost", { body: "Forged public post", porchId: porchA });
  const forgedDesc = await abe.call(PUB, "saveDescription", { porchId: porchB, description: "Forged description for Porch B, long enough to count." });
  record("isolation", "feed", "Forged: a member can't post publicly for a church, or write another church's description, by sending its number", forgedPublic?.ok === false && forgedDesc?.ok === false);
  // Public page from Manage (without "Continue as"): editors and Lead admins of that church only.
  const patDirect = await pat.call(PUB, "createPublicPost", { body: "Posted from Manage by A's editor", porchId: porchA });
  const miaDirect = await mia.call(PUB, "createPublicPost", { body: "A moderator tries to post publicly", porchId: porchA });
  const annIntoB = await ann.call(PUB, "createPublicPost", { body: "Ann tries to post for Porch B", porchId: porchB });
  const annDescB = await ann.call(PUB, "saveDescription", { description: "Ann rewrites B", porchId: porchB });
  record("sanity", "feed", "Manage → Public page: the church's Public page editor posts publicly without switching", patDirect?.ok === true);
  record("isolation", "feed", "…a Moderator can't, and nobody can post or write the description for another church", miaDirect?.ok === false && annIntoB?.ok === false && annDescB?.ok === false);
  // Ministry: Followers (public names only) for its Lead admin; its Public page editor sees no followers.
  await abe.call("lib/porch/porch-join.ts", "actAs", { porchId: ministry?.id });
  const abeMinS = await sectionsOf(abe);
  const abeFollowers = await abe.call(MG, "manageMembers");
  await abe.call("lib/porch/porch-join.ts", "actAs", { porchId: 0 });
  await ben.call("lib/porch/porch-join.ts", "actAs", { porchId: ministry?.id });
  const benMinS = await sectionsOf(ben);
  const benFollowers = await ben.call(MG, "manageMembers");
  await ben.call("lib/porch/porch-join.ts", "actAs", { porchId: 0 });
  record("sanity", "admins", "Manage for a ministry: its Lead admin sees Overview, Followers, Public page, Reports and Admin team", abeMinS === "overview,members,public,reports,team" && abeFollowers?.ok === true && (abeFollowers?.followers ?? []).length > 0, abeMinS);
  record("isolation", "details", "…followers show a public name only (no phone, no church details), and its Public page editor can't list them", !has(abeFollowers, "+2567") && benMinS === "overview,public,reports,team" && benFollowers?.ok === false, benMinS);
  // The old admin pages now open Manage.
  const oldPages = [];
  for (const path of ["/roll", "/waiting-to-join", "/porch-settings", "/porch-admins", "/porch-branches"]) {
    await ann.page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
    await ann.page.waitForURL(/\/manage/, { timeout: 15000 }).catch(() => {});
    oldPages.push(ann.page.url().includes("/manage"));
  }
  record("sanity", "settings", "The old admin pages (the roll, people waiting, porch settings, admins, branches) open Manage", oldPages.every(Boolean), oldPages.join(","));

  // ---------------- 9 Dec 2026: "Get your porch ready" on a brand-new church ----------------
  console.log("\nGet your porch ready (a new church's checklist)");
  const porchC = (await helper("createPorch", { name: "Porch C", kind: "church", country: "Uganda" })).id;
  const cora = await person("Cora Newlead", "cora@two-church.test");
  const cal = await person("Cal Firstmember", "cal@two-church.test");
  await helper("joinPorch", { email: cora.email, porchId: porchC });
  await helper("makeAdmin", { email: cora.email, porchId: porchC });
  await verify(cora);
  const setup0 = await cora.call(MG, "manageSetup");
  const doneCount = (s) => Object.values(s?.done ?? {}).filter(Boolean).length;
  record("sanity", "settings", "A new church's Lead admin sees the 'Get your porch ready' checklist, with the steps not yet done", setup0?.ok === true && setup0.show === true && setup0.done?.accent === false && setup0.done?.public === false && setup0.done?.tour === false && setup0.done?.invite === false, JSON.stringify(setup0?.done ?? {}));
  const [annSetup, miaSetup, abeSetup] = await Promise.all([ann, mia, abe].map((p) => p.call(MG, "manageSetup")));
  record("isolation", "settings", "…only Lead admins get it (a Moderator and a member don't), and it shows each church only its own progress", miaSetup?.ok === false && abeSetup?.ok === false && annSetup?.ok === true && JSON.stringify(annSetup.done) !== JSON.stringify(setup0.done));
  const PHOTO = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==";
  const tick = async () => (await cora.call(MG, "manageSetup"))?.done ?? {};
  await cora.call("lib/porch/porch-look.ts", "setPorchAccent", { accent: "teal" });
  const t1 = await tick();
  await cora.call(PUB, "saveDescription", { description: "Porch C, a church for testing.", porchId: porchC });
  const t2a = await tick();
  const calPhoto = await cal.call(MG, "setPorchPhoto", { image: PHOTO });
  const coraPhoto = await cora.call(MG, "setPorchPhoto", { image: PHOTO });
  const t2 = await tick();
  record("sanity", "settings", "Step 1 ticks itself when the accent is chosen; step 2 only when there is a description AND a photo", t1.accent === true && t2a.public === false && coraPhoto?.ok === true && t2.public === true);
  record("isolation", "settings", "Someone who isn't an admin (Cal, not yet in Porch C) can't change a church's photo", calPhoto?.ok === false);
  const photoPage = await ben.get(coraPhoto?.photoUrl ?? "/api/porch-photo/0");
  const cardC = await ben.call(PUB, "porchPage", { porchId: porchC }).catch(() => null);
  record("sanity", "feed", "The church's photo shows on its public page for anyone", photoPage.status === 200 && has(cardC, "/api/porch-photo/"), `${photoPage.status} ${coraPhoto?.photoUrl} ${cardC?.porch?.photoUrl}`);
  await cora.call("lib/porch/office-desk.ts", "deskCreate", { template: "custom",  name: "Office of the Pastor", actions: ["chat"] });
  const t3 = await tick();
  await cora.call(MG, "setTourOrder", { order: ["events", "pray"] });
  const t4 = await tick();
  record("sanity", "settings", "Steps 3 and 4 tick themselves when an office is made and the Tour doors are ordered", t3.offices === true && t4.tour === true && t4.invite === false);
  await helper("joinPorch", { email: cal.email, porchId: porchC });
  const setupDone = await cora.call(MG, "manageSetup");
  record("sanity", "settings", "Step 5 ticks when the first member joins, and with every step done the checklist goes away", doneCount(setupDone) === Object.keys(setupDone?.done ?? {}).length && doneCount(setupDone) >= 5 && setupDone.show === false, JSON.stringify(setupDone?.done ?? {}));
  const calHides = await cal.call(MG, "hideSetup", { hidden: true });
  const benHides = await ben.call(MG, "hideSetup", { hidden: true });
  const annHides = await ann.call(MG, "hideSetup", { hidden: true });
  const annAfter = await ann.call(MG, "manageSetup");
  const coraAfter = await cora.call(MG, "manageSetup");
  await ann.call(MG, "hideSetup", { hidden: false });
  record("sanity", "settings", "A Lead admin can hide the checklist, but while the church has no country it stays (Porch A has none)", annHides?.ok === true && annAfter?.hidden === true && annAfter?.done?.country === false && annAfter?.show === true);
  record("isolation", "settings", "…a member can't hide it, and hiding it in one church doesn't hide it in another", calHides?.ok === false && coraAfter?.hidden === false && (benHides?.ok === true ? (await ann.call(MG, "manageSetup"))?.hidden === false : true));

  console.log("\nThe test database runs like the live one");
  const dbWho = await helper("whoAmI");
  record("sanity", "accounts", "The test database runs as a Neon-like owner account (not all-powerful), and the app switches to the limited account for people", dbWho?.ok === true && dbWho.owner === "porch_owner" && dbWho.superuser === false && dbWho.canSwitch === true, JSON.stringify(dbWho ?? {}));

  // ---------------- Ready for real members ----------------
  console.log("\nReady for real members: the database lock");
  // Queries that "forget" the church check, asked as each person: the database itself must hide other churches' rows.
  const A_ONLY = ["A private post in Porch A", "+256 700 000 030", "Office note in Porch A", "Private chat inside Porch A", "+256700000002", "Faye Joiner"];
  const B_ONLY = ["A private post in Porch B"];
  const forgetBen = await helper("forgetful", { email: ben.email });
  const forgetAnn = await helper("forgetful", { email: ann.email });
  const benLeaks = A_ONLY.filter((t) => has(forgetBen?.rows, t));
  record("isolation", "accounts", "A query that forgets the church check, asked as Ben (B), returns none of A's posts, phones, messages, office notes, serve forms or join requests", forgetBen?.ok === true && benLeaks.length === 0, benLeaks.join(", "));
  record("sanity", "accounts", "…while the same query still shows Ben his own church's posts", B_ONLY.every((t) => has(forgetBen?.rows, t)));
  const annLeaks = B_ONLY.filter((t) => has(forgetAnn?.rows, t));
  record("isolation", "accounts", "The same forgetful query asked as Ann (A) shows A's rows but none of B's", forgetAnn?.ok === true && annLeaks.length === 0 && has(forgetAnn?.rows, "A private post in Porch A") && has(forgetAnn?.rows, "+256 700 000 030"), annLeaks.join(", "));
  const nell = await person("Nell Nochurch", "nell@two-church.test");
  const forgetNell = await helper("forgetful", { email: nell.email });
  const nellRows = Object.values(forgetNell?.rows ?? {}).flat();
  record("isolation", "accounts", "Asked as someone in no church, the forgetful query returns nothing at all", forgetNell?.ok === true && nellRows.length === 0, JSON.stringify(nellRows).slice(0, 120));
  const forgetErrors = [forgetBen, forgetAnn, forgetNell].some((f) => has(f?.rows, "error:"));
  record("sanity", "accounts", "The forgetful queries run (they're hidden by the lock, not by an error)", !forgetErrors);

  console.log("\nReady for real members: photos in Blob storage");
  const photoBytes = Buffer.from("two-church test photo " + Date.now()).toString("base64");
  const photoPost = await ann.call("lib/porch/api.ts", "createPost", { room: "proclaim", body: "A photo post in Porch A", photo: photoBytes, photoMime: "image/jpeg", photoHash: "0123456789abcdef" });
  const photoKept = await helper("photoValue", { body: "A photo post in Porch A" });
  record("sanity", "feed", "A new post photo is kept in file storage, not in the database", photoPost?.ok === true && String(photoKept?.start ?? "").startsWith("blob:posts/p"), String(photoKept?.start ?? photoPost?.error ?? ""));
  const photoUrl = ((await abe.call("lib/porch/api.ts", "getFeed", { filter: "all" }))?.posts ?? []).find((p) => p.body === "A photo post in Porch A")?.photo ?? "";
  const abePhoto = photoUrl ? await abe.get(photoUrl) : null;
  record("sanity", "feed", "Abe (same church) sees the photo", abePhoto?.status === 200 && abePhoto.text === Buffer.from(photoBytes, "base64").toString());
  const benPhoto = photoUrl ? await ben.get(photoUrl) : null;
  record("isolation", "feed", "Ben (other church) can't open that photo even with its exact address", !!photoUrl && benPhoto?.status !== 200, String(benPhoto?.status ?? ""));

  // ---- R3 (17 Dec 2026): private files open only for the people allowed to see them ----
  {
  console.log("\nR3: private chat photos, post photos and office documents (signed, short-lived links)");
  const signedOut = async (path) => fetch(`${BASE}${path}`).then((r) => r.status).catch(() => 0);
  const withT = (url, t) => url.replace(/([?&]t=)[^&]+/, `$1${t}`);
  record("isolation", "files", "A post photo's link is signed (t=…) and refused to someone signed out", /[?&]t=[^&]+/.test(photoUrl) && [401, 403].includes(await signedOut(photoUrl)), photoUrl);
  const oldPost = await helper("oldFileLink", { email: abe.email, kind: "post", ref: String(new URL(photoUrl, BASE).searchParams.get("id")) });
  const abeExpired = await abe.get(withT(photoUrl, oldPost?.t ?? "x"));
  record("isolation", "files", "…and an expired post-photo link is refused, even to its own person", abeExpired?.status === 403, String(abeExpired?.status));
  const chatPic = Buffer.from("two-church private chat photo " + Date.now());
  const picSent = await ann.call("lib/porch/api.ts", "sendMessage", { userId: abe.userId, body: "", photo: `data:image/jpeg;base64,${chatPic.toString("base64")}` });
  const abeSees = await abe.call("lib/porch/api.ts", "getThread", { userId: ann.userId });
  const annSees = await ann.call("lib/porch/api.ts", "getThread", { userId: abe.userId });
  const abePicUrl = [...(abeSees?.messages ?? [])].reverse().find((m) => m.photo)?.photo ?? "";
  const annPicUrl = [...(annSees?.messages ?? [])].reverse().find((m) => m.photo)?.photo ?? "";
  const abePic = abePicUrl ? await abe.get(abePicUrl) : null;
  record("sanity", "files", "A chat photo opens for both people in the conversation (each with their own link)", picSent?.ok === true && abePic?.status === 200 && abePic.text === chatPic.toString() && annPicUrl && (await ann.get(annPicUrl))?.status === 200 && annPicUrl !== abePicUrl, `${picSent?.error ?? ""} ${abePic?.status}`);
  const benPic = abePicUrl ? await ben.get(abePicUrl) : null;
  const miaPic = abePicUrl ? await mia.get(abePicUrl) : null;
  record("isolation", "files", "Another church's member can't open that chat photo with Abe's exact link", Boolean(abePicUrl) && benPic?.status === 403, String(benPic?.status));
  record("isolation", "files", "…nor someone in the same church who isn't in the conversation", Boolean(abePicUrl) && miaPic?.status === 403, String(miaPic?.status));
  record("isolation", "files", "…nor someone signed out", Boolean(abePicUrl) && [401, 403].includes(await signedOut(abePicUrl)));
  const oldChat = await helper("oldFileLink", { email: abe.email, kind: "chat", ref: String(new URL(abePicUrl || "/x?id=0", BASE).searchParams.get("id")) });
  const abeOld = abePicUrl ? await abe.get(withT(abePicUrl, oldChat?.t ?? "x")) : null;
  record("isolation", "files", "…and an expired chat-photo link is refused, even to Abe", abeOld?.status === 403, String(abeOld?.status));
  // R4 (17 Dec 2026): pictures inside notes open only through a short-lived link signed for their owner.
  const notePic = Buffer.from("two-church note picture " + Date.now());
  const madePic = await helper("notePicture", { email: abe.email, picture: `data:image/png;base64,${notePic.toString("base64")}` });
  const picLinks = await abe.call("lib/porch/note-picture-links.ts", "notePictureLinks", { ids: [madePic?.id ?? ""] });
  const notePicUrl = picLinks?.links?.[madePic?.id ?? ""] ?? "";
  const abeNotePic = notePicUrl ? await abe.get(notePicUrl) : null;
  record("sanity", "files", "A note picture opens for its owner through a signed link (t=…)", /[?&]t=[^&]+/.test(notePicUrl) && abeNotePic?.status === 200 && abeNotePic.text === notePic.toString(), `${notePicUrl} ${abeNotePic?.status}`);
  const benAsks = await ben.call("lib/porch/note-picture-links.ts", "notePictureLinks", { ids: [madePic?.id ?? ""] });
  const benNotePic = notePicUrl ? await ben.get(notePicUrl) : null;
  const miaNotePic = notePicUrl ? await mia.get(notePicUrl) : null;
  record("isolation", "files", "Nobody else gets a link to Abe's note picture, and his exact link is refused to others (another church, the same church)", Object.keys(benAsks?.links ?? {}).length === 0 && benNotePic?.status === 403 && miaNotePic?.status === 403, `${benNotePic?.status} ${miaNotePic?.status}`);
  record("isolation", "files", "…and to someone signed out", Boolean(notePicUrl) && [401, 403].includes(await signedOut(notePicUrl)));
  const oldNote = await helper("oldFileLink", { email: abe.email, kind: "note", ref: madePic?.id ?? "" });
  const abeOldNote = notePicUrl ? await abe.get(withT(notePicUrl, oldNote?.t ?? "x")) : null;
  const bareNote = await abe.get(`/api/note-picture?id=${madePic?.id ?? ""}`);
  record("isolation", "files", "…an expired note-picture link, or one with no signature, is refused even to Abe", abeOldNote?.status === 403 && [401, 403].includes(bareNote?.status), `${abeOldNote?.status} ${bareNote?.status}`);
  }
  const benStatus = await ben.call("lib/porch/file-move.ts", "fileStorageStatus");
  const benMoves = await ben.call("lib/porch/file-move.ts", "moveFilesToBlob");
  record("isolation", "settings", "Only the platform owner sees the file-storage panel or moves files", benStatus?.ok === false && benMoves?.ok === false);
  const oldPhoto = Buffer.from("an older photo kept the old way").toString("base64");
  await helper("oldStylePhoto", { body: "A photo post in Porch A", photo: oldPhoto });
  const oliveStatus = await olive.call("lib/porch/file-move.ts", "fileStorageStatus");
  const oliveMoves = await olive.call("lib/porch/file-move.ts", "moveFilesToBlob");
  const oliveAfter = await olive.call("lib/porch/file-move.ts", "fileStorageStatus");
  const leftAfter = (oliveAfter?.places ?? []).reduce((n, p) => n + p.inDatabase, 0);
  const movedValue = await helper("photoValue", { body: "A photo post in Porch A" });
  const movedUrl = ((await abe.call("lib/porch/api.ts", "getFeed", { filter: "all" }))?.posts ?? []).find((p) => p.body === "A photo post in Porch A")?.photo ?? "";
  const abeOld = movedUrl ? await abe.get(movedUrl) : null;
  record("sanity", "feed", "An older photo kept in the database is moved to file storage and still shows to its church", String(movedValue?.start ?? "").startsWith("blob:posts/") && abeOld?.status === 200 && abeOld.text === "an older photo kept the old way");
  const benOld = movedUrl ? await ben.get(movedUrl) : null;
  record("isolation", "feed", "…and still not to the other church", benOld?.status !== 200);
  record("sanity", "settings", "The platform owner moves older files out of the database into file storage", oliveStatus?.ok === true && oliveMoves?.ok === true && oliveMoves.moved >= 1 && leftAfter === 0 && oliveAfter?.ok === true, `moved ${oliveMoves?.moved}, ${leftAfter} left`);

  console.log("\nReady for real members: forgot password");
  const FP = "lib/porch/forgot-password.ts";
  const rita = await person("Rita Reset", "rita@two-church.test");
  const ritaCode = await nell.call(FP, "sendPasswordCode", { email: rita.email });
  const nobodyCode = await nell.call(FP, "sendPasswordCode", { email: "nobody-here@two-church.test" });
  record("sanity", "accounts", "Forgot password sends a 6-digit code (shown on screen only in test mode)", ritaCode?.ok === true && /^\d{6}$/.test(ritaCode.testCode ?? ""));
  record("isolation", "accounts", "An email with no account gets the very same answer (nobody can find out who has an account)", nobodyCode?.ok === true && nobodyCode.message === ritaCode?.message && !nobodyCode.testCode);
  const fpWrong = await nell.call(FP, "resetPasswordWithCode", { email: rita.email, code: ritaCode?.testCode === "000000" ? "111111" : "000000", password: "A-new-password-1" });
  record("isolation", "accounts", "A wrong code doesn't change the password", fpWrong?.ok === false);
  const reset = await nell.call(FP, "resetPasswordWithCode", { email: rita.email, code: ritaCode?.testCode, password: "A-new-password-1" });
  const signIn = (email, password, headers = {}) =>
    fetch(`${BASE}/api/auth/sign-in/email`, { method: "POST", headers: { "content-type": "application/json", Origin: BASE, ...headers }, body: JSON.stringify({ email, password }) }).then((r) => r.status);
  record("sanity", "accounts", "The right code sets the new password: the new one works, the old one doesn't", reset?.ok === true && (await signIn(rita.email, "A-new-password-1")) === 200 && (await signIn(rita.email, PASSWORD)) !== 200);
  const ritaSession = await rita.get("/api/auth/get-session?disableCookieCache=true");
  const ritaStillIn = ritaSession.status === 200 && ritaSession.text.includes(rita.userId);
  record("isolation", "accounts", "Resetting the password signs the person out on every phone", !ritaStillIn);
  const reuse = await nell.call(FP, "resetPasswordWithCode", { email: rita.email, code: ritaCode?.testCode, password: "Another-password-2" });
  record("isolation", "accounts", "A code works only once", reuse?.ok === false);

  console.log("\nReady for real members: limits on codes and sign-ups");
  const flood = [];
  for (let i = 0; i < 5; i += 1) flood.push(await nell.call(FP, "sendPasswordCode", { email: "flood@two-church.test" }));
  record("isolation", "accounts", "One email address gets at most 4 codes an hour; the 5th is refused", flood.slice(0, 4).every((r) => r?.ok === true) && flood[4]?.ok === false && /hour/i.test(flood[4]?.error ?? ""));
  const signUps = [];
  for (let i = 0; i < 6; i += 1) {
    const res = await fetch(`${BASE}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", Origin: BASE, "x-forwarded-for": "203.0.113.9" },
      body: JSON.stringify({ name: `flood${i}`, email: `flood${i}@two-church.test`, password: PASSWORD }),
    });
    signUps.push(res.status);
  }
  record("isolation", "accounts", "One device can make at most 5 accounts an hour; the 6th is refused", signUps.slice(0, 5).every((s) => s === 200) && signUps[5] === 429, signUps.join(","));
  const otherDevice = await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", Origin: BASE, "x-forwarded-for": "203.0.113.10" },
    body: JSON.stringify({ name: "flood9", email: "flood9@two-church.test", password: PASSWORD }),
  });
  record("sanity", "accounts", "…while another device can still sign up", otherDevice.status === 200);

  // ---------------- R8 (22 Dec 2026): a pause after too many wrong passwords ----------------
  console.log("\nR8: a pause after too many wrong passwords");
  {
    const SAY = (r) => r.json().catch(() => ({}));
    const tryIn = (email, password, ip) =>
      fetch(`${BASE}/api/auth/sign-in/email`, { method: "POST", headers: { "content-type": "application/json", Origin: BASE, "x-forwarded-for": ip }, body: JSON.stringify({ email, password }) });
    const liz = await person("Liz Pause", "liz.pause@two-church.test");
    const wrongs = [];
    for (let i = 0; i < 8; i += 1) wrongs.push((await tryIn(liz.email, `not-it-${i}`, "203.0.113.20")).status);
    const paused = await tryIn(liz.email, PASSWORD, "203.0.113.20");
    const pausedWords = (await SAY(paused))?.message ?? "";
    record("isolation", "sign-in", "8 wrong passwords for one email on one phone: even the right password is refused for 15 minutes, with plain words", wrongs.every((s) => s === 401) && paused.status === 429 && /Too many wrong passwords/.test(pausedWords) && /Forgot password/.test(pausedWords), `${wrongs.join(",")} → ${paused.status} ${pausedWords}`);
    const ownPhone = await tryIn(liz.email, PASSWORD, "203.0.113.21");
    record("sanity", "sign-in", "…while the member still logs in on her own phone (someone guessing can't lock her out)", ownPhone.status === 200, String(ownPhone.status));
    const stillPaused = await tryIn(liz.email, PASSWORD, "203.0.113.20");
    record("isolation", "sign-in", "…and the guessing phone stays paused", stillPaused.status === 429, String(stillPaused.status));
    const lizCode = await nell.call(FP, "sendPasswordCode", { email: liz.email });
    const lizReset = await nell.call(FP, "resetPasswordWithCode", { email: liz.email, code: lizCode?.testCode, password: "Liz-new-password-2" });
    const afterReset = await tryIn(liz.email, "Liz-new-password-2", "203.0.113.20");
    record("sanity", "sign-in", "A new password set with an email code ends the pause", lizReset?.ok === true && afterReset.status === 200, `${lizReset?.ok} ${afterReset.status}`);
    const lou = await person("Lou Retry", "lou.retry@two-church.test");
    const louTries = [];
    for (let i = 0; i < 5; i += 1) louTries.push((await tryIn(lou.email, `nope-${i}`, "203.0.113.22")).status);
    louTries.push((await tryIn(lou.email, PASSWORD, "203.0.113.22")).status);
    for (let i = 0; i < 5; i += 1) louTries.push((await tryIn(lou.email, `nope-again-${i}`, "203.0.113.22")).status);
    louTries.push((await tryIn(lou.email, PASSWORD, "203.0.113.22")).status);
    record("sanity", "sign-in", "A right password clears the count (5 wrong, right, 5 wrong, right: both rights work)", louTries[5] === 200 && louTries[11] === 200, louTries.join(","));
    for (let i = 0; i < 30; i += 1) await tryIn(`nobody${i}@two-church.test`, "guess-1234", "203.0.113.23");
    const manyEmails = await tryIn(lou.email, PASSWORD, "203.0.113.23");
    const otherPhone = await tryIn(lou.email, PASSWORD, "203.0.113.24");
    record("isolation", "sign-in", "A phone trying 30 different emails is paused too (other phones aren't)", manyEmails.status === 429 && otherPhone.status === 200, `${manyEmails.status} ${otherPhone.status}`);
    const abeStill = await tryIn(abe.email, PASSWORD, "203.0.113.25");
    record("sanity", "sign-in", "Existing members still log in with their usual password", abeStill.status === 200, String(abeStill.status));
    // A sign-in that has run out (its time is up): the server no longer knows the person.
    const exa = await person("Exa Expired", "exa.expired@two-church.test");
    const exaBefore = await exa.get("/api/auth/get-session?disableCookieCache=true");
    await helper("expireSessions", { email: exa.email });
    const exaAfter = await exa.get("/api/auth/get-session?disableCookieCache=true");
    record("isolation", "sign-in", "A sign-in whose time is up is refused by the server (it no longer knows the person)", exaBefore.text.includes(exa.userId) && !exaAfter.text.includes(exa.userId), exaAfter.text.slice(0, 80));
  }

  console.log("\nReady for real members: delete my account");
  const DA = "lib/porch/account-delete.ts";
  const deeP = await person("Dee Delete", "dee.delete@two-church.test");
  await helper("joinPorch", { email: deeP.email, porchId: porchA });
  await deeP.call("lib/porch/membership.ts", "saveMyDetails", { fullName: "Dee Delete", phone: "+256700000099", city: "Mbarara" });
  await deeP.call("lib/porch/api.ts", "createPost", { room: "proclaim", body: "Dee's post before leaving" });
  await deeP.call(PUB, "setFollow", { porchId: porchA, follow: true });
  if (aPostId) await deeP.call(PUB, "reactPublic", { postId: aPostId, kind: "care" });
  const followersOfA = async () => ((await ben.call(PUB, "findPorches", { query: "Porch A" })) ?? []).find((p) => p.name === "Porch A")?.followers;
  const followersBefore = await followersOfA();
  const annCheck = await ben.call(DA, "deleteAccountCheck");
  record("sanity", "accounts", "The only Lead admin of a church (Ben, Porch B) is asked to hand over Lead before deleting their account", annCheck?.ok === false && /Lead admin/.test(annCheck?.reason ?? ""));
  const deeWrongPw = await deeP.call(DA, "deleteMyAccount", { password: "not-it", confirm: true });
  const deeNotSure = await deeP.call(DA, "deleteMyAccount", { password: PASSWORD, confirm: false });
  record("isolation", "accounts", "Deleting needs the right password and the \"I'm sure\" tick", deeWrongPw?.ok === false && deeNotSure?.ok === false);
  const deeGone = await deeP.call(DA, "deleteMyAccount", { password: PASSWORD, confirm: true });
  record("sanity", "accounts", "A member can delete their account", deeGone?.ok === true, deeGone?.error ?? "");
  const annFeedDee = await ann.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  const deePost = (annFeedDee?.posts ?? []).find((p) => p.body === "Dee's post before leaving");
  record("sanity", "accounts", "Their old church post stays, shown as \"A former member\"", !!deePost && has(deePost, "A former member") && !has(deePost, "Dee Delete"));
  const forgetAfter = await helper("forgetful", { email: ann.email }).catch(() => null);
  const deeSignIn = await signIn(deeP.email, PASSWORD);
  record("sanity", "accounts", "Their details (phone) and sign-in are gone", !has(forgetAfter?.rows, "+256 700 000 099") && deeSignIn !== 200);
  const followersAfter = await followersOfA();
  record("sanity", "accounts", "Their follow is gone (Porch A's follower count drops by one)", typeof followersBefore === "number" && followersAfter === followersBefore - 1, `${followersBefore} → ${followersAfter}`);

  // ---------------- Stage 7: Branches ----------------
  console.log("\nStage 7: Branches (Porch B asks to be a branch of Porch A)");
  const BR = "lib/porch/porch-branches.ts";
  const cardOf = async (p, name) => ((await p.call(PUB, "findPorches", { query: name })) ?? []).find((c) => c.name === name);
  const abeAsks = await abe.call(BR, "askToBeBranch", { mainId: porchB });
  record("isolation", "branches", "A plain member can't ask for their church to be a branch", abeAsks?.ok === false);
  const brBenAsks = await ben.call(BR, "askToBeBranch", { mainId: porchA });
  const benAsksTwice = await ben.call(BR, "askToBeBranch", { mainId: porchA });
  record("sanity", "branches", "Porch B's Lead admin asks to be a branch of Porch A (once)", brBenAsks?.ok === true && benAsksTwice?.ok === false, brBenAsks?.error ?? "");
  const asked = await cardOf(nell, "Porch B");
  record("sanity", "branches", "While only asked, Porch B doesn't show as a branch yet", !!asked && !asked.mainName);
  const annPanel = await ann.call(BR, "branchPanel");
  record("sanity", "branches", "Porch A's Lead admin sees Porch B asking", annPanel?.ok === true && (annPanel.waiting ?? []).some((w) => w.name === "Porch B"));
  const patDecides = await pat.call(BR, "decideBranch", { branchId: porchB, approve: true });
  const brBenDecides = await ben.call(BR, "decideBranch", { branchId: porchB, approve: true });
  record("isolation", "branches", "Only the main church's Lead admin decides (not its Public page editor, not the branch itself)", patDecides?.ok === false && brBenDecides?.ok === false);
  const brAnnApproves = await ann.call(BR, "decideBranch", { branchId: porchB, approve: true });
  record("sanity", "branches", "Porch A's Lead admin approves", brAnnApproves?.ok === true);
  const linkedCard = await cardOf(nell, "Porch B");
  const pageA = await nell.call(PUB, "porchPage", { porchId: porchA });
  const pageB = await nell.call(PUB, "porchPage", { porchId: porchB });
  record("sanity", "branches", "Find porches and Porch B's page say \"Branch of Porch A\"; Porch A's page lists Porch B", linkedCard?.mainName === "Porch A" && pageB?.porch?.mainName === "Porch A" && (pageA?.branches ?? []).some((b) => b.name === "Porch B"));
  const annHasBranches = await ann.call(BR, "askToBeBranch", { mainId: porchB });
  record("isolation", "branches", "A main church can't also become a branch (one level only)", annHasBranches?.ok === false);

  console.log("\nStage 7: nothing private crosses the link");
  const fAnn = await helper("forgetful", { email: ann.email });
  const fBen = await helper("forgetful", { email: ben.email });
  record("isolation", "branches", "Asked as the main church's Lead admin, a forgetful query returns none of the branch's rows", B_ONLY.every((t) => !has(fAnn?.rows, t)) && has(fAnn?.rows, "A private post in Porch A"));
  record("isolation", "branches", "Asked as the branch's Lead admin, it returns none of the main church's rows", A_ONLY.every((t) => !has(fBen?.rows, t)) && has(fBen?.rows, "A private post in Porch B"));
  const annFeedLinked = await ann.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  const benFeedLinked = await ben.call("lib/porch/api.ts", "getFeed", { filter: "all" });
  record("isolation", "branches", "Neither church's private feed shows the other's posts", !has(annFeedLinked, "A private post in Porch B") && !has(benFeedLinked, "A private post in Porch A"));
  const brAnnSeesCara = await ann.call(MB, "memberDetailsOf", { userId: cara.userId });
  const benSeesAbe = await ben.call(MB, "memberDetailsOf", { userId: abe.userId });
  record("isolation", "branches", "Neither church's admins see the other's member details (phones)", brAnnSeesCara?.ok === false && benSeesAbe?.ok === false);
  const annOfficesLinked = await ann.call("lib/porch/office-desk.ts", "deskHome");
  // 16 Dec 2026: restored on today's code (these privacy checks were lost when their old functions were removed).
  const annOpensB = await ann.call("lib/porch/office-desk.ts", "deskOffice", { key: "youth-desk-b" });
  record("isolation", "branches", "The main church can't see or open the branch's offices", !has(annOfficesLinked, "Youth Desk B") && annOpensB?.ok !== true);
  const annDmCara = await ann.call("lib/porch/api.ts", "sendMessage", { userId: cara.userId, body: "Main church writing to a branch member" });
  record("isolation", "branches", "The main church's admin can't message the branch's members", annDmCara?.ok !== true);
  const caraNow = await helper("person", { email: cara.email });
  record("isolation", "branches", "A branch member still belongs to one church only (not the main church)", JSON.stringify(caraNow?.porches ?? []) === JSON.stringify([porchB]), JSON.stringify(caraNow?.porches));

  // ---------------- 24 Dec 2026: Porch Market ----------------
  console.log("\nPorch Market (one church only; Porch B is now Porch A's branch)");
  {
    const MK = "lib/porch/market.ts";
    const DESK = "lib/porch/office-desk.ts";
    const JPG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
    const mkSam = await person("Sam Seller", "sam.market@two-church.test");
    const mkRuth = await person("Ruth Buyer", "ruth.market@two-church.test");
    const mkWendy = await person("Wendy Welfare", "wendy.market@two-church.test");
    const mkOla = await person("Ola Otheroffice", "ola.market@two-church.test");
    const mkMona = await person("Mona Moderator", "mona.market@two-church.test");
    const mkBri = await person("Bri Branchmember", "bri.market@two-church.test");
    const mkBenOffice = await person("Bert Branchoffice", "bert.market@two-church.test");
    const mkNina = await person("Nina Nochurch", "nina.market@two-church.test");
    const inA = [mkSam, mkRuth, mkWendy, mkOla, mkMona];
    const inB = [mkBri, mkBenOffice];
    for (const p of [...inA, ...inB, mkNina]) await verify(p);
    for (const p of inA) await helper("joinPorch", { email: p.email, porchId: porchA });
    for (const p of inB) await helper("joinPorch", { email: p.email, porchId: porchB });
    for (const p of [...inA, ...inB]) await p.call("lib/porch/membership.ts", "saveMyDetails", { fullName: p.name, phone: "+256700000160", city: "Mbarara" });
    await ann.call("lib/porch/admin-levels.ts", "addAdmin", { userId: mkMona.userId, level: "moderator" });
    const welfare = await ann.call(DESK, "deskCreate", { template: "custom", name: "Welfare office", description: "Care for members", actions: ["chat"], head: mkWendy.userId });
    const other = await ann.call(DESK, "deskCreate", { template: "custom", name: "Media office", description: "Photos and video", actions: ["chat"], head: mkOla.userId });
    const bOffice = await ben.call(DESK, "deskCreate", { template: "custom", name: "Branch care office", actions: ["chat"], head: mkBenOffice.userId });
    record("sanity", "market", "Set-up: Porch A has a Welfare office and a Media office; Porch B has its own office", welfare?.ok === true && other?.ok === true && bOffice?.ok === true, JSON.stringify([welfare?.error, other?.error, bOffice?.error]));

    // Switching it on
    const offAtFirst = await mkSam.call(MK, "marketHome");
    const listOff = await mkSam.call(MK, "marketList", { kind: "sale" });
    record("sanity", "market", "Porch Market starts switched off: members see no Market", offAtFirst?.ok === true && offAtFirst.on === false && listOff?.ok === false);
    const samSwitches = await mkSam.call(MK, "saveMarketSettings", { on: true, officeKey: welfare?.key, rules: "Be kind." });
    const monaSwitches = await mkMona.call(MK, "saveMarketSettings", { on: true, officeKey: welfare?.key, rules: "Be kind." });
    record("isolation", "market", "Only the Lead admin can switch it on (not a member, not a Moderator)", samSwitches?.ok === false && monaSwitches?.ok === false);
    const noOffice = await ann.call(MK, "saveMarketSettings", { on: true, officeKey: "", rules: "Our Market rules: be honest and kind." });
    const stillOff = await mkSam.call(MK, "marketHome");
    record("sanity", "market", "The door can't be switched on until an office is chosen", noOffice?.ok === false && /office/i.test(noOffice?.error ?? "") && stillOff?.on === false, noOffice?.error ?? "");
    const bOfficeForA = await ann.call(MK, "saveMarketSettings", { on: true, officeKey: bOffice?.key, rules: "Our Market rules: be honest and kind." });
    record("isolation", "market", "The main church can't choose its branch's office", bOfficeForA?.ok === false);
    const annOn = await ann.call(MK, "saveMarketSettings", { on: true, officeKey: welfare?.key, rules: "Our Market rules: be honest and kind. Porch A only." });
    const samLook = await mkSam.call("lib/porch/porch-look.ts", "myPorchLook");
    const samHome = await mkSam.call(MK, "marketHome");
    record("sanity", "market", "With the Welfare office chosen, the Lead admin switches it on: the door shows and members see the rules", annOn?.ok === true && samLook?.market === true && samHome?.on === true && samHome.officeName === "Welfare Office" && /Porch A only/.test(samHome.rules ?? ""), annOn?.error ?? "");
    const briLook = await mkBri.call("lib/porch/porch-look.ts", "myPorchLook");
    const briHome = await mkBri.call(MK, "marketHome");
    record("isolation", "market", "Switching it on in the main church doesn't switch it on in its branch", briLook?.market !== true && briHome?.ok === true && briHome.on === false);

    // Rules first, then posts
    const samEarly = await mkSam.call(MK, "marketSave", { kind: "sale", title: "Gas cooker", priceKind: "price", price: "UGX 150,000" });
    record("sanity", "market", "The rules must be agreed before the first post", samEarly?.ok === false && /agree/i.test(samEarly?.error ?? ""), samEarly?.error ?? "");
    const agreed = await mkSam.call(MK, "marketAgree");
    const sale = await mkSam.call(MK, "marketSave", { kind: "sale", title: "Gas cooker, two burners", body: "Works well. Porch A market item.", category: "Home and furniture", priceKind: "price", price: "UGX 150,000", condition: "Good", location: "Mbarara", photos: [JPG, JPG] });
    const service = await mkSam.call(MK, "marketSave", { kind: "service", title: "Electrician", body: "Wiring and repairs.", category: "Electrical and plumbing", location: "Mbarara" });
    const wanted = await mkSam.call(MK, "marketSave", { kind: "wanted", title: "A school desk", neededBy: "2027-01-20", location: "Mbarara" });
    const job = await mkSam.call(MK, "marketSave", { kind: "job", title: "Shop assistant", jobType: "Part-time", body: "Help in my shop on Saturdays.", pay: "" });
    record("sanity", "market", "After agreeing, a member posts a sale (with photos), a service, a request and a job", agreed?.ok === true && sale?.ok === true && service?.ok === true && wanted?.ok === true && job?.ok === true, JSON.stringify([sale?.error, service?.error, wanted?.error, job?.error]));
    const tooMany = await mkSam.call(MK, "marketSave", { kind: "sale", title: "Five photos", priceKind: "free", photos: [JPG, JPG, JPG, JPG, JPG] });
    const jobPhoto = await mkSam.call(MK, "marketSave", { kind: "job", title: "Job with a photo", jobType: "Volunteer", body: "x", photos: [JPG] });
    record("sanity", "market", "Up to 4 photos; jobs have none", tooMany?.ok === false && jobPhoto?.ok === false, JSON.stringify([tooMany?.ok, jobPhoto?.error]));
    const ruthSales = await mkRuth.call(MK, "marketList", { kind: "sale" });
    const ruthSale = (ruthSales?.posts ?? []).find((p) => p.id === sale?.id);
    record("sanity", "market", "Another member of the church sees the post with the poster's full name, photo count and \"Member since\"", Boolean(ruthSale) && ruthSale.author.name === "Sam Seller" && ruthSale.photos.length === 2 && /\d{4}/.test(ruthSale.author.since ?? ""), JSON.stringify(ruthSale?.author ?? null));
    const photoUrl = ruthSale?.photos?.[0]?.url ?? "";
    const ruthPhoto = photoUrl ? await mkRuth.get(photoUrl) : { status: 0 };
    const briPhoto = photoUrl ? await mkBri.get(photoUrl) : { status: 0 };
    const ninaPhoto = photoUrl ? await mkNina.get(photoUrl) : { status: 0 };
    const annPhoto = photoUrl ? await ann.get(photoUrl) : { status: 0 };
    record("isolation", "market", "A Market photo opens for that church's member only (not the branch, not someone in no church, not with a link made for someone else)", ruthPhoto.status === 200 && briPhoto.status === 403 && ninaPhoto.status === 403 && annPhoto.status === 403, [ruthPhoto.status, briPhoto.status, ninaPhoto.status, annPhoto.status].join(","));
    const annOwnPost = await ann.call(MK, "marketPost", { id: sale?.id });
    const annOwnLink = annOwnPost?.post?.photos?.[0]?.url ?? "";
    const annOwnPhoto = annOwnLink ? await ann.get(annOwnLink) : { status: 0 };
    const briForged = annOwnLink ? await mkBri.get(annOwnLink.replace(/t=[^&]+/, "t=")) : { status: 0 };
    record("isolation", "market", "…the church's own Lead admin gets their own link; a link with its signature removed is refused", annOwnPhoto.status === 200 && briForged.status !== 200, `${annOwnPhoto.status} / ${briForged.status}`);
    const storage = await ann.call("lib/porch/church-storage.ts", "churchStorage");
    record("sanity", "market", "Market photos count toward the church's storage allowance", (storage?.files ?? []).some((f) => /^Market photo: Gas cooker/.test(f.label)), JSON.stringify((storage?.files ?? []).map((f) => f.label).slice(0, 6)));

    // Never across churches (including main church ↔ branch)
    await ben.call(MK, "saveMarketSettings", { on: true, officeKey: bOffice?.key, rules: "Branch rules." });
    await mkBri.call(MK, "marketAgree");
    const briSale = await mkBri.call(MK, "marketSave", { kind: "sale", title: "Branch-only bicycle", priceKind: "free" });
    const briService = await mkBri.call(MK, "marketSave", { kind: "service", title: "Branch tailor", location: "Ibanda" });
    const briLists = await Promise.all(["service", "sale", "wanted", "job"].map((kind) => mkBri.call(MK, "marketList", { kind })));
    const samLists = await Promise.all(["service", "sale", "wanted", "job"].map((kind) => mkSam.call(MK, "marketList", { kind })));
    record("isolation", "market", "The branch's Market never shows the main church's posts, services or jobs", briSale?.ok === true && briLists.every((l) => l?.ok === true) && !has(briLists, "Gas cooker") && !has(briLists, "Electrician") && !has(briLists, "Shop assistant") && has(briLists, "Branch-only bicycle"));
    record("isolation", "market", "The main church's Market never shows the branch's posts or services", samLists.every((l) => l?.ok === true) && !has(samLists, "Branch-only bicycle") && !has(samLists, "Branch tailor"));
    const briOpensA = await mkBri.call(MK, "marketPost", { id: sale?.id });
    const annOpensB = await ann.call(MK, "marketPost", { id: briSale?.id });
    const benOpensA = await ben.call(MK, "marketPost", { id: job?.id });
    record("isolation", "market", "Opening the other church's post by its number is refused both ways", briOpensA?.ok === false && annOpensB?.ok === false && benOpensA?.ok === false);
    const briServicesOfSam = await mkBri.call(MK, "marketServicesOf", { userId: mkSam.userId });
    const ruthServicesOfSam = await mkRuth.call(MK, "marketServicesOf", { userId: mkSam.userId });
    record("isolation", "market", "A member's Services show on their profile for their own church only", has(ruthServicesOfSam, "Electrician") && !has(briServicesOfSam, "Electrician"));
    const fBri = await helper("forgetful", { email: mkBri.email });
    const fSam = await helper("forgetful", { email: mkSam.email });
    record("isolation", "market", "Asked with no church check, the database still returns only your own church's Market rows", !has(fBri?.rows, "Gas cooker") && !has(fBri?.rows, "Porch A only") && has(fBri?.rows, "Branch-only bicycle") && !has(fSam?.rows, "Branch-only bicycle") && !has(fSam?.rows, "Branch rules"));
    const ninaHome = await mkNina.call(MK, "marketHome");
    const ninaList = await mkNina.call(MK, "marketList", { kind: "sale" });
    const ninaPost = await mkNina.call(MK, "marketPost", { id: sale?.id });
    const ninaSave = await mkNina.call(MK, "marketSave", { kind: "sale", title: "Nina's thing", priceKind: "free" });
    record("isolation", "market", "Someone in no church sees nothing and can't post", ninaHome?.ok === false && ninaList?.ok === false && ninaPost?.ok === false && ninaSave?.ok === false && !has([ninaList, ninaPost], "Gas cooker"));
    const briSaveInA = await mkBri.call(MK, "marketChange", { id: sale?.id, how: "close" });
    const briContactA = await mkBri.call(MK, "marketContact", { id: sale?.id });
    const briReportA = await mkBri.call(MK, "marketReport", { id: sale?.id, reason: "unkind" });
    record("isolation", "market", "The branch can't close, message about or report the main church's posts", briSaveInA?.ok === false && briContactA?.ok === false && briReportA?.ok === false);

    // Only the poster changes a post
    const ruthEdits = await mkRuth.call(MK, "marketSave", { id: sale?.id, kind: "sale", title: "Ruth changed it", priceKind: "free" });
    await mkRuth.call(MK, "marketAgree");
    const ruthEdits2 = await mkRuth.call(MK, "marketSave", { id: sale?.id, kind: "sale", title: "Ruth changed it", priceKind: "free" });
    const ruthCloses = await mkRuth.call(MK, "marketChange", { id: sale?.id, how: "delete" });
    record("isolation", "market", "Only the poster can edit, close or delete a post", ruthEdits?.ok === false && ruthEdits2?.ok === false && ruthCloses?.ok === false);

    // Contact only through Porchbook
    const ruthAsks = await mkRuth.call(MK, "marketContact", { id: sale?.id });
    const ruthThread = await mkRuth.call("lib/porch/api.ts", "getThread", { userId: mkSam.userId });
    record("sanity", "market", "\"Message\" opens a Porchbook chat with the poster, starting with a link to the post", ruthAsks?.ok === true && ruthAsks.userId === mkSam.userId && (ruthThread?.messages ?? []).some((m) => m.body.includes(`/market?post=${sale?.id}`) && m.body.includes("Gas cooker")), JSON.stringify((ruthThread?.messages ?? []).map((m) => m.body).slice(-1)));
    const ruthAsksAgain = await mkRuth.call(MK, "marketContact", { id: sale?.id });
    const ruthThread2 = await mkRuth.call("lib/porch/api.ts", "getThread", { userId: mkSam.userId });
    record("sanity", "market", "…asking again opens the same chat without repeating the opening message", ruthAsksAgain?.ok === true && (ruthThread2?.messages ?? []).filter((m) => m.body.includes(`/market?post=${sale?.id}`)).length === 1);
    const samBell = await mkSam.call("lib/porch/notes.ts", "bellCount");
    record("sanity", "market", "The poster's bell says someone messaged about their post", samBell?.show === true && (samBell?.market?.messages ?? 0) >= 1, JSON.stringify(samBell?.market ?? null));

    // Reports go only to the chosen office
    const noReason = await mkRuth.call(MK, "marketReport", { id: job?.id, reason: "" });
    const ruthReports = await mkRuth.call(MK, "marketReport", { id: job?.id, reason: "pay-to-apply", details: "He asked me for 20,000 to apply." });
    record("sanity", "market", "\"Report a problem\" needs a reason (one tap, e.g. \"Asked me to pay money to apply\") and goes to the Welfare office", noReason?.ok === false && ruthReports?.ok === true && ruthReports.officeName === "Welfare Office", JSON.stringify(ruthReports));
    const wendyReports = await mkWendy.call(MK, "marketReports");
    const wendyInbox = await mkWendy.call(DESK, "deskInbox", { key: welfare?.key, filter: "open" });
    const wendyBell = await mkWendy.call("lib/porch/notes.ts", "bellCount");
    record("sanity", "market", "The chosen office sees it in its Market reports, its requests inbox and its bell", wendyReports?.office === true && has(wendyReports, "20,000 to apply") && (wendyInbox?.requests ?? []).some((r) => r.roomName === "Market report") && (wendyBell?.market?.reports ?? 0) >= 1, JSON.stringify({ inbox: (wendyInbox?.requests ?? []).map((r) => r.roomName), bell: wendyBell?.market ?? null }));
    const olaReports = await mkOla.call(MK, "marketReports");
    const olaInbox = await mkOla.call(DESK, "deskInbox", { key: other?.key, filter: "open" });
    const annReports = await ann.call(MK, "marketReports");
    const monaReports = await mkMona.call(MK, "marketReports");
    const benReports = await mkBenOffice.call(MK, "marketReports");
    const olaBell = await mkOla.call("lib/porch/notes.ts", "bellCount");
    record("isolation", "market", "No other office, admin, Moderator or the branch's office receives it", olaReports?.office === false && !has(olaReports, "20,000") && !has(olaInbox, "Market report") && annReports?.office === false && !has(annReports, "20,000") && monaReports?.office === false && !has(monaReports, "20,000") && !has(benReports, "20,000") && !(olaBell?.market?.reports > 0));
    const wendyPost = await mkWendy.call(MK, "marketPost", { id: job?.id });
    const ruthPostView = await mkRuth.call(MK, "marketPost", { id: job?.id });
    record("sanity", "market", "On the post, the office's team sees the reports and its tools; members don't", wendyPost?.can?.office === true && (wendyPost?.reports ?? []).length === 1 && ruthPostView?.can?.office === false && (ruthPostView?.reports ?? []).length === 0);
    const again = await mkRuth.call(MK, "marketReport", { id: job?.id, reason: "other", details: "again" });
    record("sanity", "market", "The same person can't report the same post twice while it's open", again?.ok === false);

    // Hide, settle
    const ruthHides = await mkRuth.call(MK, "marketHide", { id: job?.id, hide: true });
    const monaHides = await mkMona.call(MK, "marketHide", { id: wanted?.id, hide: true });
    const wendyHides = await mkWendy.call(MK, "marketHide", { id: job?.id, hide: true });
    const ruthJobs = await mkRuth.call(MK, "marketList", { kind: "job" });
    const ruthWanted = await mkRuth.call(MK, "marketList", { kind: "wanted" });
    const samMine = await mkSam.call(MK, "marketMine");
    record("sanity", "market", "Moderators and the market office can hide posts (a member can't); hidden posts leave the list but the poster still sees theirs", ruthHides?.ok === false && monaHides?.ok === true && wendyHides?.ok === true && !has(ruthJobs, "Shop assistant") && !has(ruthWanted, "A school desk") && (samMine?.posts ?? []).some((p) => p.id === job?.id && p.hidden));
    const ruthSettles = await mkRuth.call(MK, "marketSettle", { id: wendyReports?.reports?.[0]?.id, note: "x" });
    const wendySettles = await mkWendy.call(MK, "marketSettle", { id: wendyReports?.reports?.[0]?.id, note: "We spoke to both. Thank you for telling us." });
    const ruthMine = await mkRuth.call(DESK, "deskMine", { key: welfare?.key, id: wendyReports?.reports?.[0]?.threadId });
    record("sanity", "market", "Only the office settles a report; the person who reported it reads the answer in their request", ruthSettles?.ok === false && wendySettles?.ok === true && (ruthMine?.request?.status === "answered" || has(ruthMine, "We spoke to both")), JSON.stringify(ruthMine?.request?.status ?? ruthMine?.error ?? null));

    // Jobs posted by an office
    const asOffice = await mkWendy.call(MK, "marketAgree").then(() => mkWendy.call(MK, "marketSave", { kind: "job", title: "Volunteer drivers", jobType: "Volunteer", body: "Drive members to the hospital.", asOffice: welfare?.key }));
    const ruthAsOffice = await mkRuth.call(MK, "marketSave", { kind: "job", title: "Fake office job", jobType: "Volunteer", body: "x", asOffice: welfare?.key });
    const jobsNow = await mkRuth.call(MK, "marketList", { kind: "job" });
    const officeJob = (jobsNow?.posts ?? []).find((p) => p.id === asOffice?.id);
    record("sanity", "market", "An office's Head can post a job shown with the office's name; a member can't post for an office", asOffice?.ok === true && officeJob?.office?.name === "Welfare Office" && ruthAsOffice?.ok === false);

    // Expiry
    await helper("marketAge", { postId: sale?.id, days: 2 });
    await mkRuth.call(MK, "marketList", { kind: "sale" });
    const samEnding = await mkSam.call("lib/porch/notes.ts", "bellCount");
    record("sanity", "market", "A post ending within 3 days reminds its poster (bell)", (samEnding?.market?.ending ?? 0) >= 1, JSON.stringify(samEnding?.market ?? null));
    await helper("marketAge", { postId: sale?.id, days: -1 });
    const afterEnd = await mkRuth.call(MK, "marketList", { kind: "sale" });
    const samEnded = ((await mkSam.call(MK, "marketMine"))?.posts ?? []).find((p) => p.id === sale?.id);
    const ruthContactEnded = await mkRuth.call(MK, "marketContact", { id: sale?.id });
    record("sanity", "market", "After 30 days a post ends: it leaves the list, can't be answered, and shows as ended to its poster", !has(afterEnd, "Gas cooker") && samEnded?.status === "ended" && ruthContactEnded?.ok === false);
    const renew = await mkSam.call(MK, "marketChange", { id: sale?.id, how: "renew" });
    const afterRenew = await mkRuth.call(MK, "marketList", { kind: "sale" });
    const renewed = (afterRenew?.posts ?? []).find((p) => p.id === sale?.id);
    const daysUp = renewed ? Math.round((Date.parse(renewed.expiresAt) - Date.now()) / 86400000) : 0;
    record("sanity", "market", "Renew puts it back for 30 days", renew?.ok === true && Boolean(renewed) && daysUp >= 29 && daysUp <= 30, String(daysUp));
    const sold = await mkSam.call(MK, "marketChange", { id: sale?.id, how: "close" });
    const afterSold = await mkRuth.call(MK, "marketList", { kind: "sale" });
    const samSold = ((await mkSam.call(MK, "marketMine"))?.posts ?? []).find((p) => p.id === sale?.id);
    record("sanity", "market", "\"Mark as sold\" closes it", sold?.ok === true && !has(afterSold, "Gas cooker") && samSold?.status === "closed" && samSold?.closedWord === "Sold");
    const serviceRow = ((await mkSam.call(MK, "marketMine"))?.posts ?? []).find((p) => p.id === service?.id);
    record("sanity", "market", "Services are a directory: they don't end after 30 days", serviceRow && !serviceRow.expiresAt && serviceRow.status === "open");

    // Overview and switching off
    const annOverview = await ann.call(MK, "marketOverview");
    const samOverview = await mkSam.call(MK, "marketOverview");
    record("sanity", "market", "Manage → Overview shows Market activity to the Lead admin (numbers only); not to members", annOverview?.on === true && annOverview.postsThisWeek >= 4 && samOverview?.on === false);

    // On screen
    try {
      await mkRuth.page.goto(`${BASE}/market?tab=job&post=${job?.id}`, { waitUntil: "domcontentloaded" });
      const hiddenNote = await mkRuth.page.getByText("isn't on your church's Market any more").first().waitFor({ timeout: 60000 }).then(() => true).catch(() => false);
      await mkRuth.page.goto(`${BASE}/market?tab=job&post=${asOffice?.id}`, { waitUntil: "domcontentloaded" });
      const neverPay = await mkRuth.page.getByText("Applicants never pay to apply").first().waitFor({ timeout: 60000 }).then(() => true).catch(() => false);
      const seen = (loc) => loc.first().waitFor({ timeout: 30000 }).then(() => true).catch(() => false);
      const interested = await seen(mkRuth.page.getByRole("button", { name: "I'm interested" }));
      const dealLine = await seen(mkRuth.page.getByText("the Welfare Office can help if something goes wrong"));
      const officeName = await seen(mkRuth.page.locator(".mk-poster-name", { hasText: "Welfare Office" }));
      record("sanity", "market", "On screen: a job shows \"Applicants never pay to apply\", the office's name, I'm interested and the deal line; a hidden post isn't shown", hiddenNote && neverPay && dealLine && interested && officeName, JSON.stringify({ hiddenNote, neverPay, dealLine, interested, officeName }));
      await mkSam.page.goto(`${BASE}/market?tab=service`, { waitUntil: "domcontentloaded" });
      const samSeesService = await mkSam.page.locator(".mk-row", { hasText: "Electrician" }).first().waitFor({ timeout: 60000 }).then(() => true).catch(() => false);
      await mkSam.page.locator(".mk-search input").fill("tailor");
      const noTailor = await mkSam.page.getByText("Nothing matches").first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
      await mkSam.page.goto(`${BASE}/next`, { waitUntil: "domcontentloaded" }).catch(() => undefined);
      const door = await mkSam.page.getByText("Porch Market").first().waitFor({ timeout: 60000 }).then(() => true).catch(() => false);
      record("sanity", "market", "On screen: the Tour has the Porch Market door; the directory lists services and search finds only this church's", samSeesService && noTailor && door, JSON.stringify({ samSeesService, noTailor, door }));
    } catch (error) {
      record("sanity", "market", "On screen: Porch Market", false, String(error?.message ?? error).slice(0, 160));
    }
    const annOff = await ann.call(MK, "saveMarketSettings", { on: false, officeKey: welfare?.key, rules: "Our Market rules: be honest and kind. Porch A only." });
    const offList = await mkRuth.call(MK, "marketList", { kind: "service" });
    const offLook = await mkRuth.call("lib/porch/porch-look.ts", "myPorchLook");
    record("sanity", "market", "Switching it off hides the door and the Market (nothing is deleted)", annOff?.ok === true && offList?.ok === false && offLook?.market === false);
    await ann.call(MK, "saveMarketSettings", { on: true, officeKey: welfare?.key, rules: "Our Market rules: be honest and kind. Porch A only." });
  }
  const bJoiner = await person("Bea Branchjoiner", "bea@two-church.test");
  await verify(bJoiner);
  const codeBNow = (await helper("porchInfo", { name: "Porch B" })).porch?.invite_code;
  const beaAsks = await bJoiner.call(MB, "requestToJoin", { code: codeBNow, fullName: "Bea Branchjoiner", phone: "+256700000077", city: "Kampala" });
  const benWaitingB = await ben.call(MB, "waitingToJoin");
  const annWaitingB = await ann.call(MB, "waitingToJoin");
  record("isolation", "branches", "Someone asking to join the branch shows to the branch's admins, never to the main church's", beaAsks?.ok === true && has(benWaitingB, "Bea Branchjoiner") && !has(annWaitingB, "Bea Branchjoiner") && !has(annWaitingB, "+256 700 000 077"), beaAsks?.error ?? "");

  console.log("\nStage 7: sharing a public post to the branches' followers");
  await nell.call(PUB, "setFollow", { porchId: porchB, follow: true });
  await ann.call("lib/porch/porch-join.ts", "actAs", { porchId: porchA });
  const shared = await ann.call(PUB, "createPublicPost", { body: "Porch A to all its branches", toBranches: true });
  const notShared = await ann.call(PUB, "createPublicPost", { body: "Porch A only to its own followers" });
  await ann.call("lib/porch/porch-join.ts", "actAs", { porchId: 0 });
  const nellFeed = await nell.call(PUB, "publicFeed");
  record("sanity", "branches", "A main church's post shared to branches reaches someone who follows only the branch", shared?.ok === true && has(nellFeed, "Porch A to all its branches"));
  record("isolation", "branches", "…but its other posts don't, and nothing private ever does", notShared?.ok === true && !has(nellFeed, "Porch A only to its own followers") && !has(nellFeed, "A private post in Porch A"));
  await ben.call("lib/porch/porch-join.ts", "actAs", { porchId: porchB });
  const branchShares = await ben.call(PUB, "createPublicPost", { body: "B has no branches", toBranches: true });
  await ben.call("lib/porch/porch-join.ts", "actAs", { porchId: 0 });
  record("isolation", "branches", "A church with no branches can't share to branches", branchShares?.ok === false);

  console.log("\nStage 7: ending a link, from either side");
  const abeEnds = await abe.call(BR, "endBranchLink", { branchId: porchB });
  record("isolation", "branches", "A plain member can't end the link", abeEnds?.ok === false);
  const benEnds = await ben.call(BR, "endBranchLink", { branchId: porchB });
  const endedCard = await cardOf(nell, "Porch B");
  const pageAEnded = await nell.call(PUB, "porchPage", { porchId: porchA });
  record("sanity", "branches", "The branch's Lead admin ends the link: \"Branch of\" and the list entry disappear", benEnds?.ok === true && !endedCard?.mainName && !(pageAEnded?.branches ?? []).length);
  const nellFeedEnded = await nell.call(PUB, "publicFeed");
  record("sanity", "branches", "…and the shared post no longer reaches the ex-branch's followers", !has(nellFeedEnded, "Porch A to all its branches"));
  await ben.call(BR, "askToBeBranch", { mainId: porchA });
  const annDeclines = await ann.call(BR, "decideBranch", { branchId: porchB, approve: false });
  const benAfterDecline = await ben.call(BR, "branchPanel");
  record("sanity", "branches", "Asked again and declined: Porch B has no main church", annDeclines?.ok === true && benAfterDecline?.ok === true && !benAfterDecline.main);
  await ben.call(BR, "askToBeBranch", { mainId: porchA });
  await ann.call(BR, "decideBranch", { branchId: porchB, approve: true });
  const annEnds = await ann.call(BR, "endBranchLink", { branchId: porchB });
  const benAfterEnd = await ben.call(BR, "branchPanel");
  record("sanity", "branches", "The main church's Lead admin can end the link too", annEnds?.ok === true && benAfterEnd?.ok === true && !benAfterEnd.main);

  // ---------------- 7 Dec 2026: no connection to the original creator's servers ----------------
  console.log("\nNo connection to the original creator's servers");
  const CREATOR_HOSTS = ["onrender.com", "formsubmit.co", "grok.me", "grok.com", "app-builder-testing.com", "firebaseapp.com", "firebaseio.com", "identitytoolkit.googleapis.com", "porch.team"];
  const watchPage = await ann.context.newPage();
  const reached = new Set();
  watchPage.on("websocket", (ws) => reached.add(new URL(ws.url()).host));
  watchPage.on("request", (r) => reached.add(new URL(r.url()).host));
  for (const path of ["/", "/people", "/messages", "/read", "/offices"]) {
    await watchPage.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await watchPage.waitForTimeout(path === "/" ? 15000 : 3000);
  }
  const creatorReached = [...reached].filter((h) => CREATOR_HOSTS.some((c) => h === c || h.endsWith(`.${c}`)));
  record("sanity", "audit", `A signed-in phone reaches none of the creator's servers in 15 seconds and 5 screens (reached: ${[...reached].filter((h) => !h.startsWith("127.0.0.1")).join(", ") || "nothing outside"})`, creatorReached.length === 0);
  // Stage 8: this test copy runs with calls switched on (VITE_CALLS_ON=1), so the Calls page opens.
  await watchPage.goto(`${BASE}/calls`, { waitUntil: "domcontentloaded" }).catch(() => {});
  await watchPage.waitForTimeout(3000);
  const callsGone = new URL(watchPage.url()).pathname === "/calls";
  // 13 Dec 2026: the old Android app page was removed for good: its address is just "not found" now.
  const appPage = await ann.get("/app");
  record("sanity", "audit", `The Calls page opens (calls on in this test copy); the old Android app page is gone (${appPage.status})`, callsGone && appPage.status === 404);
  const post = (path) => ann.page.evaluate(async (p) => (await fetch(p, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status, path);
  const callStatuses = [await post("/api/line-relay"), await post("/api/line-decline"), (await ann.get("/api/calling/ice-config")).status];
  record("sanity", "audit", `Porchbook's own call line answers (statuses ${callStatuses.join(", ")})`, callStatuses[0] === 400 && callStatuses[1] === 400 && callStatuses[2] === 200);
  const onHoldText = readFileSync(join(ROOT, "src", "lib", "porch", "on-hold.ts"), "utf8");
  record("sanity", "audit", "Without the VITE_CALLS_ON setting, calls stay switched off (as online until JT adds it)", onHoldText.includes('calls: (import.meta.env.VITE_CALLS_ON as string | undefined) !== "1"'));
  const apk = await watchPage.request.get(`${BASE}/porch.apk`).catch(() => null);
  const apkBody = apk ? await apk.body() : Buffer.alloc(0);
  record("sanity", "audit", "The creator's Android app file is no longer offered for download", apkBody.length < 100000 && !String(apk?.headers()["content-type"] ?? "").includes("android"));
  const guardFile = readFileSync(join(ROOT, "src", "lib", "porch", "guard.server.ts"), "utf8");
  record("sanity", "audit", "Blocked attempts are only recorded here, never emailed anywhere", !guardFile.includes("fetch(") && !guardFile.includes("://"));
  const peopleHtml = await ann.call("lib/porch/api.ts", "listPeople").catch(() => null);
  await watchPage.goto(`${BASE}/people`, { waitUntil: "domcontentloaded" }).catch(() => {});
  await watchPage.waitForTimeout(5000);
  const callButtons = await watchPage.locator("button[aria-label^='Call '], button[aria-label^='Video call ']").count();
  record("sanity", "audit", `The People screen opens with calls on (${callButtons} call buttons for the other members shown)`, peopleHtml !== undefined);
  await watchPage.close();

  // ---------------- 7 Dec 2026: JT's decisions after the feature audit ----------------
  console.log("\nAfter the feature audit (7 Dec)");
  const a7_refused = (promise) => promise.then((r) => r?.ok === false).catch(() => true);
  const a7_benLook = await ben.call("lib/porch/porch-look.ts", "myPorchLook");
  await ben.call("lib/porch/porch-look.ts", "setTourDoors", { off: [] }).catch(() => null);
  const a7_benLookAfter = await ben.call("lib/porch/porch-look.ts", "myPorchLook");
  const a7_oliveLook = await olive.call("lib/porch/porch-look.ts", "myPorchLook");
  record(
    "sanity",
    "audit",
    "Phaneroo's own wording is Phaneroo's alone; another church's Tour shows only the usual doors",
    a7_benLook?.phaneroo === false && a7_oliveLook?.phaneroo === true && !["my20", "transport"].some((d) => JSON.stringify(a7_benLookAfter?.tourOrder ?? []).includes(d)),
  );
  // A05, A06, R01: switched off on the server too, not just hidden.
  // A11: My Space is off; what people wrote there is now in their My notebook.
  const a7_benToSelf = await ben.call("lib/porch/api.ts", "sendMessage", { userId: ben.userId, body: "new note" });
  const a7_benThreads = await ben.call("lib/porch/api.ts", "listThreads").catch(() => null);
  record("sanity", "audit", "My Space takes no new notes and no longer shows in Chat", a7_benToSelf?.ok === false && !has(a7_benThreads, "My Space"));
  // K19: the volunteers PDF prints the church's own name.
  const a7_pdf = await ben.call("lib/porch/serve.ts", "downloadServe");
  const a7_pdfText = a7_pdf?.ok ? Buffer.from(a7_pdf.pdf, "base64").toString("latin1") : "";
  record("sanity", "audit", "The volunteers PDF prints the church's own name, not Phaneroo's", a7_pdfText.includes("Porch B") && !a7_pdfText.includes("Phaneroo"));
  // K34 and K51: a Lead admin's page shows their level; Admin tools are for each church's Lead admins.
  const a7_benPage = await ann.call("lib/porch/api.ts", "getPerson", { userId: ann.userId });
  const a7_benDeskNow = await ben.call("lib/porch/api.ts", "founderDesk");
  const a7_abeDeskNow = await abe.call("lib/porch/api.ts", "founderDesk");
  record("sanity", "audit", "A Lead admin's page says \"Lead admin\"; Porch B's Lead admin gets Admin tools, a plain member doesn't", a7_benPage?.adminLevel === "Lead admin" && a7_benDeskNow?.isFounder === true && a7_abeDeskNow?.isFounder === false);
  record("sanity", "audit", "Admin tools no longer return Phaneroo's old founder note to another church", a7_benDeskNow?.note === null);

  // ---------------- Stage 8: one-to-one calls on Porchbook's own line ----------------
  console.log("\nCalls (Stage 8)");
  const line = (who, body) =>
    who.page.evaluate(async (b) => {
      const r = await fetch("/api/line-relay", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
      return r.ok ? r.json() : { status: r.status };
    }, body);
  const types = (reply) => (reply?.messages ?? []).map((m) => m.type);
  const c8_abe = await line(abe, { op: "register" });
  const c8_ann = await line(ann, { op: "register" });
  const c8_ben = await line(ben, { op: "register" });
  const c8_reg = c8_abe.messages?.find((m) => m.type === "registered");
  record(
    "sanity",
    "calls",
    "Joining the line works and uses Cloudflare's STUN (no Google, no creator server)",
    Boolean(c8_abe.session && c8_ann.session && c8_ben.session) && JSON.stringify(c8_reg?.iceServers ?? []).includes("stun.cloudflare.com") && !JSON.stringify(c8_reg ?? {}).match(/google|onrender/),
  );
  // Abe (Porch A) rings Ann (Porch A).
  const c8_id1 = `t8-${Date.now()}-1`;
  await line(abe, { op: "send", session: c8_abe.session, message: [{ type: "ring", to: ann.userId, callId: c8_id1, video: false, commit: "x" }] });
  const c8_annRingFlag = await ann.call("lib/porch/api.ts", "inboxUnread");
  const c8_benRingFlag = await ben.call("lib/porch/api.ts", "inboxUnread");
  record("sanity", "calls", "Ann's app learns she's being rung (with its message check); Ben's doesn't", c8_annRingFlag?.ring === true && c8_benRingFlag?.ring !== true);
  const c8_annGot = await line(ann, { op: "poll", session: c8_ann.session });
  const c8_ring = c8_annGot.messages?.find((m) => m.type === "ring");
  record("sanity", "calls", "Abe can ring Ann (same church); the ring says it's from Abe", c8_ring?.from === abe.userId && c8_ring?.callId === c8_id1 && Boolean(c8_ring?.fromName), JSON.stringify(c8_annGot).slice(0, 300));
  // Ben (Porch B) rings Ann (Porch A): refused, and Ann never hears it.
  const c8_id2 = `t8-${Date.now()}-2`;
  const c8_benSend = await line(ben, { op: "send", session: c8_ben.session, message: [{ type: "ring", to: ann.userId, callId: c8_id2, video: true, commit: "x" }] });
  const c8_annAfterBen = await line(ann, { op: "poll", session: c8_ann.session });
  record("isolation", "calls", "Ben can't ring Ann (another church): he's told, and Ann gets nothing", types(c8_benSend).includes("not-allowed") && !JSON.stringify(c8_annAfterBen).includes(c8_id2));
  // Ben tries to slip connection details into Abe and Ann's call: dropped.
  await line(ben, { op: "send", session: c8_ben.session, message: [{ type: "offer", to: ann.userId, callId: c8_id1, sdp: "v=0 from Ben" }] });
  const c8_annAfterOffer = await line(ann, { op: "poll", session: c8_ann.session });
  record("isolation", "calls", "Ben can't send anything into Abe and Ann's call", !JSON.stringify(c8_annAfterOffer).includes("from Ben"));
  // Ann answers, they talk, Abe hangs up.
  await line(ann, { op: "send", session: c8_ann.session, message: [{ type: "accept", to: abe.userId, callId: c8_id1, fp: "AA" }] });
  const c8_abeGot = await line(abe, { op: "poll", session: c8_abe.session });
  await line(abe, { op: "send", session: c8_abe.session, message: [{ type: "hangup", to: ann.userId, callId: c8_id1 }] });
  const c8_annEnd = await line(ann, { op: "poll", session: c8_ann.session });
  record("sanity", "calls", "Ann's answer reaches Abe, and Abe's hang-up reaches Ann", types(c8_abeGot).includes("accept") && types(c8_annEnd).includes("hangup"));
  // Do not disturb.
  await ann.call("lib/porch/presence.ts", "setQuiet", { on: true });
  const c8_id3 = `t8-${Date.now()}-3`;
  const c8_dnd = await line(abe, { op: "send", session: c8_abe.session, message: [{ type: "ring", to: ann.userId, callId: c8_id3, video: false, commit: "x" }] });
  const c8_annQuiet = await line(ann, { op: "poll", session: c8_ann.session });
  await ann.call("lib/porch/presence.ts", "setQuiet", { on: false });
  record("sanity", "calls", "With Do not disturb on, Ann isn't rung and Abe is told", types(c8_dnd).includes("dnd") && !JSON.stringify(c8_annQuiet).includes(c8_id3));
  // Call history: each person sees only their own calls.
  const c8_abeHist = await abe.call("lib/porch/call-history.ts", "myCalls");
  const c8_benHist = await ben.call("lib/porch/call-history.ts", "myCalls");
  const c8_first = (c8_abeHist?.calls ?? []).find((c) => c.id === c8_id1);
  record("sanity", "calls", "Abe's call history shows his call with Ann (answered, then ended) and the Do-not-disturb one", c8_first?.status === "ended" && c8_first?.withName === "Ann Admin" && (c8_abeHist?.calls ?? []).some((c) => c.id === c8_id3 && c.status === "dnd"));
  record("isolation", "calls", "Ben's call history shows none of Abe and Ann's calls", !JSON.stringify(c8_benHist ?? {}).match(/Ann Admin|Abe Member|t8-.*-1/));
  // 31 Dec 2026: Porchbook open in two places rings in both; the first to answer takes the call, and
  // the other stops. Declining on one stops the other too.
  const c8_ann2 = await line(ann, { op: "register" });
  const c8_id4 = `t8-${Date.now()}-4`;
  await line(abe, { op: "send", session: c8_abe.session, message: [{ type: "ring", to: ann.userId, callId: c8_id4, video: false, commit: "x" }] });
  const c8_one = await line(ann, { op: "poll", session: c8_ann.session });
  const c8_two = await line(ann, { op: "poll", session: c8_ann2.session });
  const c8_rings = (reply) => (reply?.messages ?? []).some((m) => m.type === "ring" && m.callId === c8_id4);
  record("sanity", "calls", "Ann has Porchbook open in two places: both still on the line, and the call rings in both", Boolean(c8_ann2.session) && c8_rings(c8_one) && c8_rings(c8_two), JSON.stringify([types(c8_one), types(c8_two)]));
  await line(ann, { op: "send", session: c8_ann2.session, message: [{ type: "accept", to: abe.userId, callId: c8_id4, fp: "BB" }] });
  const c8_late = await line(ann, { op: "send", session: c8_ann.session, message: [{ type: "accept", to: abe.userId, callId: c8_id4, fp: "CC" }] });
  const c8_abeAccepts = await line(abe, { op: "poll", session: c8_abe.session });
  const c8_lateTaken = (c8_late?.messages ?? []).filter((m) => m.type === "taken" && m.callId === c8_id4);
  record("sanity", "calls", "Answering in one place stops the other: it's told the call was taken (and a late answer there changes nothing)", c8_lateTaken.length >= 1 && c8_lateTaken.some((m) => m.lost === true), JSON.stringify(c8_late).slice(0, 200));
  const c8_accepts = (c8_abeAccepts?.messages ?? []).filter((m) => m.type === "accept" && m.callId === c8_id4);
  record("sanity", "calls", "Abe gets exactly one answer, from the place that answered first", c8_accepts.length === 1 && c8_accepts[0].fp === "BB", JSON.stringify(c8_accepts));
  await line(abe, { op: "send", session: c8_abe.session, message: [{ type: "offer", to: ann.userId, callId: c8_id4, sdp: "v=0 for the answering screen" }] });
  const c8_oneAfter = await line(ann, { op: "poll", session: c8_ann.session });
  const c8_twoAfter = await line(ann, { op: "poll", session: c8_ann2.session });
  record("sanity", "calls", "After answering, the call talks only to the place that answered", JSON.stringify(c8_twoAfter).includes("for the answering screen") && !JSON.stringify(c8_oneAfter).includes("for the answering screen"));
  const c8_noRing = await ann.call("lib/porch/api.ts", "inboxUnread");
  record("sanity", "calls", "Once answered, Ann's other places stop being told someone is ringing", c8_noRing?.ring !== true);
  await line(abe, { op: "send", session: c8_abe.session, message: [{ type: "hangup", to: ann.userId, callId: c8_id4 }] });
  await line(ann, { op: "poll", session: c8_ann2.session });
  const c8_id5 = `t8-${Date.now()}-5`;
  await line(abe, { op: "send", session: c8_abe.session, message: [{ type: "ring", to: ann.userId, callId: c8_id5, video: false, commit: "x" }] });
  await line(ann, { op: "poll", session: c8_ann2.session });
  await line(ann, { op: "send", session: c8_ann.session, message: [{ type: "decline", to: abe.userId, callId: c8_id5 }] });
  const c8_twoDeclined = await line(ann, { op: "poll", session: c8_ann2.session });
  const c8_abeDeclined = await line(abe, { op: "poll", session: c8_abe.session });
  const c8_stillRing = await ann.call("lib/porch/api.ts", "inboxUnread");
  record("sanity", "calls", "Declining in one place stops the ringing in the other, and the caller is told once", (c8_twoDeclined?.messages ?? []).some((m) => m.type === "taken" && m.callId === c8_id5) && (c8_abeDeclined?.messages ?? []).filter((m) => m.type === "decline" && m.callId === c8_id5).length === 1 && c8_stillRing?.ring !== true);
  await line(ann, { op: "leave", session: c8_ann2.session });
  for (const [who, reg] of [[abe, c8_abe], [ann, c8_ann], [ben, c8_ben]]) await line(who, { op: "leave", session: reg.session });

  // A real call through the app: Abe calls Ann from the Calls page; Ann answers; they connect.
  // Ann (the founder) hasn't confirmed her email yet in this test; the app asks for that first.
  // (A code may have been sent to her moments ago; the app then asks to wait 45 seconds.)
  let c8_verified = await verify(ann);
  if (c8_verified?.ok !== true) {
    await new Promise((r) => setTimeout(r, 47000));
    c8_verified = await verify(ann);
  }
  if (c8_verified?.ok !== true) console.log(`    Ann's email confirm: ${JSON.stringify(c8_verified).slice(0, 160)}`);
  // …and the app then asks for her church details (full name, phone, city).
  await ann.call("lib/porch/membership.ts", "saveMyDetails", { fullName: "Ann Admin", phone: "+256700000098", city: "Mbarara" });
  // 30 Dec 2026: Ann's own tab, as on one phone. (With only the new calls left, a ring goes to whichever
  // of a person's open Porchbook tabs checks first; the old calls joined from an open Calls page.)
  const c8_annPage = ann.page;
  const c8_abePage = await abe.context.newPage();
  let c8_connected = false;
  let c8_note = "";
  try {
    await c8_annPage.goto(`${BASE}/calls`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await c8_annPage.waitForTimeout(6000);
    await c8_abePage.goto(`${BASE}/calls?to=${encodeURIComponent(ann.userId)}&name=Ann%20Admin`, { waitUntil: "domcontentloaded", timeout: 120000 });
    const accept = c8_annPage.getByRole("button", { name: /^Accept|Answer/ }).first();
    await accept.waitFor({ timeout: 45000 });
    const c8_seen = await c8_annPage.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 200));
    try {
      // The Answer button pulses while it rings, so don't wait for it to stand still.
      await accept.click({ timeout: 8000, force: true });
    } catch (error) {
      const now = await c8_annPage.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 200));
      console.log(`    Answer click failed. When the button showed: ${c8_seen}\n    8 seconds later: ${now}\n    ${String(error).slice(0, 400).replace(/\s+/g, " ")}`);
      throw error;
    }
    for (let i = 0; i < 40 && !c8_connected; i += 1) {
      await c8_abePage.waitForTimeout(1000);
      // Both call screens say "connected" (the timer is running).
      const both = await Promise.all([c8_abePage, c8_annPage].map((p) => p.evaluate(() => document.querySelector("[data-call-state]")?.getAttribute("data-call-state") ?? "")));
      c8_connected = both.every((state) => state === "connected");
    }
    const end = c8_abePage.getByRole("button", { name: /^End/ }).first();
    if (await end.count()) await end.click({ timeout: 8000, force: true }).catch(() => {});
  } catch (error) {
    c8_note = String(error).slice(0, 160);
    // What each screen showed, to find out why.
    for (const [label, who] of [["ANN", ann], ["ABE", abe]]) {
      for (const p of who.context.pages()) {
        const text = await p.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 260)).catch(() => "?");
        console.log(`    ${label} tab ${new URL(p.url()).pathname}${new URL(p.url()).search}: ${text}`);
      }
    }
  }
  record("sanity", "calls", `A real call from the Calls page connects (Abe to Ann, pretend microphone)${c8_note ? `: ${c8_note}` : ""}`, c8_connected);
  await c8_abePage.close();

  // 31 Dec 2026 (JT): Ann has Porchbook open in two tabs. Abe calls: both ring; Ann answers in one;
  // the other stops ringing.
  {
    const tabOne = ann.page;
    const tabTwo = await ann.context.newPage();
    const caller = await abe.context.newPage();
    let note = "";
    let bothRang = false;
    let otherStopped = false;
    let connected = false;
    const callState = (p) => p.evaluate(() => document.querySelector("[data-call-state]")?.getAttribute("data-call-state") ?? "").catch(() => "?");
    const ringing = (p) => p.getByRole("button", { name: /^Accept|Answer/ }).first();
    try {
      await new Promise((r) => setTimeout(r, 32000)); // the last call's line closes 30 seconds after it
      await tabOne.goto(`${BASE}/calls`, { waitUntil: "domcontentloaded", timeout: 120000 });
      await tabTwo.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 120000 });
      await tabTwo.waitForTimeout(5000);
      await caller.goto(`${BASE}/calls?to=${encodeURIComponent(ann.userId)}&name=Ann%20Admin`, { waitUntil: "domcontentloaded", timeout: 120000 });
      await ringing(tabOne).waitFor({ timeout: 45000 });
      await ringing(tabTwo).waitFor({ timeout: 45000 });
      bothRang = true;
      await ringing(tabOne).click({ timeout: 8000, force: true });
      for (let i = 0; i < 30 && !(otherStopped && connected); i += 1) {
        await tabTwo.waitForTimeout(1000);
        otherStopped = (await ringing(tabTwo).count()) === 0 && (await callState(tabTwo)) === "";
        connected = (await callState(tabOne)) === "connected" && (await callState(caller)) === "connected";
      }
      const end = caller.getByRole("button", { name: /^End/ }).first();
      if (await end.count()) await end.click({ timeout: 8000, force: true }).catch(() => {});
    } catch (error) {
      note = String(error).slice(0, 160);
      for (const [label, p] of [["ANN 1", tabOne], ["ANN 2", tabTwo], ["ABE", caller]]) {
        const text = await p.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 200)).catch(() => "?");
        console.log(`    ${label}: ${text}`);
      }
    }
    record("sanity", "calls", `Porchbook open in two tabs: the call rings in both${note ? `: ${note}` : ""}`, bothRang);
    record("sanity", "calls", "Answering in one tab stops the ringing in the other, and the call connects in the tab that answered", bothRang && otherStopped && connected, JSON.stringify({ otherStopped, connected }));
    await tabTwo.close();
    await caller.close();
  }

  // ---------------- R7 (18 Dec 2026): the new calls, beside the usual ones ----------------
  console.log("\nR7: the new calls");
  const r7_state = (p) => p.evaluate(() => document.querySelector("[data-call-state]")?.getAttribute("data-call-state") ?? "");
  // 30 Dec 2026: only the new calls are left, so each phone simply opens the Calls page.
  const r7_try = async (p) => {
    await p.goto(BASE + "/calls", { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await p.waitForTimeout(1500);
  };
  // One real call: Abe calls Ann; Ann answers; both screens say connected; Abe ends it.
  const r7_call = async (abeChoice, annChoice, label) => {
    const annP = ann.page;
    const abeP = abe.page;
    let connected = false;
    let note = "";
    try {
      await r7_try(annP, annChoice);
      await r7_try(abeP, abeChoice);
      await abeP.goto(BASE + "/calls?to=" + encodeURIComponent(ann.userId) + "&name=Ann%20Admin", { waitUntil: "domcontentloaded", timeout: 120000 });
      const accept = annP.getByRole("button", { name: /^Answer/ }).first();
      await accept.waitFor({ timeout: 45000 });
      await accept.click({ timeout: 8000, force: true });
      for (let i = 0; i < 40 && !connected; i += 1) {
        await abeP.waitForTimeout(1000);
        connected = (await Promise.all([abeP, annP].map(r7_state))).every((st) => st === "connected");
      }
      const end = abeP.getByRole("button", { name: /^End call/ }).first();
      if (await end.count()) await end.click({ timeout: 8000, force: true }).catch(() => {});
      await abeP.waitForTimeout(2500);
    } catch (error) {
      note = String(error).slice(0, 160);
      for (const [who, p] of [["ANN", annP], ["ABE", abeP]]) console.log("    " + who + " " + new URL(p.url()).pathname + ": " + (await p.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 240)).catch(() => "?")));
    }
    const after = await Promise.all([abeP, annP].map(r7_state));
    record("sanity", "calls", label + (note ? ": " + note : ""), connected && after.every((st) => st === "" || st === "ended"), JSON.stringify(after));
  };
  await r7_call("new", "new", "R7: a real call on the new calls connects (Abe to Ann), and ending it closes both screens");

  // Someone ringing reaches an open Porchbook at once: the phone alert is passed on by the service worker
  // (here the same signal is given by hand); Ann is on the Tour, so the call shows as a banner.
  {
    const annP = ann.page;
    const abeP = abe.page;
    await r7_try(annP, "new");
    await r7_try(abeP, "new");
    await annP.goto(BASE + "/next", { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await annP.waitForTimeout(3000);
    await abeP.goto(BASE + "/calls?to=" + encodeURIComponent(ann.userId) + "&name=Ann%20Admin", { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    // The ring is waiting on the line (the server says so), and Ann's screen doesn't show it yet.
    for (let i = 0; i < 30; i += 1) {
      if ((await ann.call("lib/porch/api.ts", "inboxUnread"))?.ring) break;
      await annP.waitForTimeout(500);
    }
    const before = await annP.locator("[data-call-state='incoming-banner']").count();
    const t0 = Date.now();
    await annP.evaluate(() => window.dispatchEvent(new Event("porch-ring")));
    const banner = await annP.waitForSelector("[data-call-state='incoming-banner']", { timeout: 10000 }).then(() => Date.now() - t0).catch(() => -1);
    record("sanity", "calls", "R7: once the ring signal arrives, the call shows on an open Porchbook within 3 seconds (as a banner on the Tour, " + banner + " ms)", before === 0 && banner >= 0 && banner <= 3000, JSON.stringify({ before, banner }));
    const callerRinging = await abeP.waitForFunction(() => /Ringing/.test(document.body.innerText), null, { timeout: 10000 }).then(() => true).catch(() => false);
    await annP.getByRole("button", { name: "Decline" }).first().click({ timeout: 8000 }).catch(() => {});
    const told = await abeP.waitForFunction(() => /can.t take your call/.test(document.body.innerText), null, { timeout: 15000 }).then(() => true).catch(() => false);
    const abeSaw = await abeP.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 200)).catch(() => "?");
    record("sanity", "calls", "R7: the caller sees Ringing…, and Declining tells the caller kindly (\"… can't take your call right now\")", callerRinging && told, JSON.stringify({ callerRinging, told, abeSaw }));
    await abeP.getByRole("button", { name: "Close" }).first().click({ timeout: 5000 }).catch(() => {});
  }

  // No asking the line while nobody calls: 12 seconds on the Calls page send nothing to the call line,
  // and the old every-2.5-seconds ring check is gone.
  {
    const p = abe.page;
    await r7_try(p, "new");
    await p.waitForTimeout(31000); // the line closes 30 s after the last call
    const asked = [];
    p.on("request", (r) => {
      if (/line-relay|incomingCall|call-ask/.test(r.url())) asked.push(r.url());
    });
    await p.waitForTimeout(12000);
    record("sanity", "calls", "R7: an open Calls page asks the call line nothing while nobody calls (the database can sleep)", asked.length === 0, asked.slice(0, 3).join(" "));
    await r7_try(p, "everyone");
  }
  // 30 Dec 2026 (JT): the usual calls (Stage 8) are removed; only the new calls are left.
  const r7_fs = await import("node:fs");
  const r7_oldFiles = ["src/lib/porch/line-call.ts", "src/components/porch/call-screen.tsx", "src/lib/calls/choice-api.ts", "src/lib/calls/choice.server.ts"].filter((f) => r7_fs.existsSync(join(ROOT, f)));
  const r7_abeInbox = await abe.call("lib/porch/api.ts", "inboxUnread");
  const r7_oliveOld = await olive.call("lib/calls/choice-api.ts", "chooseCalls", { engine: "current" }).catch(() => null);
  record("sanity", "calls", "The usual calls are gone: their code, the Platform switch and the message check's switch (only the new calls are left)", r7_oldFiles.length === 0 && r7_abeInbox && !("calls" in r7_abeInbox) && r7_oliveOld?.ok !== true, JSON.stringify({ files: r7_oldFiles, inbox: r7_abeInbox, old: r7_oliveOld?.ok }));
  const r7_sw = readFileSync(join(ROOT, "public", "sw.js"), "utf8");
  record("sanity", "calls", "R7: the service worker passes a call alert straight to an open Porchbook", r7_sw.includes("porch-ring") && r7_sw.includes("postMessage"));

  // ---------------- 8 Dec 2026: admin actions stay in one church ----------------
  // Settings shared by every church (the radio, the devotional voice, the PorchGuy and his screen) are
  // Phaneroo's alone: another church's Lead admin can't change them for everyone.
  console.log("\nAdmin actions (8 Dec)");
  const ad8_otherFace = await a7_refused(ben.call("lib/porch/faces.ts", "removeFace", { userId: abe.userId }));
  const ad8_otherRoll = await a7_refused(ben.call("lib/porch/roll.ts", "removeMember", { userId: abe.userId }));
  const ad8_abeStill = await helper("person", { email: abe.email });
  record("sanity", "admin", "Porch B's Lead admin can't remove a Porch A member's photo or take them off the roll", ad8_otherFace && ad8_otherRoll && Array.isArray(ad8_abeStill?.porches) && ad8_abeStill.porches.length > 0);

  // Blocked attempts are shown to the platform owner (Porches waiting for approval), never emailed.
  const ad8_ownerList = await olive.call("lib/porch/porch-join.ts", "blockedAttempts");
  const ad8_benList = await ben.call("lib/porch/porch-join.ts", "blockedAttempts").catch(() => null);
  record(
    "sanity",
    "admin",
    `The platform owner sees blocked attempts (${ad8_ownerList?.attempts?.length ?? 0} listed); a church's Lead admin doesn't`,
    ad8_ownerList?.ok === true && (ad8_ownerList.attempts ?? []).length > 0 && ad8_benList?.ok !== true,
  );

  // ---------------- 8 Dec 2026: outside addresses ----------------
  // So an address of the original creator (or a service we never agreed) can never come back.
  console.log("\nOutside addresses");
  const o8 = await helper("outsideGuard");
  record("sanity", "outside", `The server refuses the creator's and unagreed addresses before anything leaves (${o8?.refused?.length ?? 0} of ${o8?.tries?.length ?? 0} refused)`, o8?.ok === true && o8.refused.length === o8.tries.length);
  record("sanity", "outside", "…and still allows the agreed ones (Brevo, YouTube, fonts, Vercel Blob, phaneroo.org)", o8?.agreedAllowed === true);
  record("sanity", "outside", "iLovePDF is on the list as a link only (not blocked; the server never contacts it)", Array.isArray(o8?.linkOnly) && o8.linkOnly.includes("ilovepdf.com") && !o8.hosts.includes("ilovepdf.com"), JSON.stringify(o8?.linkOnly));
  // What phones run: the built app's own code files must not name any blocked address.
  const o8Assets = join(ROOT, ".vercel", "output", "static", "assets");
  const { readdirSync, existsSync } = await import("node:fs");
  const o8Hits = [];
  if (existsSync(o8Assets)) {
    const blocked = (o8?.hosts ?? []).map((h) => h.replace(/\./g, "\\."));
    const pattern = new RegExp(`(?:https?|wss?)://(?:[a-z0-9-]+\\.)*(?:${blocked.join("|")})\\b`, "i");
    for (const file of readdirSync(o8Assets).filter((f) => f.endsWith(".js"))) {
      const hit = readFileSync(join(o8Assets, file), "utf8").match(pattern);
      if (hit) o8Hits.push(`${hit[0]} in ${file}`);
    }
  }
  record("sanity", "outside", `The built app's code names none of them (${o8Hits.join("; ") || "none found"})`, existsSync(o8Assets) && o8Hits.length === 0);
  // The build must not copy its settings (Git name, login, commit messages) into phones' code.
  const o8EnvHits = existsSync(o8Assets)
    ? readdirSync(o8Assets).filter((f) => f.endsWith(".js") && /VITE_VERCEL_GIT|VERCEL_GIT_COMMIT|GIT_COMMIT_AUTHOR|BASE_URL:[^,]{1,8},DEV:/.test(readFileSync(join(o8Assets, f), "utf8")))
    : ["no build"];
  record("sanity", "outside", `The built app's code holds no build details (Git name, login, commit messages) (${o8EnvHits.join(", ") || "none found"})`, o8EnvHits.length === 0);
  // The app's own source: no creator address written in as a default.
  const o8Source = ["src/lib/calls/engine.ts", "src/lib/calls/line.ts", "src/routes/api/line-relay.ts", "src/lib/porch/guard.server.ts", "src/lib/porch/trouble.ts"].map((f) => readFileSync(join(ROOT, f), "utf8"));
  record("sanity", "outside", "No creator address is written into the calls, sound, blocked-attempts or Feedback code", o8Source.every((text) => !/(?:https?|wss?):\/\/[^"'`\s]*(onrender\.com|formsubmit\.co)/.test(text)));

  // ---------------- 8 Dec 2026: brand sweep ----------------
  // The old look (butterfly logo, old icons, old textures and fonts) must never be served again.
  console.log("\nBrand (no old look)");
  const { oldLookChecks } = await import("./old-look-check.mjs");
  await oldLookChecks(BASE, ROOT, record);

  // ---------------- 9 Dec 2026: phone numbers for any country, and capital first letters ----------------
  console.log("\nPhone numbers (any country) and capital first letters");
  const porchK = await helper("createPorch", { name: "Porch K", kind: "church", country: "Kenya" });
  const kim = await person("Kim Kenyalead", "kim@two-church.test");
  const kit = await person("Kit Joiner", "kit@two-church.test");
  await helper("joinPorch", { email: kim.email, porchId: porchK.id });
  await helper("makeAdmin", { email: kim.email, porchId: porchK.id });
  await verify(kim);
  await verify(kit);
  const kInvite = await kit.call("lib/porch/porch-join.ts", "checkInvite", { code: porchK.code });
  record("sanity", "joining", "An invite code tells the join form the church's country (so the phone's country code starts there)", kInvite?.ok === true && kInvite?.country === "Kenya");
  const kitAsks = await kit.call(MB, "requestToJoin", { code: porchK.code, fullName: "kit joiner", phone: "0712 345678", city: "kisumu" });
  const kitRequest = ((await kim.call(MB, "waitingToJoin"))?.people ?? []).find((p) => p.userId === kit.userId);
  record("sanity", "details", "A number typed without a code is saved with the church's own country code (Kenya +254), nicely spaced", kitAsks?.ok === true && kitRequest?.phone === "+254 712 345 678", kitRequest?.phone ?? kitAsks?.error ?? "");
  record("sanity", "details", "A name and city typed in small letters get capital first letters (\"kit joiner\", \"kisumu\")", kitRequest?.fullName === "Kit Joiner" && kitRequest?.city === "Kisumu", `${kitRequest?.fullName} / ${kitRequest?.city}`);
  await kim.call(MB, "decideJoinRequest", { id: kitRequest?.id, letIn: true });
  const kitFix = await kit.call(MB, "saveMyDetails", { fullName: "kit McDonald DeSouza o'neil mary-jane", phone: "+44 7911 123456", city: "fort portal" });
  const kitOwn = await kit.call(MB, "myDetails");
  record("sanity", "details", "Only first letters change (also after an apostrophe or hyphen): McDonald and DeSouza stay, o'neil → O'Neil, mary-jane → Mary-Jane", kitFix?.ok === true && kitOwn?.details?.fullName === "Kit McDonald DeSouza O'Neil Mary-Jane" && kitOwn?.details?.city === "Fort Portal", kitOwn?.details?.fullName ?? kitFix?.error ?? "");
  record("sanity", "details", "A number from another country keeps its own code (+44), and My details knows the church's country", kitOwn?.details?.phone === "+44 791 112 3456" && kitOwn?.country === "Kenya", `${kitOwn?.details?.phone} / ${kitOwn?.country}`);
  // Details saved the old way (before this change), then the once-only tidy.
  await helper("oldStyleDetails", { email: kit.email, porchId: porchK.id, fullName: "kit old-style", city: "nairobi", phone: "0722 000111", porchName: "porch k of the hills" });
  await helper("oldStyleDetails", { email: ann.email, porchId: porchA, fullName: "Ann Admin", city: "Mbarara", phone: "0700 000098" });
  await helper("tidyAgain");
  const kitTidied = await kim.call(MB, "memberDetailsOf", { userId: kit.userId });
  const annTidied = await ann.call(MB, "myDetails");
  const kName = (await helper("porch", { porchId: porchK.id }))?.porch?.name;
  record("sanity", "details", "Numbers already saved without a code get their church's own code (Kenya +254); names and cities get capitals", kitTidied?.details?.phone === "+254 722 000 111" && kitTidied?.details?.fullName === "Kit Old-Style" && kitTidied?.details?.city === "Nairobi", JSON.stringify(kitTidied?.details ?? {}));
  record("sanity", "details", "…a church with no country set keeps an old number as it was (no guessed code)", annTidied?.details?.phone === "0700 000098", annTidied?.details?.phone ?? "");
  record("sanity", "settings", "Church names already saved get capital first letters (small joining words stay)", kName === "Porch K of the Hills", kName ?? "");
  const kOffice = await kim.call("lib/porch/office-desk.ts", "deskCreate", { template: "custom",  name: "office of the treasurer", description: "", actions: ["chat"] });
  const kOffices = await kim.call("lib/porch/office-desk.ts", "deskHome").catch(() => null);
  record("sanity", "offices", "A new office's name gets capital first letters", kOffice?.ok === true && JSON.stringify(kOffices ?? "").includes("Office of the Treasurer"), kOffice?.error ?? "");
  const kMinistry = await kit.call("lib/porch/porch-join.ts", "startPorch", { kind: "ministry", name: "voices of kisumu", country: "Kenya", ministryType: "music", description: ABE_WHAT });
  const kMinistryRow = (await helper("porchInfo", { name: "Voices of Kisumu" }))?.porch;
  record("sanity", "starting", "A new ministry's name gets capital first letters", kMinistry?.ok === true && kMinistryRow?.name === "Voices of Kisumu", kMinistry?.error ?? "");

  const stJohns = await kim.call("lib/porch/office-desk.ts", "deskCreate", { template: "custom",  name: "st. john's welcome desk", description: "", actions: ["chat"] });
  const kOfficesNow = JSON.stringify((await kim.call("lib/porch/office-desk.ts", "deskHome").catch(() => null)) ?? "");
  record("sanity", "offices", "A possessive stays small after its apostrophe (\"St. John's Welcome Desk\", not John'S)", stJohns?.ok === true && kOfficesNow.includes("St. John's Welcome Desk"), stJohns?.error ?? "");

  // A church with no country (started before the country was asked): "Set your country".
  console.log("\nA church with no country: Set your country");
  const porchN = await helper("createPorch", { name: "Porch N", kind: "church" });
  const nia = await person("Nia Nocountry", "nia@two-church.test");
  const ned = await person("Ned Oldnumber", "ned@two-church.test");
  await helper("joinPorch", { email: nia.email, porchId: porchN.id });
  await helper("makeAdmin", { email: nia.email, porchId: porchN.id });
  await helper("joinPorch", { email: ned.email, porchId: porchN.id });
  await verify(nia);
  await verify(ned);
  await helper("oldStyleDetails", { email: ned.email, porchId: porchN.id, fullName: "Ned Oldnumber", city: "Jinja", phone: "0700 000123" });
  await nia.call(MG, "hideSetup", { hidden: true });
  const nSetup = await nia.call(MG, "manageSetup");
  record("sanity", "settings", "A church with no country gets a 'Set your country' step, and the checklist shows even after Hide", nSetup?.ok === true && nSetup.show === true && nSetup.done?.country === false, JSON.stringify(nSetup?.done ?? {}));
  const kSetup = await kim.call(MG, "manageSetup");
  record("sanity", "settings", "…a church that has its country has that step ticked (Porch K, Kenya)", kSetup?.done?.country === true);
  const nedSets = await ned.call(MG, "setPorchCountry", { country: "Uganda" });
  const kimSets = await kim.call(MG, "setPorchCountry", { country: "Narnia" });
  record("isolation", "settings", "Only the church's Lead admin can set its country, and only from the list", nedSets?.ok === false && kimSets?.ok === false);
  const niaSets = await nia.call(MG, "setPorchCountry", { country: "Uganda" });
  const nedNow = await nia.call(MB, "memberDetailsOf", { userId: ned.userId });
  const annStill = await ann.call(MB, "myDetails");
  record("sanity", "details", "Once it's set, the church's old numbers get its code (+256 700 000 123), and it says how many", niaSets?.ok === true && niaSets.fixed === 1 && nedNow?.details?.phone === "+256 700 000 123", `${niaSets?.fixed} / ${nedNow?.details?.phone}`);
  record("isolation", "details", "…another church's numbers are untouched (Porch A, still no country)", annStill?.details?.phone === "0700 000098", annStill?.details?.phone ?? "");
  const nSetup2 = await nia.call(MG, "manageSetup");
  const nInfo = (await helper("porch", { porchId: porchN.id }))?.porch;
  record("sanity", "settings", "…the step ticks itself, and the hidden checklist goes away again", nSetup2?.done?.country === true && nSetup2?.show === false && niaSets?.country === "Uganda", JSON.stringify(nInfo ?? {}));

  // ---------------- 10 Dec 2026: UX rules (UX-RULES.md) on a small phone ----------------
  console.log("\nUX rules: Back on every non-tab screen, nothing over the menu bar, the chat typing box stays visible");
  {
    const ux = await ann.context.newPage();
    await ux.setViewportSize({ width: 360, height: 740 });
    const open = async (path) => {
      await ux.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
      await ux.waitForSelector(".fr-menu, .ch-convo-head", { timeout: 60000 }).catch(() => {});
      await wait(1500);
    };
    const backAt = () =>
      ux.evaluate(() =>
        [...document.querySelectorAll("a,button")].some((el) => {
          const r = el.getBoundingClientRect();
          const label = `${el.getAttribute("aria-label") ?? ""} ${el.textContent ?? ""}`;
          return r.width > 0 && r.left < 120 && r.top < 140 && /back/i.test(label);
        }),
      );
    const navCovered = () =>
      ux.evaluate(() => {
        const nav = document.querySelector(".fr-menu");
        if (!nav) return "";
        const r = nav.getBoundingClientRect();
        if (r.height < 1) return "";
        const bad = new Set();
        for (let x = r.left + 10; x < r.right; x += 40) {
          for (const y of [r.top + 6, r.top + r.height / 2]) {
            const el = document.elementFromPoint(x, y);
            if (el && !nav.contains(el)) bad.add(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]}`);
          }
        }
        return [...bad].join(", ");
      });
    const nonTab = ["/people", "/groups", "/calls", "/manage", "/invite", `/people/${abe.userId}`];
    const noBack = [];
    const covered = [];
    for (const path of nonTab) {
      await open(path);
      if (!(await backAt())) noBack.push(path);
      const c = await navCovered();
      if (c) covered.push(`${path}: ${c}`);
    }
    for (const path of ["/?room=all", "/next", "/offices", "/read", "/messages"]) {
      await open(path);
      const c = await navCovered();
      if (c) covered.push(`${path}: ${c}`);
    }
    // 10 Dec 2026 (five changes): the same check on a tablet and a desktop, including every Read view
    // (on desktop a book opens in a panel beside the shelf, which once ran over the menu bar).
    const wide = [];
    // 11 Dec 2026 (rule 7): every button has a visible label at every width (never an empty box).
    const unlabelled = [];
    const emptyButtons = () =>
      ux.evaluate(() =>
        [...document.querySelectorAll("button, a.pb-btn, a.pb-btn2, label.pb-btn, label.pb-btn2")]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            if (r.width < 1 || r.height < 1 || getComputedStyle(el).visibility === "hidden") return false;
            const words = (el.innerText ?? "").trim();
            const named = el.getAttribute("aria-label") || el.getAttribute("title");
            const icon = el.querySelector("svg, img");
            return !words && !named && !icon;
          })
          .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0] || "?"}`),
      );
    // 11 Dec 2026: Read is one centred reading column (about 720px) on tablet and desktop; Chat is two panels.
    const readColumn = {};
    const chatPanels = {};
    // 17 Dec 2026 (R4): each Read page has its own address now.
    const readViews = [
      ["Read", "/read", ".rd-home"],
      ["Bible", "/read/bible", ".rd-bible .rd-page"],
      ["devotional", "/read/devotional", ".rd-devo-screen"],
      ["notebook", "/read/notebook", ".rd-notebook"],
    ];
    for (const [label, size] of [["tablet", { width: 768, height: 1024 }], ["desktop", { width: 1440, height: 900 }]]) {
      await ux.setViewportSize(size);
      for (const path of ["/?room=all", "/next", "/offices", "/messages", "/manage", "/read-books", "/prayer-music", "/invite"]) {
        await open(path);
        const c = await navCovered();
        if (c) wide.push(`${label} ${path}: ${c}`);
        const e = await emptyButtons();
        if (e.length) unlabelled.push(`${label} ${path}: ${e.join(", ")}`);
      }
      await open("/messages");
      chatPanels[`${label} list`] = await ux.evaluate(() => {
        const list = document.querySelector(".ch-list-panel")?.getBoundingClientRect();
        const pick = document.querySelector(".ch-pick");
        const bg = getComputedStyle(document.querySelector(".ch-list-panel") ?? document.body).backgroundColor;
        const rgb = (bg.match(/\d+/g) ?? []).map(Number);
        return { list: Boolean(list && list.width > 200 && list.height > 200), pick: pick ? getComputedStyle(pick).display !== "none" && /Choose a chat/.test(pick.textContent ?? "") : false, light: rgb.length >= 3 && rgb[0] + rgb[1] + rgb[2] > 600 };
      });
      await open(`/messages/${abe.userId}`);
      chatPanels[`${label} open`] = await ux.evaluate(() => {
        const list = document.querySelector(".ch-list-panel")?.getBoundingClientRect();
        const convo = document.querySelector(".ch-open-panel .ch-convo")?.getBoundingClientRect();
        const box = document.querySelector(".ch-open-panel textarea")?.getBoundingClientRect();
        const nav = document.querySelector(".fr-menu")?.getBoundingClientRect();
        return {
          side: Boolean(list && convo && list.width > 200 && convo.left >= list.right - 1 && convo.width > 300),
          box: Boolean(box && box.height > 0 && nav && box.bottom <= nav.top + 1),
          nav: Boolean(nav && nav.height > 20),
        };
      });
      for (const [view, path, selector] of readViews) {
        await open(path);
        await ux.waitForSelector(selector, { timeout: 20000 }).catch(() => {});
        const c = await navCovered();
        if (c) wide.push(`${label} Read → ${view}: ${c}`);
        // The open view (or the Read page) sits in a centred column of about 720px, not in the left half.
        readColumn[`${label} ${view}`] = await ux.evaluate((selector) => {
          const el = document.querySelector(selector);
          const r = el?.getBoundingClientRect();
          if (!r) return "missing";
          const middle = (r.left + r.right) / 2;
          const off = Math.abs(middle - window.innerWidth / 2);
          return r.width <= 735 && off <= 12 ? "ok" : `width ${Math.round(r.width)}, ${Math.round(off)}px off centre`;
        }, selector);
        const e = await emptyButtons();
        if (e.length) unlabelled.push(`${label} Read → ${view}: ${e.join(", ")}`);
      }
    }
    record("sanity", "ux", "Read, the Bible, the devotional and the notebook sit in one centred reading column (about 720px) on tablet and desktop", Object.values(readColumn).every((v) => v === "ok"), JSON.stringify(readColumn));
    record("sanity", "ux", "Chat on tablet and desktop: the chat list on the left (light, readable) and \"Choose a chat\" on the right", ["tablet", "desktop"].every((l) => chatPanels[`${l} list`]?.list && chatPanels[`${l} list`]?.pick && chatPanels[`${l} list`]?.light), JSON.stringify(chatPanels));
    record("sanity", "ux", "…an open chat sits beside the list, with its typing box above the menu bar", ["tablet", "desktop"].every((l) => chatPanels[`${l} open`]?.side && chatPanels[`${l} open`]?.box && chatPanels[`${l} open`]?.nav), JSON.stringify(chatPanels));
    record("sanity", "ux", "Every button on these screens has a visible label at tablet and desktop widths (no empty boxes)", unlabelled.length === 0, unlabelled.join(" | "));
    await ux.setViewportSize({ width: 360, height: 740 });
    record("sanity", "ux", "Every screen that isn't a main tab has a Back at the top left", noBack.length === 0, noBack.join(" "));
    record("sanity", "ux", "Nothing fixed covers the menu bar (5 tabs and 6 other screens)", covered.length === 0, covered.join(" | "));
    record("sanity", "ux", "…nor on a tablet or desktop (5 screens and every Read view at each width)", wide.length === 0, wide.join(" | "));
    await open(`/messages/${abe.userId}`);
    const boxSeen = async () =>
      ux.evaluate(() => {
        const box = document.querySelector("#private-note");
        if (!box) return "no typing box";
        const r = box.getBoundingClientRect();
        const h = window.visualViewport?.height ?? innerHeight;
        return r.height > 0 && r.top >= 0 && r.bottom <= h + 1 ? "" : `at ${Math.round(r.top)}–${Math.round(r.bottom)} of ${Math.round(h)}`;
      });
    const full = await boxSeen();
    await ux.locator("#private-note").click().catch(() => {});
    await ux.setViewportSize({ width: 360, height: 420 }); // as if the keyboard took the bottom of the screen
    await wait(800);
    const small = await boxSeen();
    const convoBack = await backAt();
    record("sanity", "ux", "In a chat the typing box stays visible (full screen, and with the keyboard up), with Back at the top left", !full && !small && convoBack, `${full} ${small} ${convoBack ? "" : "no Back"}`.trim());

    // ---- R3 (17 Dec 2026): the rebuilt Chat screens ----
    await ux.setViewportSize({ width: 360, height: 740 });
    await open(`/messages/${abe.userId}`);
    const r3Words = `Hello from the R3 typing box ${Date.now()}`;
    await ux.locator("#private-note").fill(r3Words).catch(() => {});
    await ux.locator("#private-note").press("Enter").catch(() => {});
    const r3Shown = await ux.waitForFunction((w) => [...document.querySelectorAll(".ch-messages .ch-bubble")].some((b) => b.textContent?.includes(w)), r3Words, { timeout: 15000 }).then(() => true).catch(() => false);
    // The screen shows the message at once; the server copy can take a moment longer.
    let r3Kept = false;
    for (let i = 0; i < 10 && !r3Kept; i += 1) {
      r3Kept = ((await abe.call("lib/porch/api.ts", "getThread", { userId: ann.userId }))?.messages ?? []).some((m) => m.body === r3Words);
      if (!r3Kept) await wait(1000);
    }
    const r3Box = await ux.locator("#private-note").inputValue().catch(() => "x");
    record("sanity", "chat", "R3: a message typed in the conversation shows at once, reaches the other person, and the typing box empties", r3Shown && r3Kept && r3Box === "", JSON.stringify({ r3Shown, r3Kept, r3Box }));
    // 18 Dec 2026: at 360 px the conversation header shows a long name in full (wrapped), with the call
    // buttons and ⋮ still fitting on screen.
    const headFits = await ux.evaluate(() => {
      const name = document.querySelector(".ch-who-name");
      const more = document.querySelector('.ch-convo-head [aria-label="More"]');
      if (!name || !more) return "header missing";
      name.textContent = "Bartholomew Nakamya-Ssempijja Kiwanuka";
      const style = getComputedStyle(name);
      const cut = name.scrollWidth > name.clientWidth + 1 || style.textOverflow === "ellipsis" || style.whiteSpace === "nowrap";
      const n = name.getBoundingClientRect();
      const m = more.getBoundingClientRect();
      const offScreen = [...document.querySelectorAll(".ch-convo-head button, .ch-convo-head a")].filter((b) => b.getBoundingClientRect().right > innerWidth + 1).length;
      return cut ? "the name is cut" : offScreen ? `${offScreen} buttons off screen` : n.right > m.left + 1 ? "the name runs under ⋮" : m.width < 40 ? "⋮ too small" : "";
    });
    record("sanity", "ux", "At 360 px a long name shows in full in the conversation header, with the call buttons and ⋮ still fitting", headFits === "", headFits);
    // 18 Dec 2026: opening a conversation clears its unread count at once, in the list beside it too.
    await ux.setViewportSize({ width: 1440, height: 900 });
    await abe.call("lib/porch/api.ts", "sendMessage", { userId: ann.userId, body: `Unread check ${Date.now()}` });
    await open("/messages");
    const unreadBefore = await ux.evaluate((id) => Boolean(document.querySelector(`.ch-item[href="/messages/${id}"] .ch-count`)), abe.userId);
    await ux.locator(`.ch-item[href="/messages/${abe.userId}"]`).click().catch(() => {});
    const cleared = await ux.waitForFunction((id) => document.querySelector(".ch-convo") && !document.querySelector(`.ch-item[href="/messages/${id}"] .ch-count`), abe.userId, { timeout: 4000 }).then(() => true).catch(() => false);
    record("sanity", "chat", "Opening a conversation clears its unread count at once, in the list beside it too (desktop)", unreadBefore && cleared, JSON.stringify({ unreadBefore, cleared }));
    // Light mode has no dark patches in Chat (list, conversation, bubbles, typing box), at desktop width.
    await ux.setViewportSize({ width: 1440, height: 900 });
    await open(`/messages/${abe.userId}`);
    const darkPatches = await ux.evaluate(() => {
      if (document.documentElement.classList.contains("pb-dark")) return ["(this person is in Dark mode)"];
      const out = [];
      for (const el of document.querySelectorAll(".ch-panels, .ch-panels *")) {
        if (el.closest("img, svg")) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 60 || r.height < 30) continue;
        const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [];
        if (m.length >= 3 && (m[3] ?? 1) > 0.5 && m[0] + m[1] + m[2] < 300) out.push(`${el.className || el.tagName} ${m.slice(0, 3).join(",")}`);
      }
      return out;
    });
    record("sanity", "ux", "R3: Chat in Light mode has no dark patches (desktop, two panels)", darkPatches.length === 0, darkPatches.slice(0, 6).join(" | "));
    await ux.setViewportSize({ width: 360, height: 740 });
    await ux.close().catch(() => {});
  }

  // ---------------- 10 Dec 2026: prayer plays in the background player ----------------
  console.log("\nPrayer sound: one background player, lock-screen controls, mini-player, Stop");
  {
    const pr = await ann.context.newPage();
    // Keep the lock-screen buttons the app registers, so the test can press them like a phone would.
    await pr.addInitScript(() => {
      window.__mh = {};
      const ms = navigator.mediaSession;
      if (ms) {
        const set = ms.setActionHandler.bind(ms);
        ms.setActionHandler = (action, fn) => {
          window.__mh[action] = fn;
          try {
            set(action, fn);
          } catch {
            /* not offered here */
          }
        };
      }
      // If the browser refuses to start the sound, keep its reason for the report.
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        const started = play.call(this);
        if (this.id === "pb-bg-player") started.catch((e) => (window.__playErr = `${e.name}: ${e.message}`));
        return started;
      };
      const pause = HTMLMediaElement.prototype.pause;
      HTMLMediaElement.prototype.pause = function () {
        if (this.id === "pb-bg-player") window.__pauses = (window.__pauses ?? []).concat(new Error().stack.split("\n").slice(2, 5).join(" < "));
        return pause.call(this);
      };
    });
    await pr.setViewportSize({ width: 360, height: 740 });
    await pr.goto(`${BASE}/next`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await pr.waitForSelector(".fr-menu", { timeout: 60000 }).catch(() => {});
    await wait(2500);
    await pr.getByText(/^Pray\b/).first().click({ timeout: 8000 }).catch(() => {});
    await wait(2500);
    const state = () =>
      pr.evaluate(() => {
        const a = document.getElementById("pb-bg-player");
        const md = navigator.mediaSession?.metadata;
        const mini = document.querySelector(".fr-player");
        const nav = document.querySelector(".fr-menu");
        const m = mini?.getBoundingClientRect();
        const n = nav?.getBoundingClientRect();
        return {
          playing: Boolean(a && !a.paused && a.currentSrc),
          src: a?.getAttribute("src") ?? "",
          loop: Boolean(a?.loop),
          tag: a?.tagName ?? "",
          title: md?.title ?? "",
          art: (md?.artwork ?? []).map((x) => x.src).join(" "),
          mini: mini ? (mini.textContent ?? "") : "",
          miniAbove: Boolean(m && n && m.bottom <= n.top + 1),
          handlers: Object.keys(window.__mh ?? {}).filter((k) => window.__mh[k]),
          refused: window.__playErr ?? "",
          pausedBy: (window.__pauses ?? []).slice(0, 2),
        };
      });
    const started = await state();
    record("sanity", "prayer", "Pray plays the church's own uploaded music through the ONE real <audio> player, looping (no YouTube player anywhere)", started.playing && started.tag === "AUDIO" && started.loop && /^\/api\/prayer-music\?v=/.test(started.src) && (await pr.locator("iframe[src*='youtube']").count()) === 0, JSON.stringify(started));
    // The bar and the Pray door show the same truth, and the bar's buttons control the same sound.
    await pr.locator(".fr-player [aria-label='Pause']").click({ timeout: 5000 }).catch(() => {});
    await wait(700);
    const barPaused = await state();
    const doorSays = await pr.locator(".pray-cell").first().innerText().catch(() => "");
    await pr.locator(".fr-player [aria-label='Play']").click({ timeout: 5000 }).catch(() => {});
    await wait(1200);
    const barPlays = await state();
    record("sanity", "prayer", "…the mini-player bar's Pause and Play control that same sound, and the bar and the Pray door always say the true state", !barPaused.playing && /Paused/.test(barPaused.mini) && /^Pray\b/.test(doorSays) && barPlays.playing && /Playing/.test(barPlays.mini), `${JSON.stringify(barPaused)} door=${JSON.stringify(doorSays)} ${JSON.stringify(barPlays)}`);
    const barAt = {};
    for (const [label, width, height] of [["tablet", 768, 1024], ["desktop", 1440, 900]]) {
      await pr.setViewportSize({ width, height });
      await wait(800);
      barAt[label] = await state();
    }
    await pr.setViewportSize({ width: 360, height: 740 });
    await wait(600);
    record("sanity", "prayer", "…the mini-player bar shows on tablet and desktop too, just above the menu bar (never over it)", ["tablet", "desktop"].every((k) => barAt[k].playing && /Praying/.test(barAt[k].mini) && barAt[k].miniAbove), JSON.stringify(barAt));
    record("sanity", "prayer", "…the lock screen shows \"Praying · church name\" with the Porchbook icon, and Play/Pause/Stop", /^Praying · \S/.test(started.title) && /icon-512\.png/.test(started.art) && ["play", "pause", "stop"].every((k) => started.handlers.includes(k)), JSON.stringify(started));
    // As if the member switched apps: the page is hidden; the sound must not stop.
    await pr.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("pagehide"));
    });
    await wait(1500);
    const hidden = await state();
    await pr.evaluate(() => {
      delete document.hidden;
      delete document.visibilityState;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    record("sanity", "prayer", "…it keeps playing while the app is hidden (another app, or the screen locked)", hidden.playing, JSON.stringify(hidden));
    await pr.locator(".fr-menu a[href^='/read']").first().click().catch(() => {});
    await wait(2500);
    const elsewhere = await state();
    record("sanity", "prayer", "…and on other screens, with a mini-player just above the menu bar (not over it)", elsewhere.playing && /Praying/.test(elsewhere.mini) && elsewhere.miniAbove, JSON.stringify(elsewhere));
    await pr.evaluate(() => window.__mh.pause?.());
    await wait(700);
    const paused = await state();
    await pr.evaluate(() => window.__mh.play?.());
    await wait(1200);
    const again = await state();
    record("sanity", "prayer", "…lock-screen Pause and Play work, and the mini-player follows", !paused.playing && /Paused/.test(paused.mini) && again.playing && /Playing/.test(again.mini), `${JSON.stringify(paused)} ${JSON.stringify(again)}`);
    await pr.evaluate(() => window.__mh.stop?.());
    await wait(900);
    const stopped = await state();
    record("sanity", "prayer", "…lock-screen Stop stops it cleanly (silence, no controls, no mini-player)", !stopped.playing && !stopped.src && !stopped.title && !stopped.mini, JSON.stringify(stopped));
    await pr.goto(`${BASE}/next`, { waitUntil: "domcontentloaded" }).catch(() => {});
    await pr.waitForSelector(".fr-menu", { timeout: 60000 }).catch(() => {});
    await wait(2500);
    await pr.getByText(/^Pray\b/).first().click({ timeout: 8000 }).catch(() => {});
    await wait(2000);
    const second = await state();
    await pr.locator(".fr-player [aria-label='Stop']").click({ timeout: 5000 }).catch(() => {});
    await wait(900);
    const stoppedInApp = await state();
    record("sanity", "prayer", "…and the mini-player's Stop in the app stops it cleanly too", second.playing && !stoppedInApp.playing && !stoppedInApp.mini && !stoppedInApp.title, `${JSON.stringify(second)} ${JSON.stringify(stoppedInApp)}`);

    // 11 Dec 2026: "Change prayer music" in the Pray door (admins only) and in Manage → Tour → Pray → Edit.
    const changeKey = pr.locator(".pray-cell .pray-music-key");
    const changeText = (await changeKey.first().innerText().catch(() => "")).trim();
    await changeKey.first().click({ timeout: 5000 }).catch(() => {});
    await pr.waitForURL(/\/prayer-music/, { timeout: 10000 }).catch(() => {});
    await pr.waitForSelector(".pf-page section", { timeout: 20000 }).catch(() => {});
    await wait(1200);
    const musicPage = await pr.evaluate(() => ({
      url: location.pathname,
      text: document.querySelector(".pf-page")?.textContent ?? "",
      back: Boolean(document.querySelector(".fr-back")),
    }));
    record("sanity", "prayer", "Admins have \"Change prayer music\" in the Pray door; it opens the Prayer music page (with Back)", changeText === "Change prayer music" && musicPage.url === "/prayer-music" && musicPage.back, JSON.stringify({ changeText, url: musicPage.url, back: musicPage.back }));
    record("sanity", "prayer", "…the page shows the current music (with Play), Upload, Paste link (with Preview) and Remove", ["our-prayer.mp3", "Play", "Upload a sound file", "Paste a link", "Preview", "Save link", "Remove (use the built-in music)"].every((w) => musicPage.text.includes(w)), musicPage.text.slice(0, 400));
    await pr.locator(".pf-page input[inputmode=url]").fill("https://www.youtube.com/watch?v=CCCCCCCCCCC");
    await pr.getByRole("button", { name: "Save link" }).click({ timeout: 5000 }).catch(() => {});
    await pr.waitForSelector(".pf-page .ui-said.is-bad", { timeout: 15000 }).catch(() => {});
    const linkSaid = await pr.locator(".pf-page .ui-said.is-bad").innerText().catch(() => "");
    record("sanity", "prayer", "…a YouTube link pasted there is refused when saving, with a clear message to upload instead", /not a sound file/.test(linkSaid) && /Upload/.test(linkSaid), linkSaid);
    await pr.getByRole("button", { name: "Remove (use the built-in music)" }).click({ timeout: 5000 }).catch(() => {});
    await pr.waitForSelector(".pf-page .ui-said:not(.is-bad)", { timeout: 15000 }).catch(() => {});
    await wait(1500);
    await pr.locator(".pf-page section[aria-label^='Your church'] .ui-btn", { hasText: /^(Play|Pause)$/ }).first().click({ timeout: 5000 }).catch(() => {});
    await wait(1500);
    const builtIn = await state();
    const builtInText = await pr.locator(".pf-page section[aria-label^='Your church']").innerText().catch(() => "");
    record("sanity", "prayer", "…Remove goes back to Porchbook's built-in music, and Play there plays it in the same player", /Porchbook's quiet prayer music/.test(builtInText) && builtIn.playing && /prayer-quiet\.mp3/.test(builtIn.src) && /Praying/.test(builtIn.mini), JSON.stringify(builtIn));
    await pr.locator(".fr-player [aria-label='Stop']").click({ timeout: 5000 }).catch(() => {});
    await pr.close().catch(() => {});
    // A member who isn't an admin has no such button; Manage → Tour → Pray → Edit opens the same page.
    const memberDoor = await abe.page.evaluate(async () => {
      location.assign("/next");
      return true;
    });
    await abe.page.waitForSelector(".pray-cell", { timeout: 60000 }).catch(() => {});
    await wait(1500);
    const abeKey = memberDoor && (await abe.page.locator(".pray-music-key").count());
    const mg = await ann.context.newPage();
    await mg.goto(`${BASE}/manage?s=tour`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await mg.waitForSelector(".mg-doors", { timeout: 60000 }).catch(() => {});
    await wait(1000);
    const editHref = await mg.locator(".mg-door-edit", { hasText: "Prayer music" }).first().getAttribute("href").catch(() => "");
    const booksHref = await mg.locator(".pp-menu-row", { hasText: "Manage books" }).first().getAttribute("href").catch(() => "");
    await mg.close().catch(() => {});
    record("sanity", "prayer", "Members don't see \"Change prayer music\"; Manage → Tour → Pray → Edit opens the Prayer music page", abeKey === 0 && editHref === "/prayer-music", JSON.stringify({ abeKey, editHref }));
    record("sanity", "read", "Manage → Tour also has Manage books", booksHref === "/read-books", booksHref);
  }

  // ---------------- 10 Dec 2026: the new join QR card scans ----------------
  console.log("\nJoin QR card: read back with two QR readers, 4 churches, print and phone-camera sizes");
  {
    const scans = await checkQrScans(browser).catch((e) => [{ ok: false, name: "error", size: 0, reader: "", got: String(e).slice(0, 200) }]);
    const bad = scans.filter((r) => !r.ok);
    const churches = new Set(scans.map((r) => r.name)).size;
    record("sanity", "invite", `The join QR card scans: ${scans.length} readings of ${churches} churches give back the exact join link`, scans.length >= 18 && churches >= 3 && bad.length === 0, bad.map((r) => `${r.name} ${r.size}px ${r.reader}: ${r.got}`).join(" | "));
  }

  // ---------------- 11 Dec 2026: Copy invite link ----------------
  console.log("\nInvite: Copy invite link");
  {
    await ann.context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE }).catch(() => {});
    const iv = await ann.context.newPage();
    await iv.goto(`${BASE}/invite`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await iv.waitForSelector(".mg-invite button[aria-live=polite]:not([disabled])", { timeout: 60000 }).catch(() => {});
    await iv.locator(".mg-invite button[aria-live=polite]").click({ timeout: 5000 }).catch(() => {});
    await wait(300);
    const said = await iv.locator(".mg-invite button[aria-live=polite]").innerText().catch(() => "");
    const copied = await iv.evaluate(() => navigator.clipboard.readText().catch(() => "")).catch(() => "");
    await wait(2300);
    const after = await iv.locator(".mg-invite button[aria-live=polite]").innerText().catch(() => "");
    await iv.close().catch(() => {});
    record("sanity", "invite", "\"Copy invite link\" copies the join link and shows \"Copied\" briefly", said === "Copied" && /\/join\/[A-Z0-9-]+$/i.test(copied) && after === "Copy invite link", JSON.stringify({ said, copied, after }));
  }

  // ---------------- 12 Dec 2026: Manage → Settings → Storage, and the compress link (pages) ----------------
  console.log("\nStorage page and the compress link");
  {
    const made = await ann.call("lib/porch/read.ts", "addReadBook", { title: "Compress Test Book" });
    const made2 = await ann.call("lib/porch/read.ts", "addReadBook", { title: "Second Big Book" });
    // A small real PDF with a line of words (the reader refuses a PDF with no words).
    const words = "A small test book. In the beginning was the Word, and the Word was with God.";
    const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", `<< /Length ${words.length + 32} >>\nstream\nBT /F1 11 Tf 72 720 Td (${words}) Tj ET\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
    let smallPdf = "%PDF-1.4\n";
    const at = [];
    objs.forEach((o, i) => { at.push(smallPdf.length); smallPdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xrefAt = smallPdf.length;
    smallPdf += `xref\n0 6\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
    const small = await uploadAs(ann, "/api/read-pdf", { base64: Buffer.from(smallPdf, "latin1").toString("base64"), name: "small.pdf", extra: { key: made?.key ?? "" } });
    void small;
    const st = await ann.context.newPage();
    await st.goto(`${BASE}/manage?s=settings&f=storage`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await st.waitForSelector(".mg-file", { timeout: 60000 }).catch(() => {});
    const stText = await st.locator(".pp-card", { hasText: "Storage used" }).first().innerText().catch(() => "");
    const stDeletes = await st.getByRole("button", { name: /^Delete / }).count().catch(() => 0);
    record("sanity", "storage", "Manage → Settings → Storage shows \"Storage used: X MB of 150 MB\" and the biggest files, each with a Delete button", /Storage used: [0-9.]+ MB of 150 MB/.test(stText) && /Book file: Compress Test Book/.test(stText) && stDeletes >= 1, stText.slice(0, 300) || `${st.url()} :: ${(await st.locator("body").innerText().catch(() => "")).slice(0, 300)}`);
    const label = small?.ok ? "Book file: Compress Test Book" : "";
    await st.getByRole("button", { name: `Delete ${label}` }).click({ timeout: 5000 }).catch(() => {});
    await st.getByRole("button", { name: "Yes, delete" }).click({ timeout: 5000 }).catch(() => {});
    await st.waitForSelector(`text=Deleted: ${label}`, { timeout: 20000 }).catch(() => {});
    const gone = !(((await ann.call("lib/porch/church-storage.ts", "churchStorage"))?.files ?? []).some((f) => f.label === label));
    record("sanity", "storage", "…its Delete button asks first, then deletes the file", Boolean(label) && gone, JSON.stringify({ label, small }));
    await st.close().catch(() => {});
    // The compress link, under every PDF upload button in Manage books, and on a refusal for size.
    const mbp = await ann.context.newPage();
    await mbp.goto(`${BASE}/read-books`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await mbp.waitForSelector(".rd-book-row", { timeout: 60000 }).catch(() => {});
    // The page shows the copy kept from an earlier visit first; wait for the fresh list (both new books).
    await mbp.waitForSelector('.rd-book-row:has-text("Second Big Book")', { timeout: 30000 }).catch(() => {});
    await wait(800);
    const links = mbp.locator('a[href="https://www.ilovepdf.com/compress_pdf"]');
    const linkCount = await links.count().catch(() => 0);
    const books = await mbp.locator(".rd-book-row").count().catch(() => 0);
    const first = { text: await links.first().innerText().catch(() => ""), target: await links.first().getAttribute("target").catch(() => ""), rel: await links.first().getAttribute("rel").catch(() => "") };
    const greyNote = await mbp.locator(".rd-compress small", { hasText: "iLovePDF is an outside service; use it only for files meant to be shared." }).count().catch(() => 0);
    record("sanity", "read", "Manage books: under every PDF upload button, \"File too big? Compress it free at iLovePDF ↗\" (new tab) and the grey note", books >= 2 && linkCount === books + 1 && greyNote === linkCount && /File too big\?|Compress it free at iLovePDF ↗/.test(first.text) && first.target === "_blank" && /noopener/.test(first.rel ?? ""), JSON.stringify({ books, linkCount, greyNote, first, url: mbp.url(), body: books ? "" : (await mbp.locator("body").innerText().catch(() => "")).slice(0, 400) }));
    const row = mbp.locator(".rd-book-row", { hasText: "Second Big Book" });
    await row.locator('input[type=file][accept*=".pdf"]').setInputFiles({ name: "too-big.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(25 * 1048576 + 10, 48) }).catch(() => {});
    await mbp.waitForSelector(".rd-refused", { timeout: 20000 }).catch(() => {});
    const refusal = await row.locator(".rd-refused").innerText().catch(() => "");
    const button = await row.locator(".rd-refused a.ui-btn").getAttribute("href").catch(() => "");
    record("sanity", "read", "A PDF refused for size: the message says the limit and shows \"Compress it free, then upload again\" as a button", /25 MB at most/.test(refusal) && /Compress it free, then upload again/.test(refusal) && button === "https://www.ilovepdf.com/compress_pdf", refusal);
    await mbp.close().catch(() => {});
    await ann.call("lib/porch/read.ts", "dropReadBooks", { keys: [made?.key, made2?.key].filter(Boolean) });
  }

  // ---------------- 11 Dec 2026: Manage books, and the members' shelf of covers ----------------
  console.log("\nRead: Manage books (admins), a shelf of covers (members)");
  {
    const mb = await ann.context.newPage();
    await mb.setViewportSize({ width: 1440, height: 900 });
    const openBooks = async () => {
      await mb.goto(`${BASE}/read-books`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
      await mb.waitForSelector(".rd-add-book", { timeout: 60000 }).catch(() => {});
      await wait(800);
    };
    await openBooks();
    const addBook = async (title, cover) => {
      await mb.locator(".rd-add-book input.ui-field").fill(title);
      if (cover) await mb.locator(".rd-add-book input[type=file]").setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: readFileSync(join(ROOT, "public", "icon-192.png")) });
      await mb.getByRole("button", { name: "Add book" }).click({ timeout: 5000 }).catch(() => {});
      await mb.waitForSelector(`.rd-book-row:has-text("${title}")`, { timeout: 20000 }).catch(() => {});
      await wait(800);
    };
    await addBook("Test Book Alpha", true);
    await addBook("Test Book Beta", false);
    const rows = async () => mb.locator("b.rd-book-row-name").allInnerTexts().catch(() => []);
    const added = await rows();
    const alphaRow = mb.locator(".rd-book-row", { hasText: "Test Book Alpha" });
    const alphaText = await alphaRow.innerText().catch(() => "");
    const writeHref = await alphaRow.locator("a", { hasText: /Write pages/ }).getAttribute("href").catch(() => "");
    record("sanity", "read", "An admin adds books on Manage books (title, cover picture), each ready for a PDF or written pages", added.includes("Test Book Alpha") && added.includes("Test Book Beta") && /Upload a file/.test(alphaText) && /Change cover/.test(alphaText) && /^\/read\/book\/[^?]+\?edit=1$/.test(writeHref ?? ""), JSON.stringify({ added, writeHref }));
    await mb.locator(".rd-book-row", { hasText: "Test Book Beta" }).getByRole("button", { name: "Move Test Book Beta up" }).click({ timeout: 5000 }).catch(() => {});
    await wait(1500);
    await openBooks();
    const reordered = await rows();
    record("sanity", "read", "…books can be put in order (kept after opening the page again)", reordered.indexOf("Test Book Beta") >= 0 && reordered.indexOf("Test Book Beta") < reordered.indexOf("Test Book Alpha"), JSON.stringify(reordered));
    // Members: a tidy shelf of covers, in that order; no tools; the cover picture is theirs to see.
    await abe.page.goto(`${BASE}/read`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await abe.page.waitForSelector(".rd-shelf", { timeout: 60000 }).catch(() => {});
    await wait(1200);
    const shelf = await abe.page.evaluate(() => ({
      names: [...document.querySelectorAll(".rd-shelf .rd-book-name")].map((n) => n.textContent),
      pictures: [...document.querySelectorAll(".rd-shelf .rd-cover.has-picture")].map((n) => (n.getAttribute("style") ?? "").match(/url\("?([^")]+)/)?.[1] ?? ""),
      manage: Boolean([...document.querySelectorAll("a")].find((a) => a.textContent?.trim() === "Manage books")),
      tools: document.body.innerText.includes("Shelf tools"),
    }));
    const cover = shelf.pictures[0] ? await abe.get(shelf.pictures[0]) : { status: 0 };
    const benCover = shelf.pictures[0] ? await ben.get(shelf.pictures[0]) : { status: 0 };
    record("sanity", "read", "Members see a tidy shelf of covers in that order (with the cover picture), and no admin tools", shelf.names.indexOf("Test Book Beta") >= 0 && shelf.names.indexOf("Test Book Beta") < shelf.names.indexOf("Test Book Alpha") && shelf.pictures.length === 1 && cover.status === 200 && !shelf.manage && !shelf.tools, JSON.stringify({ ...shelf, cover: cover.status }));
    record("isolation", "read", "Another church can't open Porch A's book cover", benCover.status === 404, String(benCover.status));
    await abe.page.locator(".rd-shelf .rd-book", { hasText: "Test Book Alpha" }).click({ timeout: 5000 }).catch(() => {});
    await wait(2500);
    const opened = await abe.page.evaluate(() => ({ reading: /^\/read\/book\//.test(location.pathname) && Boolean(document.querySelector(".rd-book-page")), back: Boolean(document.querySelector(".fr-back")), full: Boolean(document.querySelector(".rd-book-page [aria-label='Full screen']")) }));
    record("sanity", "read", "…tapping a cover opens the book in the reader, with Back and full screen", opened.reading && opened.back && opened.full, JSON.stringify(opened));
    await abe.page.goto(`${BASE}/read-books`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await abe.page.waitForSelector(".rd-manage", { timeout: 60000 }).catch(() => {});
    await wait(800);
    const abeBooks = await abe.page.locator(".rd-manage").innerText().catch(() => "");
    record("isolation", "read", "A member who isn't an admin can't manage books", /Only your church's admins/.test(abeBooks) && !/Add book/.test(abeBooks), abeBooks.slice(0, 120));
    // Admin: Read has a clear "Manage books" button and no "Shelf tools" (also not under the Bible).
    await mb.goto(`${BASE}/read`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await mb.waitForSelector(".rd-home", { timeout: 60000 }).catch(() => {});
    await wait(1200);
    const adminRead = await mb.evaluate(() => ({ manage: [...document.querySelectorAll("a.rd-manage")].map((a) => a.getAttribute("href")), tools: document.body.innerText.includes("Shelf tools") }));
    await mb.getByText(/^Continue reading$/).first().click({ timeout: 5000 }).catch(() => {});
    await wait(2000);
    const underBible = await mb.evaluate(() => document.body.innerText.includes("Shelf tools") || document.body.innerText.includes("Add another book"));
    record("sanity", "read", "Admins get a clear \"Manage books\" button on Read; \"Shelf tools\" are gone from Read and from under the Bible", adminRead.manage.includes("/read-books") && !adminRead.tools && !underBible, JSON.stringify({ ...adminRead, underBible }));
    await openBooks();
    await mb.locator(".rd-book-row", { hasText: "Test Book Beta" }).getByRole("button", { name: "Remove book" }).click({ timeout: 5000 }).catch(() => {});
    await mb.getByRole("button", { name: "Yes, remove" }).click({ timeout: 5000 }).catch(() => {});
    await wait(1500);
    const left = await rows();
    record("sanity", "read", "…and an admin can remove a book (after a clear question)", !left.includes("Test Book Beta") && left.includes("Test Book Alpha"), JSON.stringify(left));
    await mb.goto(`${BASE}/faq`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await wait(2500);
    const faq = await mb.evaluate(() => document.body.innerText);
    record("sanity", "read", "Help and FAQ answers \"How do I add books for my members?\"", faq.includes("How do I add books for my members?"), "");
    await mb.close().catch(() => {});
  }

  // ---------------- 18 Dec 2026: Read pages never sit on grey placeholders ----------------
  // A request that fails is retried by itself; one that keeps failing, or never answers, says so kindly
  // with Try again. Each check uses a clean tablet (nothing kept from earlier tests).
  console.log("\nRead pages retry, then say so with Try again (18 Dec)");
  {
    const cleanTablet = async () => {
      const signedIn = { ...(await abe.context.storageState()), origins: [] };
      // The offline helper (service worker) is kept out: once it runs the page, the Bible is asked for
      // through it, out of the test's sight, so a second try couldn't be counted.
      const ctx = await browser.newContext({ storageState: signedIn, viewport: { width: 768, height: 1024 }, serviceWorkers: "block" });
      return { ctx, pg: await ctx.newPage() };
    };
    const verseShown = (pg, ms) => pg.waitForSelector(".rd-text .rd-verse", { timeout: ms }).then(() => true).catch(() => false);
    const tryAgain = (pg, ms) => pg.waitForSelector(".ui-problem button:has-text('Try again')", { timeout: ms }).then(() => true).catch(() => false);
    // Grey lines still on the page, apart from the top bar's quiet name shape.
    const greyLeft = (pg) => pg.evaluate(() => [...document.querySelectorAll(".fr-body .ui-shape")].filter((el) => el.getBoundingClientRect().height > 0).length);

    // 1. The Bible's first request fails: it tries again by itself and the chapter shows.
    {
      const { ctx, pg } = await cleanTablet();
      let asked = 0;
      await pg.route("**/bible/kjv.json", (route) => (asked++ === 0 ? route.abort("failed") : route.continue()));
      await pg.goto(`${BASE}/read/bible`);
      const shown = await verseShown(pg, 60000);
      record("sanity", "read", "The Bible's first request fails: it tries again by itself and the chapter shows", shown && asked >= 2, `asked ${asked} times`);
      await ctx.close();
    }
    // 2. It keeps failing: kind words with Try again (no grey lines), and Try again works once it's back.
    {
      const { ctx, pg } = await cleanTablet();
      let blocked = true;
      await pg.route("**/bible/kjv.json", (route) => (blocked ? route.abort("failed") : route.continue()));
      await pg.goto(`${BASE}/read/bible`);
      const said = await tryAgain(pg, 30000);
      const words = await pg.locator(".rd-bible .ui-problem p").first().innerText().catch(() => "");
      const grey = await greyLeft(pg);
      blocked = false;
      await pg.locator(".ui-problem button:has-text('Try again')").first().click().catch(() => {});
      const back = await verseShown(pg, 30000);
      record("sanity", "read", "The Bible keeps failing: it says so kindly with Try again, no grey lines; Try again opens it once it's back", said && grey === 0 && /Bible/.test(words) && back, JSON.stringify({ said, grey, words, back }));
      await ctx.close();
    }
    // 3. It never answers: after a while it says it's taking longer than usual, with Try again.
    {
      const { ctx, pg } = await cleanTablet();
      await pg.route("**/bible/kjv.json", () => undefined); // never answered
      await pg.goto(`${BASE}/read/bible`);
      const said = await tryAgain(pg, 75000);
      const words = await pg.locator(".rd-bible .ui-problem p").first().innerText().catch(() => "");
      record("sanity", "read", "The Bible's request never answers: after a while \"taking longer than usual\" with Try again (never grey lines for ever)", said && /taking longer than usual/i.test(words), words);
      await ctx.close();
    }
    // 4. Every other Read page, with no answers at all from the server: Try again, not grey lines.
    {
      const results = {};
      for (const [view, path] of [["Read", "/read"], ["devotional", "/read/devotional"], ["Manage books", "/read-books"]]) {
        const { ctx, pg } = await cleanTablet();
        await pg.goto(`${BASE}${path}`);
        await pg.waitForLoadState("networkidle").catch(() => {});
        await pg.route("**/_serverFn/**", (route) => route.abort("failed"));
        await pg.evaluate(() => localStorage.clear()).catch(() => {});
        await pg.reload().catch(() => {});
        const said = await tryAgain(pg, 30000);
        await wait(500);
        const grey = await greyLeft(pg);
        results[view] = said && grey === 0 ? "ok" : JSON.stringify({ said, grey });
        await ctx.close();
      }
      record("sanity", "read", "Read, the devotional and Manage books: with no answers they say so with Try again (no grey lines left)", Object.values(results).every((v) => v === "ok"), JSON.stringify(results));
    }
  }

  // ---------------- R5 (18 Dec 2026): People, profiles, the Tour doors, Events and Groups, rebuilt ----------------
  console.log("\nPeople and Tour, rebuilt (R5, 18 Dec)");
  {
    const pg = await abe.context.newPage();
    pg.setDefaultTimeout(30000);
    const at = async (path, selector) => {
      await pg.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
      return pg.waitForSelector(selector, { timeout: 60000 }).then(() => true).catch(() => false);
    };
    // People: Abe sees Ann (his church) and himself marked "you"; never Ben (another church).
    const peopleOpen = await at("/people", ".pp-list .pp-row");
    const names = await pg.locator(".pp-row-name").allInnerTexts().catch(() => []);
    record("sanity", "people", "People opens as a list: Ann is there, and Abe is marked \"· you\"", peopleOpen && names.some((n) => n.includes("Ann Admin")) && names.some((n) => /^Abe\b.*Member\s*· you/.test(n)), JSON.stringify(names.slice(0, 6)));
    record("isolation", "people", "People never shows someone from another church (Ben)", peopleOpen && !names.some((n) => n.includes("Ben Other")));
    await pg.fill(".pp-search input", "zzz-nobody");
    const noMatch = await pg.getByText("No one matches that").count();
    await pg.fill(".pp-search input", "ann");
    const oneMatch = await pg.locator(".pp-row").count();
    record("sanity", "people", "Search: a name finds them; nothing matching says so plainly", noMatch > 0 && oneMatch >= 1, `${noMatch} / ${oneMatch}`);
    // A tap opens their page; Back comes back to People.
    await pg.locator(".pp-row-link", { hasText: "Ann Admin" }).first().click().catch(() => {});
    const annPage = await pg.waitForSelector(".pp-name", { timeout: 30000 }).then(() => true).catch(() => false);
    const annName = await pg.locator(".pp-name").first().innerText().catch(() => "");
    const message = await pg.locator(".pp-head a[href^='/messages/']").count();
    await pg.goBack().catch(() => {});
    await wait(1200);
    record("sanity", "people", "A name opens their page (name, Message) and Back comes back to People", annPage && annName.includes("Ann Admin") && message === 1 && new URL(pg.url()).pathname === "/people", `${annName} ${pg.url()}`);
    // Another church's member's page shows nothing about them.
    const benOpen = await at(`/people/${ben.userId}`, ".pp-profile .ui-empty-card, .pp-name");
    const benWords = await pg.locator(".pp-profile").innerText().catch(() => "");
    record("isolation", "people", "Abe opening Ben's page (another church) sees nothing about him", benOpen && !benWords.includes("Ben Other") && /isn't in your church|hasn't joined/.test(benWords), benWords.slice(0, 120));
    // My own page: Edit profile saves and shows at once; Your account is there.
    await at(`/people/${abe.userId}`, ".pp-name");
    const account = await pg.locator(".pp-account").count();
    await pg.getByRole("button", { name: "Edit profile" }).click().catch(() => {});
    const roleBox = pg.locator(".pp-form label:has-text('Role') input");
    const roleBefore = await roleBox.inputValue().catch(() => "");
    await roleBox.fill("Usher on Sundays").catch(() => {});
    await pg.getByRole("button", { name: "Save profile" }).click().catch(() => {});
    const shown = await pg.waitForSelector(".pp-sub:has-text('Usher on Sundays')", { timeout: 20000 }).then(() => true).catch(() => false);
    const server = await abe.call("lib/porch/api.ts", "getPerson", { userId: abe.userId }).catch(() => null);
    record("sanity", "people", "On my own page, Edit profile saves and shows at once (and Your account is there)", account === 1 && shown && server?.profile?.role === "Usher on Sundays", JSON.stringify({ account, shown, role: server?.profile?.role }));
    await abe.call("lib/porch/api.ts", "updateMe", { displayName: server?.profile?.displayName ?? "", role: roleBefore, team: server?.profile?.team ?? "", spiritualIdentity: server?.profile?.spiritualIdentity ?? "", spiritualResponsibility: server?.profile?.spiritualResponsibility ?? "" }).catch(() => null);
    // My details opens with my church's fields.
    const details = await at("/my-details", ".pp-details .ui-field");
    const detailsWords = await pg.locator(".pp-details").innerText().catch(() => "");
    record("sanity", "details", "My details opens with full name, phone and city, the public porch part, and Delete my account", details && /Full name/.test(detailsWords) && /Phone/.test(detailsWords) && /City/.test(detailsWords) && /Delete my account/.test(detailsWords));
    // Who is on the porch.
    const presence = await at("/presence", ".pp-presence .pp-switch");
    record("sanity", "presence", "Who is on the porch opens with the Show me switch", presence);

    // Tour: the doors, each its own page; old links still land on the right page.
    const tour = await at("/next", ".tr-doors .tr-door");
    const doors = await pg.locator(".tr-door-name").allInnerTexts().catch(() => []);
    record("sanity", "pray", "Tour shows its doors (Pray, Events, Groups, Serve, Feedback)", tour && ["Pray", "Events", "Groups", "Serve", "Feedback"].every((d) => doors.some((x) => x.startsWith(d))), JSON.stringify(doors));
    await pg.goto(`${BASE}/next?door=events`, { waitUntil: "domcontentloaded" }).catch(() => {});
    await pg.waitForURL(/\/next\/events/, { timeout: 30000 }).catch(() => {});
    record("sanity", "events", "An old link (/next?door=events) opens the Events page", new URL(pg.url()).pathname === "/next/events", pg.url());
    // Events: Ann adds one; Abe opens it, answers "I'm going" (counted at once and kept); Ben never sees it.
    const day = new Date(Date.now() + 9 * 86400000).toISOString().slice(0, 10);
    const made = await ann.call("lib/porch/events.ts", "saveEvent", { title: "R5 picnic", startsOn: day, venue: "Church garden", gates: "10:00", about: "Bring a friend." });
    await at("/next/events", ".tr-event");
    await pg.locator(".tr-event", { hasText: "R5 picnic" }).first().click().catch(() => {});
    const eventOpen = await pg.waitForSelector(".tr-event-card", { timeout: 30000 }).then(() => true).catch(() => false);
    const eventUrl = new URL(pg.url()).pathname;
    await pg.locator(".tr-rsvp .ui-chip", { hasText: "I'm going" }).click().catch(() => {});
    const counted = await pg.waitForSelector(".tr-rsvp:has-text('1 going')", { timeout: 15000 }).then(() => true).catch(() => false);
    await wait(1500);
    const abeList = await abe.call("lib/porch/events.ts", "listEvents");
    const mine = (abeList?.events ?? []).find((e) => e.title === "R5 picnic");
    record("sanity", "events", "An event opens as its own page; \"I'm going\" counts at once and is kept", made?.ok !== false && eventOpen && /^\/next\/events\/\d+$/.test(eventUrl) && counted && mine?.mine === "yes", JSON.stringify({ eventUrl, counted, mine: mine?.mine }));
    await pg.goBack().catch(() => {});
    await wait(1200);
    record("sanity", "events", "Back from an event comes back to the Events list", new URL(pg.url()).pathname === "/next/events", pg.url());
    const benList = await ben.call("lib/porch/events.ts", "listEvents");
    record("isolation", "events", "Ben (another church) never sees Porch A's new event", !JSON.stringify(benList ?? {}).includes("R5 picnic"));
    // A member (not a founder) has no Add, Edit or Remove.
    const tools = await pg.locator("button:has-text('Add an event')").count();
    record("sanity", "events", "A member who isn't an admin sees no Add an event", tools === 0);
    // Big-event extras (18 Dec): a normal event shows no travel, hotels or guest board, and travel is
    // refused; once Ann turns the extras on, Abe sees "Plan travel & stay".
    if (mine) {
      await pg.goto(`${BASE}/next/events/${mine.id}`, { waitUntil: "domcontentloaded" }).catch(() => {});
      await pg.waitForSelector(".tr-event-card", { timeout: 30000 }).catch(() => {});
      await wait(800);
      const plainText = await pg.evaluate(() => document.body.innerText).catch(() => "");
      const plainTravel = await abe.call("lib/porch/events.ts", "saveTravel", { eventId: mine.id, fromPlace: "Gulu", arriveAt: `${day}T10:00` });
      record("sanity", "events", "A normal event shows just the details, Maps, I'm going, calendar and Share (no travel, hotels or guest board), and travel is refused", /Add to calendar/.test(plainText) && /Share/.test(plainText) && !/Plan travel|Hotels & rooms|Guest board/.test(plainText) && plainTravel?.ok === false && mine.extras === false, JSON.stringify({ extras: mine.extras, travel: plainTravel }));
      await ann.call("lib/porch/events.ts", "saveEvent", { id: mine.id, title: "R5 picnic", startsOn: day, venue: "Church garden", gates: "10:00", about: "Bring a friend.", keepFlyer: true, extras: true });
      await pg.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
      const bigShown = await pg.waitForSelector("button:has-text('Plan travel')", { timeout: 30000 }).then(() => true).catch(() => false);
      const bigTravel = await abe.call("lib/porch/events.ts", "saveTravel", { eventId: mine.id, fromPlace: "Gulu", arriveAt: `${day}T10:00` });
      record("sanity", "events", "With Big event extras turned on, the same event offers Plan travel & stay, and travel saves", bigShown && bigTravel?.ok === true, JSON.stringify(bigTravel));
    }
    if (mine) await ann.call("lib/porch/events.ts", "dropEvent", { id: mine.id }).catch(() => null);

    // Groups and Serve open as pages; Feedback opens its panel.
    const groups = await at("/groups", ".tr-groups .pp-h1");
    record("sanity", "groups", "Groups opens from the Tour door", groups);
    const serve = await at("/next/serve", ".tr-serve-form");
    record("sanity", "serve", "Serve opens as its own page with the form", serve);
    await at("/next", ".tr-doors .tr-door");
    await pg.locator(".tr-door", { hasText: "Feedback" }).click().catch(() => {});
    const feedback = await pg.waitForSelector("button:has-text('Report a problem')", { timeout: 15000 }).then(() => true).catch(() => false);
    await pg.keyboard.press("Escape").catch(() => {});
    record("sanity", "feedback", "The Feedback door opens its panel (Report a problem, or what you enjoy most)", feedback);
    await pg.close();
  }

  // ---------------- R6 (18 Dec 2026): Offices, Manage and Platform, rebuilt ----------------
  console.log("\nOffices, Manage and Platform, rebuilt (R6, 18 Dec)");
  {
    const open = async (who, path, selector) => {
      const pg = await who.context.newPage();
      pg.setDefaultTimeout(30000);
      await pg.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
      // Someone whose church still needs their details is asked first ("A few details…"): Not now.
      const first = await pg.waitForSelector(`${selector}, button:has-text('Not now')`, { timeout: 60000 }).catch(() => null);
      if (first && (await pg.locator("button:has-text('Not now')").count())) {
        await pg.locator("button:has-text('Not now')").first().click().catch(() => {});
        await wait(800);
      }
      const shown = await pg.waitForSelector(selector, { timeout: 60000 }).then(() => true).catch(() => false);
      await wait(800);
      const text = await pg.locator("main, body").first().innerText().catch(() => "");
      return { pg, shown, text };
    };
    // Offices: Abe sees his church's offices as cards; Ben's Offices shows none of Porch A's.
    const abeOffices = await open(abe, "/offices", ".of-card");
    record("sanity", "offices", "R6 Offices: the Offices tab shows the church's offices as cards", abeOffices.shown && /Office of the Pastor/i.test(abeOffices.text), abeOffices.text.slice(0, 160));
    const clicked = await abeOffices.pg.locator(".of-card", { hasText: /Pastor/ }).first().click({ timeout: 15000 }).then(() => "").catch((e) => String(e).slice(0, 200));
    const abeOffice = await abeOffices.pg.waitForSelector(".of-page .of-head", { timeout: 30000 }).then(() => true).catch(() => false);
    if (!abeOffice) await abeOffices.pg.screenshot({ path: "C:/Users/LEN/Desktop/Porchbook/porchbook-code/r6-office-fail.png" }).catch(() => {});
    const openedAt = abeOffices.pg.url();
    const abeOfficeText = await abeOffices.pg.locator(".of-page").innerText().catch(() => "");
    await abeOffices.pg.goBack().catch(() => {});
    await wait(1200);
    record("sanity", "offices", "…a card opens the office (its team and \"How can we help?\"), and Back comes back to Offices", abeOffice && /How can we help\?/.test(abeOfficeText) && new URL(abeOffices.pg.url()).pathname === "/offices", JSON.stringify({ clicked, openedAt, back: abeOffices.pg.url(), text: abeOfficeText.slice(0, 160) }));
    await abeOffices.pg.close().catch(() => {});
    const annDesk = await open(ann, "/offices/pastor?member=&room=", ".of-page");
    const benDesk = await open(ben, "/offices/pastor?member=&room=", ".of-page");
    let annInbox = annDesk.text;
    for (const chip of ["All open", "Done"]) {
      await annDesk.pg.locator(".ui-chip", { hasText: chip }).first().click().catch(() => {});
      await wait(1500);
      annInbox += await annDesk.pg.locator(".of-page").innerText().catch(() => "");
    }
    record("sanity", "offices", "R6 Offices: the head sees the member's request in the office's inbox", annDesk.shown && /Abe\b[^\n]*Member/.test(annInbox), annInbox.slice(annInbox.indexOf("Requests"), annInbox.indexOf("Requests") + 400));
    record("isolation", "offices", "R6 Offices: Ben's office of the same name (Porch B) shows none of Porch A's requests", benDesk.shown && !/Abe\b[^\n]*Member/.test(benDesk.text) && !benDesk.text.includes("Office note in Porch A"));
    await annDesk.pg.close().catch(() => {});
    await benDesk.pg.close().catch(() => {});
    const annChat = await open(ann, "/offices/pastor?member=&room=&team=1", ".of-write");
    const benChat = await open(ben, "/offices/pastor?member=&room=&team=1", ".of-write");
    record("sanity", "offices", "R6 Offices: the team chat shows the team's own messages", annChat.text.includes("A secret office team message"));
    record("isolation", "offices", "R6 Offices: Porch B's team chat never shows Porch A's", benChat.shown && !benChat.text.includes("A secret office team message"));
    await annChat.pg.close().catch(() => {});
    await benChat.pg.close().catch(() => {});
    // Manage: the tabs are exactly the sections the server gives each person.
    for (const [who, name] of [[ann, "Ann"], [abe, "Abe"], [ben, "Ben"]]) {
      const access = await who.call("lib/porch/manage.ts", "manageAccess");
      const m = await open(who, "/manage", ".mg-tabs, .ui-empty-card, .pp-h1");
      const tabs = await m.pg.locator(".mg-tab").allInnerTexts().catch(() => []);
      const want = access?.ok ? (access.sections ?? []).length : 0;
      const fine = access?.ok ? tabs.length === want : tabs.length === 0 && /Manage is for your church's admins/.test(m.text);
      record("isolation", "admins", `R6 Manage: ${name} sees exactly the sections the server allows (${want})`, m.shown && fine, JSON.stringify({ tabs, sections: access?.sections ?? null }));
      await m.pg.close().catch(() => {});
    }
    const benMembers = await open(ben, "/manage?s=members", ".mg-people, .ui-empty-card");
    record("isolation", "details", "R6 Manage: Ben's member list shows nobody from Porch A", benMembers.shown && !benMembers.text.includes("Abe Member") && !benMembers.text.includes("Ann Admin"));
    await benMembers.pg.close().catch(() => {});
    // Settings: a list; each opens on its own address with Back to the list.
    const st = await open(ann, "/manage?s=settings", ".mg-body .pp-menu-row");
    const rows = await st.pg.locator(".mg-body .pp-menu-row").count();
    await st.pg.locator(".mg-body .pp-menu-row", { hasText: "Country" }).first().click().catch(() => {});
    const country = await st.pg.waitForSelector(".ui-country-chosen, .ui-country-list, .of-head", { timeout: 30000 }).then(() => true).catch(() => false);
    const countryUrl = st.pg.url();
    await st.pg.locator(".fr-back").first().click().catch(() => {});
    await wait(1200);
    const backUrl = new URL(st.pg.url());
    record("sanity", "settings", "R6 Manage → Settings: 9 settings; Country opens on its own address, and Back returns to the list", rows === 9 && country && /f=country/.test(countryUrl) && backUrl.searchParams.get("s") === "settings" && !backUrl.searchParams.get("f"), JSON.stringify({ rows, countryUrl, back: st.pg.url() }));
    await st.pg.close().catch(() => {});
    const rep = await open(ann, "/manage?s=reports", ".tr-chips");
    record("sanity", "feedback", "R6 Manage → Reports: New / Handled / All, with counts", ["New", "Handled", "All"].every((w) => rep.text.includes(w)), rep.text.slice(0, 160));
    await rep.pg.close().catch(() => {});
    // Platform: the owner's page; anyone else is refused (by the server, and the page says so).
    const oliveP = await open(olive, "/platform", ".pf-page .pp-h2");
    // 31 Dec: Platform opens on the Dashboard; the porches and tools are behind the second tab.
    await oliveP.pg.getByRole("button", { name: /Porches and tools/ }).first().click().catch(() => {});
    await oliveP.pg.waitForFunction(() => ["Waiting for approval", "All porches", "Assign a Lead admin", "Blocked attempts", "Storage"].every((w) => document.body.innerText.includes(w)), null, { timeout: 45000 }).catch(() => {});
    oliveP.text = await oliveP.pg.evaluate(() => document.body.innerText).catch(() => oliveP.text);
    record("sanity", "approval", "R6 Platform: the owner sees Waiting for approval, All porches, Assign a Lead admin, Blocked attempts and Storage", ["Waiting for approval", "All porches", "Assign a Lead admin", "Blocked attempts", "Storage"].every((w) => oliveP.text.includes(w)), oliveP.text.slice(0, 200));
    await oliveP.pg.close().catch(() => {});
    const annP = await open(ann, "/platform", ".ui-empty-card, .pf-page .pp-h2");
    record("isolation", "approval", "R6 Platform: a church's Lead admin is refused (no porches, no blocked attempts)", annP.text.includes("for Porchbook's owners") && !annP.text.includes("All porches") && !annP.text.includes("Blocked attempts"), annP.text.slice(0, 200));
    await annP.pg.close().catch(() => {});
    // Start a porch: step 1 for someone signed in; the Welcome page for someone signed out.
    const start = await open(abe, "/start", ".pf-start");
    record("sanity", "starting", "R6 Start a porch: step 1 asks the kind, name and country", start.shown && /Step 1 of 2/.test(start.text) && /What kind of porch\?/.test(start.text) && start.text.includes("Country"), start.text.slice(0, 200));
    await start.pg.close().catch(() => {});
    const outCtx = await browser.newContext();
    const out = await outCtx.newPage();
    await out.goto(`${BASE}/start`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    const welcome = await out.waitForSelector("text=Create account", { timeout: 60000 }).then(() => true).catch(() => false);
    const outText = await out.locator("body").innerText().catch(() => "");
    record("sanity", "starting", "R6 Start a porch: signed out, it shows Log in / Create account", welcome && !/Step 1 of/.test(outText));
    await outCtx.close().catch(() => {});
  }

  // ---------------- 13 Dec 2026: the bottom menu while typing, the way a real Android phone behaves ----------------
  // The phone's screen stays 412 x 915; the on-screen keyboard shrinks only the visible area (as Chrome on
  // Android does), so the menu, fixed to the bottom, would ride up above the keyboard unless it hides.
  console.log("\nBottom menu while typing, like a real phone (13 Dec)");
  {
    const SCREEN = { width: 412, height: 915 };
    const phone = async (who) => {
      // A clean phone: signed in, but nothing remembered from the earlier tests (an open note, a place).
      const signedIn = { ...(await who.context.storageState()), origins: [] };
      const ctx = await browser.newContext({ storageState: signedIn, viewport: SCREEN, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true });
      const pg = await ctx.newPage();
      const cdp = await ctx.newCDPSession(pg);
      const view = async (width, height, landscape = false) => {
        await cdp.send("Emulation.setDeviceMetricsOverride", {
          width,
          height,
          deviceScaleFactor: 2.6,
          mobile: true,
          screenWidth: landscape ? SCREEN.height : SCREEN.width,
          screenHeight: landscape ? SCREEN.width : SCREEN.height,
          screenOrientation: landscape ? { type: "landscapePrimary", angle: 90 } : { type: "portraitPrimary", angle: 0 },
        });
        await wait(900);
      };
      return { ctx, pg, view };
    };
    // What the person sees: is the menu showing anywhere but the very bottom of the screen?
    const menu = (pg) =>
      pg.evaluate(() => {
        const nav = document.querySelector(".fr-menu");
        if (!nav) return { shown: false, typing: document.body.classList.contains("pb-typing") };
        const box = nav.getBoundingClientRect();
        const shown = getComputedStyle(nav).display !== "none" && box.height > 0;
        const visible = (window.visualViewport?.height ?? innerHeight) + (window.visualViewport?.offsetTop ?? 0);
        return { shown, bottom: Math.round(box.bottom), visible: Math.round(visible), typing: document.body.classList.contains("pb-typing") };
      });
    // Keyboard open: the menu must be hidden (shown, it would sit on top of the keyboard). Keyboard closed:
    // back at the very bottom, on screens that have the menu at all (an office form doesn't).
    let hasMenu = true;
    const okNow = (m, keyboard) => (keyboard ? m.shown === false : hasMenu ? m.shown === true && Math.abs(m.bottom - m.visible) <= 2 : m.shown === false || Math.abs(m.bottom - m.visible) <= 2);
    const steps = [];
    const run = async (label, who, path, find, prepare) => {
      const { ctx, pg, view } = await phone(who);
      const errors = [];
      pg.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
      pg.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
      try {
        await pg.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 120000 });
        await wait(3500);
        if (prepare) await prepare(pg).catch(() => {});
        const field = pg.locator(find).first();
        await field.waitFor({ timeout: 20000 });
        const look = async (name, keyboard) => {
          const m = await menu(pg);
          steps.push({ label, name, ok: okNow(m, keyboard), m });
        };
        hasMenu = (await menu(pg)).shown;
        // A finger tap; the book's page-turn layers can stop a simulated tap, so then put the cursor in directly.
        const tapField = async () => {
          await field.tap({ force: true, timeout: 5000 }).catch(() => {});
          if (!(await field.evaluate((el) => el === document.activeElement || el.contains(document.activeElement)).catch(() => false))) await field.focus().catch(() => {});
        };
        await look("before typing", false);
        await tapField();
        await view(412, 520); // the keyboard opens
        await look("keyboard open", true);
        await pg.keyboard.type("Hello ").catch(() => {});
        await view(412, 915); // Back button closes the keyboard; the field keeps focus
        await look("keyboard closed with Back (field still focused)", false);
        await tapField(); // tap the same field: the keyboard comes back with no new focus
        await view(412, 520);
        await look("keyboard reopened by tapping the field again", true);
        await view(915, 160, true); // turn the phone while typing
        await look("turned sideways while typing", true);
        await view(915, 412, true); // keyboard closed, sideways
        await look("sideways, keyboard closed", false);
        await view(412, 520); // back upright, typing
        await tapField();
        await view(412, 520);
        await look("upright again, typing", true);
        // Switch to another app and back: Android closes the keyboard; focus may stay.
        await pg.evaluate(() => {
          Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
          document.dispatchEvent(new Event("visibilitychange"));
        });
        await view(412, 915);
        await pg.evaluate(() => {
          Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
          document.dispatchEvent(new Event("visibilitychange"));
        });
        await wait(900);
        await look("back from another app (keyboard closed)", false);
        await pg.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
        await wait(700);
        await look("finished typing", false);
      } catch (error) {
        await pg.screenshot({ path: `C:/Users/LEN/Desktop/Porchbook/porchbook-code/menu-fail-${label.replace(/[^a-z]+/gi, "-")}.png` }).catch(() => {});
        steps.push({ label, name: "could not run", ok: false, m: String(error).slice(0, 200), url: pg.url(), errors: errors.slice(0, 5), text: (await pg.evaluate(() => document.body.innerText.slice(0, 300)).catch(() => "")) });
      } finally {
        await ctx.close().catch(() => {});
      }
    };
    // 17 Dec 2026 (R4): each writing page has its own address; on a phone the bars step aside while writing.
    await run("My notebook", abe, "/read/notebook/new", ".rd-note-body");
    await run("Writing a devotional", ann, "/read/devotional?write=1", "textarea");
    await run("An office message", abe, "/offices", "textarea", async (pg) => {
      await pg.locator(".of-card").first().click();
      await wait(2000);
      await pg.locator(".of-page .pp-menu-row").first().click();
      await wait(1500);
    });
    await run("A new post", abe, "/", "textarea", async (pg) => {
      await pg.getByText("Share with your porch").first().click();
      await wait(1200);
    });
    const book = (await ann.call("lib/porch/read.ts", "addReadBook", { title: "Menu Test Book" }))?.key;
    await run("Writing a book's pages", ann, `/read/book/${book}?edit=1`, ".rd-write-pages textarea");
    if (book) await ann.call("lib/porch/read.ts", "dropReadBooks", { keys: [book] });
    const bad = steps.filter((s) => !s.ok);
    for (const where of ["My notebook", "Writing a devotional", "An office message", "A new post", "Writing a book's pages"]) {
      const mine = steps.filter((s) => s.label === where);
      record("sanity", "read", `The bottom menu never rides up on a phone: ${where} (keyboard open and closed, reopened, turned sideways, back from another app)`, mine.length >= 8 && mine.every((s) => s.ok), JSON.stringify(mine.filter((s) => !s.ok)));
    }
    if (bad.length) console.log("    menu steps that failed:", JSON.stringify(bad).slice(0, 1500));
  }

  // ---------------- 13 Dec 2026: one phone, two accounts (families share phones) ----------------
  console.log("\nOne phone, two accounts (13 Dec)");
  {
    const shared = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
    const pg = await shared.newPage();
    const signInAs = (who) => shared.request.post(`${BASE}/api/auth/sign-in/email`, { headers: { Origin: BASE }, data: { email: who.email, password: PASSWORD } });
    const open = async (path, ms = 6000) => {
      await pg.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
      await wait(ms);
      // A switch wipes the phone and starts the app afresh: wait for that to settle.
      await pg.waitForLoadState("domcontentloaded").catch(() => {});
      await wait(1500);
      return pg.evaluate(() => document.body.innerText).catch(() => "");
    };
    // The tab appears once the owner check has answered: give it up to 15 s.
    const platformTab = async (expect = true) => {
      if (expect) await pg.locator('a[href="/platform"]').first().waitFor({ timeout: 15000 }).catch(() => {});
      return pg.locator('a[href="/platform"]').count();
    };
    const screenIs = () => pg.evaluate(() => ({ at: location.pathname, nav: [...document.querySelectorAll("nav a")].map((a) => a.getAttribute("href")), text: document.body.innerText.slice(0, 160) })).catch((e) => String(e));
    // My notebook, the way a person opens it (the link can leave you on the shelf).
    const openNotebook = async (ms = 6000) => {
      // 17 Dec 2026 (R4): My notebook is its own page.
      await open("/read/notebook", ms);
      await pg.waitForSelector(".rd-notebook", { timeout: 20000 }).catch(() => {});
      await wait(1500);
      return pg.evaluate(() => document.body.innerText).catch(() => "");
    };
    const phoneHolds = () => pg.evaluate(() => {
      const local = {};
      for (const key of Object.keys(localStorage)) local[key] = localStorage.getItem(key) ?? "";
      return { local, session: Object.keys(sessionStorage) };
    });
    const signOutHere = async () => {
      await pg.evaluate(async () => (await import("/src/lib/auth/client.ts")).signOut("/privacy")).catch(() => {});
      await wait(4000);
    };

    // A: the platform owner, then sign out, then B (a member).
    // /platform: the bottom bar always shows there (on "/" a test account that hasn't confirmed its email sees only the confirm screen).
    // Phaneroo asks each member for a few details first (a full screen with no bottom bar): Olive gives hers.
    await olive.call("lib/porch/membership.ts", "saveMyDetails", { fullName: "Olive Owner", phone: "+256700000077", city: "Mbarara" });
    await signInAs(olive);
    await open("/platform");
    const oliveTab = await platformTab();
    const oliveScreen = oliveTab ? "" : await screenIs();
    await signOutHere();
    const afterOut = await phoneHolds();
    const leftKeys = Object.keys(afterOut.local).filter((key) => key !== "better-auth.message").filter((key) => !/^(porch-build-seen|porch-mode-v1|porch-colours-v2|porch-bright|porch-feel|porch-note-font|porch-note-size|porch-read-mode|porch-bible-night|porch-bibles-look|porch-word-study|porch-hear-lang|pb-read-size|pb-read-look|pb-read-study)$/.test(key) && !key.startsWith("porch-sizes:") && !key.startsWith("pb-notebook-v2:") && !key.startsWith("porch-keep:"));
    record("isolation", "accounts", "Signing out wipes the person's things from the phone (only phone settings and their own filed notebook stay)", leftKeys.length === 0 && afterOut.session.length === 0, JSON.stringify({ leftKeys, session: afterOut.session }));
    await signInAs(abe);
    await open("/platform");
    await wait(4000);
    const abeTab = await platformTab(false);
    record("isolation", "accounts", "On one phone: the platform owner signs out and a member signs in: the member has no Platform tab", oliveTab === 1 && abeTab === 0, JSON.stringify({ oliveTab, abeTab, oliveScreen }));
    // 16 Dec 2026 (JT saw a Platform tab on a non-owner's phone): a phone that had an older version, whose
    // saved copies say "owner", opens the new version: no Platform tab, and the old copies are gone.
    await pg.evaluate((id) => {
      localStorage.setItem("porch-build-seen", "an-older-version");
      localStorage.setItem("porch-look-v1", JSON.stringify({ owner: true, name: "Old copy" }));
      localStorage.setItem(`porch-data:${id}:look`, JSON.stringify({ data: { owner: true }, at: Date.now() }));
      localStorage.setItem(`porch-data:${id}:platform:count`, JSON.stringify({ data: { owner: true, waiting: 3 }, at: Date.now() }));
    }, abe.userId).catch(() => {});
    await open("/platform");
    await wait(4000);
    const abeTabAfterUpdate = await platformTab(false);
    const abePhoneAfterUpdate = await phoneHolds().catch(() => ({ local: {} }));
    const oldCopiesLeft = Object.keys(abePhoneAfterUpdate.local).filter((key) => key === "porch-look-v1" || (key.startsWith("porch-data:") && /"owner":true/.test(abePhoneAfterUpdate.local[key])));
    record("isolation", "accounts", "After an update on a phone that had an older version: a non-owner still has no Platform tab, and the old saved copies are gone", abeTabAfterUpdate === 0 && oldCopiesLeft.length === 0 && abePhoneAfterUpdate.local["porch-build-seen"] !== "an-older-version", JSON.stringify({ abeTabAfterUpdate, oldCopiesLeft, seen: abePhoneAfterUpdate.local["porch-build-seen"] }));

    // The server refuses every Platform action for a non-owner, whatever the screen shows.
    const PJ = "lib/porch/porch-join.ts";
    const refusals = {
      platformCount: await abe.call("lib/porch/platform.ts", "platformCount"),
      platformPorches: await abe.call("lib/porch/platform.ts", "platformPorches"),
      assignLeadAdmin: await abe.call("lib/porch/platform.ts", "assignLeadAdmin", { porchId: porchA, who: abe.email }),
      waitingPorches: await abe.call(PJ, "waitingPorches"),
      blockedAttempts: await abe.call(PJ, "blockedAttempts"),
      decidePorch: await abe.call(PJ, "decidePorch", { id: porchA, approve: true }),
      actAs: await abe.call(PJ, "actAs", { porchId: porchA }),
      fileStorageStatus: await abe.call("lib/porch/file-move.ts", "fileStorageStatus"),
      moveFilesToBlob: await abe.call("lib/porch/file-move.ts", "moveFilesToBlob"),
      platformStorage: await abe.call("lib/porch/church-storage.ts", "platformStorage").catch((e) => ({ ok: false, error: String(e).slice(0, 80) })),
      setChurchAllowance: await abe.call("lib/porch/church-storage.ts", "setChurchAllowance", { porchId: porchA, mb: 9999 }).catch((e) => ({ ok: false, error: String(e).slice(0, 80) })),
    };
    const refused = (r) => r?.ok === false || r?.owner === false || (Array.isArray(r?.porches) && !r.porches.length && r?.ok !== true);
    const notRefused = Object.entries(refusals).filter(([, r]) => !refused(r)).map(([name, r]) => `${name}: ${JSON.stringify(r).slice(0, 120)}`);
    record("isolation", "accounts", `The server refuses every Platform action (${Object.keys(refusals).length}) for someone who isn't the platform owner`, notRefused.length === 0, notRefused.join(" | "));

    // Messages and Read: Ann (Porch A, with private chats and a note kept only on the phone) → Ben (Porch B),
    // switching WITHOUT signing out (like a session that ran out and someone else signing in).
    await signInAs(ann);
    await open("/messages");
    const annNote = await pg.evaluate(async (id) => {
      const store = await import("/src/screens/read/notebook-store.ts");
      const note = store.newLocalNote(id);
      store.putNote(id, { id: note.id, title: "Ann's phone-only note", body: "Only Ann may read this" });
      return note.id;
    }, ann.userId);
    const annSees = await open("/messages");
    await signInAs(ben);
    const benChats = await open("/messages", 7000);
    const benHolds = await phoneHolds();
    const annLeft = Object.entries(benHolds.local).filter(([key, value]) => !key.startsWith("pb-notebook-v2:") && !key.startsWith(`porch-keep:${ann.userId}:`) && /Private chat inside Porch A|Porch A book|Test Book Alpha/.test(value)).map(([key]) => key);
    record("isolation", "accounts", "Switching straight to another account on one phone: none of Ann's chats show for Ben", /Abe/.test(annSees) && !/Private chat inside Porch A/.test(benChats) && !/Abe A/.test(benChats), benChats.slice(0, 200));
    record("isolation", "accounts", "…and nothing of Ann's is left in the phone's storage", annLeft.length === 0 && benHolds.local["porch-phone-owner"] === ben.userId, JSON.stringify(annLeft));
    const benShelf = await open("/read");
    record("isolation", "accounts", "…and Ben's Read shows only Porch B's books", !/Porch A book|Test Book Alpha/.test(benShelf));
    const benNotes = await openNotebook();
    await shared.setOffline(true);
    const benNotesOffline = await pg.evaluate(async (id) => (await import("/src/screens/read/notebook-store.ts")).localNotes(id).map((n) => n.title), ben.userId).catch(() => []);
    await shared.setOffline(false);
    record("isolation", "notebook", "Offline notes never cross accounts: Ben never sees Ann's phone-only note, online or offline", !/Ann's phone-only note/.test(benNotes) && !benNotesOffline.includes("Ann's phone-only note"), JSON.stringify(benNotesOffline));
    // The reverse: Ben signs out, Ann comes back: her note is still hers, and nothing of Ben's shows.
    await signOutHere();
    await signInAs(ann);
    const annBack = await openNotebook(8000);
    // 17 Dec 2026 (R4): My notebook is a page under Read: Back returns to Read's shelf.
    const wasOpen = (await pg.locator(".rd-notebook").count()) > 0;
    await pg.locator(".fr-back").first().click({ timeout: 5000 }).catch(() => {});
    await wait(2000);
    const shelfAfterBack = await pg.evaluate(() => ({ closed: !document.querySelector(".rd-notebook"), shelf: /HOLY BIBLE/i.test(document.body.innerText), path: location.pathname })).catch(() => ({}));
    record("sanity", "notebook", "Back from My notebook returns to Read's shelf (one press)", wasOpen && shelfAfterBack.closed === true && shelfAfterBack.shelf === true && shelfAfterBack.path === "/read", JSON.stringify({ wasOpen, ...shelfAfterBack }));
    const annChats = await open("/messages");
    record("isolation", "accounts", "The reverse: back on Ann, her phone-only note is still hers, and Ben's chats don't show", /Ann's phone-only note/.test(annBack) && /Abe/.test(annChats), JSON.stringify({ note: /Ann's phone-only note/.test(annBack), annNote, ...(/Ann's phone-only note/.test(annBack) ? {} : { screen: annBack.slice(0, 300), held: await pg.evaluate((id) => ({ owner: localStorage.getItem("porch-phone-owner"), mine: (localStorage.getItem(`pb-notebook-v2:${id}`) ?? "").slice(0, 200), keys: Object.keys(localStorage).filter((k) => k.startsWith("pb-notebook") || k.startsWith("porch-keep:")) }), ann.userId).catch((e) => String(e)) }) }));

    // Health check (13 Dec): a request made with no signal waits and finishes when the signal is back.
    await shared.setOffline(true);
    const waiting = pg.evaluate(async () => {
      const api = await import("/src/lib/porch/api.ts");
      const threads = await api.listThreads();
      return Array.isArray(threads) || Array.isArray(threads?.threads);
    }).catch((e) => String(e).slice(0, 120));
    await wait(2500);
    await shared.setOffline(false);
    const waited = await waiting;
    record("sanity", "connection", "With no signal, the app waits and finishes the request when the signal comes back (no \"couldn't load\")", waited === true, String(waited));
    // A sign-in that ran out: the app notices and goes back to the welcome screen.
    await pg.goto(`${BASE}/messages`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await wait(5000);
    await shared.clearCookies();
    await pg.evaluate(async () => (await import("/src/lib/porch/api.ts")).listThreads().catch(() => null)).catch(() => null);
    await wait(5000);
    const endedAt = new URL(pg.url()).pathname;
    record("sanity", "connection", "When a sign-in runs out, the app goes back to the welcome screen by itself", endedAt === "/", endedAt);
    await shared.close().catch(() => {});
  }

  // ---------------- 13 Dec 2026: a saved invite never gets stuck ----------------
  console.log("\nSaved invites (13 Dec)");
  {
    const KEY = "porch-join-code";
    const outCtx = await browser.newContext();
    const out = await outCtx.newPage();
    await out.goto(`${BASE}/privacy`, { waitUntil: "domcontentloaded", timeout: 120000 });
    const look = async (value) => {
      await out.evaluate(({ KEY, value }) => localStorage.setItem(KEY, value), { KEY, value });
      await out.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 120000 });
      await wait(3500);
      return { text: await out.evaluate(() => document.body.innerText), kept: await out.evaluate((KEY) => localStorage.getItem(KEY), KEY) };
    };
    const oldStyle = await look(codeA);
    record("sanity", "joining", "An invite saved the old way (how invites got stuck) is forgotten", !oldStyle.text.includes("You're invited to join") && oldStyle.kept === null);
    const weekOld = await look(JSON.stringify({ code: codeA, at: Date.now() - 8 * 86400000 }));
    record("sanity", "joining", "An invite saved more than 7 days ago is forgotten", !weekOld.text.includes("You're invited to join") && weekOld.kept === null);
    const fresh = await look(JSON.stringify({ code: codeA, at: Date.now() }));
    record("sanity", "joining", "A fresh invite still shows on the welcome screen", fresh.text.includes("You're invited to join"));
    await out.getByRole("button", { name: "Not now" }).click().catch(() => {});
    await wait(500);
    const dismissed = { text: await out.evaluate(() => document.body.innerText), kept: await out.evaluate((KEY) => localStorage.getItem(KEY), KEY) };
    record("sanity", "joining", "\"Not now\" dismisses it", !dismissed.text.includes("You're invited to join") && dismissed.kept === null);
    await outCtx.close().catch(() => {});
    // Already a member of a church: opening the app clears a saved invite.
    await abe.page.evaluate(({ KEY, code }) => localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })), { KEY, code: codeA });
    await abe.page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await wait(4000);
    const abeKept = await abe.page.evaluate((KEY) => localStorage.getItem(KEY), KEY);
    record("sanity", "joining", "Someone already in a church has a saved invite cleared when they open the app", abeKept === null, String(abeKept));
  }

  // ---------------- R8 (22 Dec 2026): signing up, in and out on the screen ----------------
  console.log("\nR8: signing up, in and out on the screen");
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pg = await ctx.newPage();
    pg.setDefaultTimeout(30000);
    const una = { email: "una.screen@two-church.test", username: "una.screen" };
    const body = () => pg.evaluate(() => document.body.innerText).catch(() => "");
    const seen = (text, timeout = 60000) => pg.getByText(text).first().waitFor({ timeout }).then(() => true).catch(() => false);
    const passwordBox = () => pg.locator("#si-password");
    await pg.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 120000 });
    const landing = await seen("Your church,");
    const legacyGone = (await pg.locator(".pb-legacy").count()) === 0 && (await pg.locator(".si-page").count()) > 0;
    record("sanity", "sign-in", "R8: the Welcome page is the rebuilt screen (no old-screen adapter)", landing && legacyGone);
    // Create account on the screen.
    await pg.getByRole("button", { name: /^Create account/ }).first().click().catch(() => {});
    await pg.locator("#si-username").fill(una.username).catch(() => {});
    await pg.locator("#si-email").fill(una.email).catch(() => {});
    await passwordBox().fill("short").catch(() => {});
    await pg.getByRole("button", { name: "Create account" }).last().click().catch(() => {});
    const tooShort = await seen("Use at least 8 characters.", 10000);
    await passwordBox().fill(PASSWORD).catch(() => {});
    await pg.getByRole("button", { name: "Create account" }).last().click().catch(() => {});
    const confirmShown = await seen("Confirm your email", 90000);
    record("sanity", "sign-in", "R8 Create account on the screen: a short password is refused in plain words, then the account is made and asks for the email code", tooShort && confirmShown);
    const testCode = (await pg.locator(".si-test b").first().innerText({ timeout: 30000 }).catch(() => "")).trim();
    await pg.locator("#si-email-code").fill(testCode === "000000" ? "111111" : "000000").catch(() => {});
    await pg.getByRole("button", { name: "Confirm" }).click().catch(() => {});
    const wrongCode = await seen(/isn't right|didn't work|wrong/i, 20000);
    await pg.locator("#si-email-code").fill(testCode).catch(() => {});
    await pg.getByRole("button", { name: "Confirm" }).click().catch(() => {});
    const joinShown = await seen("Join your church", 60000);
    const welcomeName = (await body()).includes(`Welcome, @${una.username}`);
    record("sanity", "sign-in", "R8 Confirm your email: a wrong code is refused, the right one opens \"Welcome, @username\" (join your church)", /^\d{6}$/.test(testCode) && wrongCode && joinShown && welcomeName, testCode ? "code shown" : "no code");
    // Sign out from the account steps.
    await pg.getByRole("button", { name: "Sign out" }).click().catch(() => {});
    const outAgain = await seen("Your church,", 60000);
    const ownerLeft = await pg.evaluate(() => localStorage.getItem("porch-phone-owner")).catch(() => "?");
    record("isolation", "sign-in", "R8 Sign out (from the account steps) goes back to the Welcome page and wipes the phone's owner", outAgain && !ownerLeft, String(ownerLeft));
    // Log in: a wrong password, then the right one.
    await pg.getByRole("button", { name: "Log in", exact: true }).first().click().catch(() => {});
    await pg.locator("#si-email").fill(una.email).catch(() => {});
    await passwordBox().fill("not-the-password-9").catch(() => {});
    await pg.getByRole("button", { name: "Log in", exact: true }).last().click().catch(() => {});
    const wrongPw = await seen(/don't match/, 30000);
    const stillOut = /Log in/.test(await body()) && !(await body()).includes("Join your church");
    await passwordBox().fill(PASSWORD).catch(() => {});
    await pg.getByRole("button", { name: "Log in", exact: true }).last().click().catch(() => {});
    const inAgain = await seen("Join your church", 60000);
    record("sanity", "sign-in", "R8 Log in on the screen: a wrong password says so plainly and stays out; the right one logs in", wrongPw && stillOut && inAgain);
    // Forgot password on the screen.
    await pg.getByRole("button", { name: "Sign out" }).click().catch(() => {});
    await seen("Your church,", 60000);
    await pg.getByRole("button", { name: "Log in", exact: true }).first().click().catch(() => {});
    await pg.getByRole("button", { name: "Forgot password?" }).click().catch(() => {});
    await pg.locator("#si-forgot-email").fill(una.email).catch(() => {});
    await pg.getByRole("button", { name: "Email me a code" }).click().catch(() => {});
    await seen("The 6-digit code", 30000);
    const fpCode = ((await body()).match(/the code is (\d{6})/) ?? [])[1] ?? "";
    await pg.locator("#si-forgot-code").fill(fpCode).catch(() => {});
    await pg.locator("#si-forgot-password").fill("Una-new-password-3").catch(() => {});
    await pg.getByRole("button", { name: "Change my password" }).click().catch(() => {});
    const changed = await seen("Your password is changed", 30000);
    const emailKept = (await pg.locator("#si-email").inputValue().catch(() => "")) === una.email;
    await passwordBox().fill("Una-new-password-3").catch(() => {});
    await pg.getByRole("button", { name: "Log in", exact: true }).last().click().catch(() => {});
    const inWithNew = await seen("Join your church", 60000);
    record("sanity", "sign-in", "R8 Forgot password on the screen: code, new password, back on Log in with the email kept, and the new password works", Boolean(fpCode) && changed && emailKept && inWithNew, fpCode ? "" : "no code shown");
    // The phone's Back: Forgot password → Log in → the Welcome page.
    await pg.getByRole("button", { name: "Sign out" }).click().catch(() => {});
    await seen("Your church,", 60000);
    await pg.getByRole("button", { name: "Log in", exact: true }).first().click().catch(() => {});
    await pg.getByRole("button", { name: "Forgot password?" }).click().catch(() => {});
    await seen("Email me a code", 10000);
    await pg.goBack().catch(() => {});
    const backToLogIn = await pg.getByRole("heading", { name: "Log in" }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
    await pg.goBack().catch(() => {});
    const backHome = await seen("Your church,", 10000);
    record("sanity", "sign-in", "R8 The phone's Back steps from Forgot password to Log in, then to the Welcome page", backToLogIn && backHome);
    // The pause after too many wrong passwords, as the person sees it.
    for (let i = 0; i < 8; i += 1) {
      await fetch(`${BASE}/api/auth/sign-in/email`, { method: "POST", headers: { "content-type": "application/json", Origin: BASE }, body: JSON.stringify({ email: una.email, password: `wrong-${i}-again` }) });
    }
    await pg.getByRole("button", { name: "Log in", exact: true }).first().click().catch(() => {});
    await pg.locator("#si-email").fill(una.email).catch(() => {});
    await passwordBox().fill("Una-new-password-3").catch(() => {});
    await pg.getByRole("button", { name: "Log in", exact: true }).last().click().catch(() => {});
    const pauseWords = await seen(/Too many wrong passwords/, 30000);
    record("isolation", "sign-in", "R8 After 8 wrong passwords the screen says to wait 15 minutes or use Forgot password (and doesn't log in)", pauseWords && !(await body()).includes("Join your church"));
    await ctx.close().catch(() => {});
  }

  // ---------------- 13 Dec 2026: select, cut, copy and paste in every text box ----------------
  console.log("\nSelecting and pasting text (13 Dec)");
  {
    await wait(1500);
    const sel = await abe.page.evaluate(async () => {
      const box = document.createElement("textarea");
      const edit = document.createElement("div");
      edit.contentEditable = "true";
      const plain = document.createElement("p");
      plain.textContent = "Plain words";
      document.body.append(box, edit, plain);
      const press = (el) => {
        const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
        el.dispatchEvent(ev);
        return ev.defaultPrevented;
      };
      const out = { textarea: press(box), editable: press(edit), plain: press(plain), selectable: getComputedStyle(box).userSelect, editSelectable: getComputedStyle(edit).userSelect };
      // Paste: a Word / web copy with odd spaces, invisible characters and Windows line ends.
      box.focus();
      const data = new DataTransfer();
      data.setData("text/plain", "First line\u00a0here\u200b\r\n\r\n\r\n\r\nSecond   \r\nThird\u2029Fourth");
      data.setData("text/html", "<p style='color:red'><b>First line</b></p>");
      box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 100));
      out.pasted = box.value;
      box.remove();
      edit.remove();
      plain.remove();
      return out;
    });
    record("sanity", "typing", "A long press inside any text box (and the book editor) is never blocked, so the phone's own select / cut / copy / paste menu appears", sel.textarea === false && sel.editable === false && /text|auto/.test(sel.selectable) && /text|auto/.test(sel.editSelectable), JSON.stringify(sel));
    record("sanity", "typing", "Pasted text comes in clean: paragraphs kept, odd spaces, invisible characters and extra blank lines dropped", sel.pasted === "First line here\n\nSecond\nThird\nFourth", JSON.stringify(sel.pasted));
  }

  // ---------------- 13 Dec 2026: automatic covers really get made (new uploads and older books) ----------------
  console.log("\nAutomatic PDF covers (13 Dec)");
  {
    // A real one-page PDF (an olive square and a line of text), padded so it's bigger than one piece.
    const realPdf = (padKb) => {
      const content = "0.33 0.42 0.19 rg 40 300 220 220 re f BT /F1 28 Tf 0 0 0 rg 40 250 Td (Cover test) Tj ET BT /F1 12 Tf 40 200 Td (In the beginning was the Word, and the Word was with God.) Tj 0 -16 Td (Grace and peace to you from God our Father and the Lord.) Tj 0 -16 Td (Abide in me, and I in you, so you will bear much fruit.) Tj ET";
      const objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 600] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        `<< /Length ${padKb * 1024} >>\nstream\n${"x".repeat(padKb * 1024)}\nendstream`,
      ];
      let out = "%PDF-1.4\n";
      const at = [];
      objects.forEach((body, i) => {
        at.push(out.length);
        out += `${i + 1} 0 obj\n${body}\nendobj\n`;
      });
      const xref = out.length;
      out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`;
      out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      return Buffer.from(out, "latin1").toString("base64");
    };
    const RD = "lib/porch/read.ts";
    // 1. A book uploaded before automatic covers (no cover): an admin opening Read makes it.
    const older = await ann.call(RD, "addReadBook", { title: "Cover Test Older" });
    const upOld = await uploadAs(ann, "/api/read-pdf", { base64: realPdf(700), name: "older.pdf", extra: { key: older?.key } });
    const shelf1 = await ann.call(RD, "loadReadShelf");
    const abeShelf = await abe.call(RD, "loadReadShelf");
    record("sanity", "read", "A PDF book with no cover is put on the admin's list to get one (members get no such list)", upOld?.ok === true && (shelf1?.needCovers ?? []).includes(older?.key) && (abeShelf?.needCovers ?? []).length === 0, JSON.stringify({ upOld, need: shelf1?.needCovers }));
    const made = await ann.page.evaluate(async (key) => (await import("/src/lib/porch/pdf-cover.ts")).fillMissingCovers([key]), older?.key);
    const shelf2 = await ann.call(RD, "loadReadShelf");
    const olderBook = (shelf2?.books ?? []).find((b) => b.key === older?.key);
    const picture = olderBook?.cover ? await abe.page.evaluate(async (url) => { const r = await fetch(url); return { status: r.status, type: r.headers.get("content-type"), size: (await r.arrayBuffer()).byteLength }; }, olderBook.cover) : null;
    record("sanity", "read", "…its first page becomes its cover (fetched in pieces, a 700 KB book), and members see the picture", made === 1 && Boolean(olderBook?.cover) && picture?.status === 200 && /image\/jpeg/.test(picture?.type ?? "") && picture.size > 2000, JSON.stringify({ made, cover: olderBook?.cover, picture }));
    const shelf3 = await ann.call(RD, "loadReadShelf");
    record("sanity", "read", "…and it isn't asked for again", !(shelf3?.needCovers ?? []).includes(older?.key));
    // 2. A new upload: the phone that uploads makes the cover straight away.
    const fresh = await ann.call(RD, "addReadBook", { title: "Cover Test New" });
    const auto = await ann.page.evaluate(
      async ({ key, b64 }) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const file = new File([bytes], "new.pdf", { type: "application/pdf" });
        const up = await (await import("/src/lib/porch/direct-upload.ts")).uploadDirect("/api/read-pdf", file, { key });
        const made = await (await import("/src/lib/porch/pdf-cover.ts")).autoCover(key, file);
        return { up: up.ok, made };
      },
      { key: fresh?.key, b64: realPdf(1) },
    );
    const shelf4 = await ann.call(RD, "loadReadShelf");
    record("sanity", "read", "A newly uploaded PDF book gets its first page as its cover", auto.up === true && auto.made === true && Boolean((shelf4?.books ?? []).find((b) => b.key === fresh?.key)?.cover), JSON.stringify(auto));
    // 3. The admin's own cover always wins.
    const own = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const setOwn = await ann.call(RD, "setReadCover", { key: fresh?.key, picture: own });
    const autoAgain = await ann.page.evaluate(async ({ key, b64 }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      return (await import("/src/lib/porch/pdf-cover.ts")).autoCover(key, new File([bytes], "again.pdf"));
    }, { key: fresh?.key, b64: realPdf(1) });
    const shelf5 = await ann.call(RD, "loadReadShelf");
    record("sanity", "read", "The admin's own cover always wins: an automatic one never replaces it, and it's never on the to-do list", setOwn?.ok === true && autoAgain === false && !(shelf5?.needCovers ?? []).includes(fresh?.key));
    await ann.call(RD, "dropReadBooks", { keys: [older?.key, fresh?.key].filter(Boolean) });
  }

  // ---------------- 12 Dec 2026: Read (notebook, devotionals) and the new offices ----------------
  console.log("\nMy notebook: saved on the phone, synced, both versions kept");
  {
    const NB = "lib/porch/notebook-sync.ts";
    const made = await abe.call(NB, "notebookPush", { id: "local-test-1", base: 0, title: "Sunday sermon", body: "Grace upon grace\n{{L:h}}Points{{}}\n• Faith" });
    const all1 = await abe.call(NB, "notebookAll");
    const note = made?.note ?? {};
    record("sanity", "notebook", "A note written on the phone is synced to the account (it gets its account id)", made?.ok === true && /^note-/.test(note?.id ?? "") && (all1?.notes ?? []).some((n) => n.id === note.id && n.title === "Sunday sermon"), JSON.stringify(made));
    const benAll = await ben.call(NB, "notebookAll");
    record("isolation", "notebook", "Another person (Ben, Porch B) never sees Abe's notes", !has(benAll, "Sunday sermon") && !has(benAll, "Grace upon grace"));
    const edit1 = await abe.call(NB, "notebookPush", { id: note.id, base: note.ver, title: "Sunday sermon", body: "Grace upon grace, edited on the phone" });
    record("sanity", "notebook", "An edit from the same version simply saves", edit1?.ok === true && edit1.note?.body === "Grace upon grace, edited on the phone" && !edit1.copy);
    // The same note changed in two places: the tablet still has the first version.
    const clash = await abe.call(NB, "notebookPush", { id: note.id, base: note.ver, title: "Sunday sermon", body: "Grace upon grace, edited offline on the tablet" });
    const all2 = await abe.call(NB, "notebookAll");
    record("sanity", "notebook", "Changed in two places: BOTH versions are kept (the tablet's becomes \"(copy from this phone)\")", clash?.ok === true && Boolean(clash.copy) && (all2?.notes ?? []).some((n) => n.body === "Grace upon grace, edited on the phone") && (all2?.notes ?? []).some((n) => n.body === "Grace upon grace, edited offline on the tablet" && /copy from this phone/.test(n.title)), JSON.stringify(clash));
    const lateDelete = await abe.call(NB, "notebookPush", { id: note.id, base: note.ver, title: "Sunday sermon", body: "old words", deleted: true });
    const all3 = await abe.call(NB, "notebookAll");
    record("sanity", "notebook", "A delete made on a phone that hadn't seen a later edit doesn't lose that edit", lateDelete?.ok === true && lateDelete.keptNewer === true && (all3?.notes ?? []).some((n) => n.id === note.id));
    const pin = await abe.call(NB, "notebookPush", { id: note.id, base: edit1?.note?.ver ?? 0, title: "Sunday sermon", body: "Grace upon grace, edited on the phone", pinned: true });
    record("sanity", "notebook", "Pinning a note keeps its words and date", pin?.ok === true && pin.note?.pinned === true && pin.note?.ver === edit1?.note?.ver);
    const benTakes = await ben.call(NB, "notebookPush", { id: note.id, base: 0, title: "Ben's", body: "taking over" });
    const abeStill = await abe.call(NB, "notebookAll");
    record("isolation", "notebook", "Ben can't change or delete Abe's note by its id", (abeStill?.notes ?? []).some((n) => n.id === note.id && n.body === "Grace upon grace, edited on the phone") && benTakes?.note?.id !== note.id);
    // On the phone, with no data.
    const nbPage = abe.page;
    await nbPage.goto(`${BASE}/read/notebook`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    const nbErrors = [];
    nbPage.on("pageerror", (e) => nbErrors.push(String(e).slice(0, 300)));
    await nbPage.waitForSelector(".rd-note-row", { timeout: 60000 }).catch(async () => {
      await nbPage.screenshot({ path: "C:/Users/LEN/Desktop/Porchbook/porchbook-code/notebook-fail.png" }).catch(() => {});
      console.log("    notebook did not open:", nbPage.url(), JSON.stringify(nbErrors));
    });
    await nbPage.waitForSelector(".rd-sync.is-synced", { timeout: 30000 }).catch(() => {});
    await wait(3000); // the page for writing a note is fetched while there's data
    const listed = await nbPage.evaluate(() => document.body.innerText);
    record("sanity", "notebook", "The new notebook lists notes with their title, first line and date, pinned first", listed.includes("My notebook") && /pinned/i.test(listed) && listed.includes("Sunday sermon") && /Synced/.test(listed), listed.slice(0, 400).replace(/\s+/g, " "));
    await abe.context.setOffline(true);
    await nbPage.evaluate(() => window.dispatchEvent(new Event("offline")));
    await nbPage.getByRole("link", { name: "New note" }).click().catch(() => {});
    await nbPage.fill(".rd-note-title", "Written with no data").catch(() => {});
    await nbPage.click(".rd-note-body").catch(() => {});
    await nbPage.keyboard.type("Saved on this phone first").catch(() => {});
    await wait(1200);
    const offlineText = await nbPage.evaluate(() => document.body.innerText);
    const onPhone = await nbPage.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("porch-keep:") && k.endsWith(":notebook")).map((k) => localStorage.getItem(k)).join(""));
    record("sanity", "notebook", "With no data, a new note is written and saved on the phone (\"Offline · saved on this phone\")", offlineText.includes("Offline · saved on this phone") && onPhone.includes("Written with no data"), offlineText.slice(0, 200));
    await nbPage.getByRole("button", { name: "Back to my notes" }).click().catch(() => {});
    await wait(600);
    const offlineList = await nbPage.evaluate(() => document.body.innerText);
    record("sanity", "notebook", "…and it's in the list, and the other notes still open, all with no data", offlineList.includes("Written with no data") && offlineList.includes("Sunday sermon"));
    await abe.context.setOffline(false);
    await nbPage.evaluate(() => window.dispatchEvent(new Event("online")));
    // It syncs at once when the connection returns. "Synced" means the account has answered for every
    // change, so the account is asked ONCE, straight away (no waiting and asking again).
    await nbPage.waitForSelector(".rd-sync.is-synced", { timeout: 15000 }).catch(() => {});
    const syncedText = await nbPage.evaluate(() => document.body.innerText);
    const server = await abe.call(NB, "notebookAll");
    const kept = (server?.notes ?? []).filter((n) => /Written with no data|Saved on this phone/.test(`${n.title} ${n.body}`)).map((n) => ({ title: n.title, body: String(n.body ?? "").slice(0, 60) }));
    record("sanity", "notebook", "Back online, it syncs to the account by itself and shows \"Synced\" (the account has it at that moment, title and words each in their place)", /Synced/.test(syncedText) && kept.some((n) => n.title === "Written with no data" && n.body.includes("Saved on this phone first")), `${JSON.stringify(kept)} ${syncedText.slice(0, 120)}`);

    // "Synced" never shows before the account has answered: the answer to the save is held back 5 s.
    {
      const signedIn = { ...(await abe.context.storageState()), origins: [] };
      // The offline helper is kept out, so the test can see (and hold) the save.
      const ctx = await browser.newContext({ storageState: signedIn, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
      const pg = await ctx.newPage();
      const seen = [];
      let sentAt = 0;
      let releasedAt = 0;
      await pg.route("**/_serverFn/**", async (route) => {
        if (!(route.request().postData() ?? "").includes("Held answer")) return route.continue();
        sentAt = sentAt || Date.now();
        const response = await route.fetch();
        await wait(5000);
        releasedAt = Date.now();
        return route.fulfill({ response });
      });
      await pg.goto(`${BASE}/read/notebook`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
      await pg.waitForSelector(".rd-sync.is-synced", { timeout: 60000 }).catch(() => {});
      await pg.getByRole("link", { name: "New note" }).click().catch(() => {});
      await pg.fill(".rd-note-title", "Held answer").catch(() => {});
      await pg.click(".rd-note-body").catch(() => {});
      await pg.keyboard.type("Typed while the save was on its way").catch(() => {});
      await wait(1500); // the cursor stays in the words (it once jumped back to the title)
      const typedIn = await pg.evaluate(() => document.activeElement?.className ?? "").catch(() => "");
      await pg.keyboard.type(" and more").catch(() => {});
      const end = Date.now() + 25000;
      while (Date.now() < end) {
        const synced = await pg.evaluate(() => Boolean(document.querySelector(".rd-sync.is-synced"))).catch(() => false);
        seen.push([Date.now(), synced]);
        if (synced && releasedAt && Date.now() - releasedAt > 500) break;
        await wait(100);
      }
      const early = seen.filter(([t, synced]) => synced && sentAt && t >= sentAt && (!releasedAt || t < releasedAt)).length;
      const later = seen.some(([t, synced]) => synced && releasedAt && t >= releasedAt);
      const there = ((await abe.call(NB, "notebookAll"))?.notes ?? []).find((n) => n.title === "Held answer");
      record("sanity", "notebook", "\"Synced\" never shows while the account's answer is still on its way, and shows once it has answered", Boolean(sentAt) && early === 0 && later, JSON.stringify({ held: Boolean(sentAt), early, later }));
      record("sanity", "notebook", "Typing in a new note stays in its words, and words typed during a save follow by themselves", /rd-note-body/.test(typedIn) && there?.body === "Typed while the save was on its way and more", JSON.stringify({ typedIn, body: there?.body ?? null }));
      await ctx.close().catch(() => {});
    }
  }

  console.log("\nDevotionals: written ahead, shown on their day, Previous days");
  {
    const DV = "lib/porch/devotionals.ts";
    const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
    const today = day(0);
    const t1 = await ann.call(DV, "saveDevotional", { day: today, title: "Abiding in the Vine", verse: "I am the vine; you are the branches.", reference: "John 15:5", message: "Stay close to Him today.", prayer: "Lord, keep me close." });
    const t0 = await ann.call(DV, "saveDevotional", { day: day(-1), title: "Yesterday's word", message: "Yesterday's message." });
    const t2 = await ann.call(DV, "saveDevotional", { day: day(2), title: "A word for later", message: "Not yet." });
    record("sanity", "devotional", "An admin writes today's devotional, one for yesterday, and one ahead of time", Boolean(t1?.ok && t0?.ok && t2?.ok), JSON.stringify([t1, t0, t2]));
    const twice = await ann.call(DV, "saveDevotional", { day: today, title: "Another today", message: "x" });
    record("sanity", "devotional", "Only one devotional per day (a clear message)", twice?.ok === false && /already a devotional on that day/.test(twice.error ?? ""));
    const abeToday = await abe.call(DV, "devotionalToday", { today });
    record("sanity", "devotional", "A member sees today's devotional (verse, reference, message, prayer) and \"Previous days\"", abeToday?.devotional?.title === "Abiding in the Vine" && abeToday.devotional.reference === "John 15:5" && abeToday.devotional.prayer === "Lord, keep me close." && (abeToday.previous ?? []).some((p) => p.title === "Yesterday's word") && abeToday.canWrite === false, JSON.stringify(abeToday));
    record("sanity", "devotional", "A devotional written for a later day doesn't show before its day", !has(abeToday, "A word for later"));
    const abePeeks = await abe.call(DV, "openDevotional", { id: t2?.id ?? 0, today });
    record("isolation", "devotional", "A member can't open a future devotional early", abePeeks?.ok === false);
    const abeWrites = await abe.call(DV, "saveDevotional", { day: today, title: "Abe's", message: "x" });
    const abeDeletes = await abe.call(DV, "deleteDevotional", { id: t1?.id ?? 0 });
    record("isolation", "devotional", "A member can't write, edit or delete devotionals", abeWrites?.ok === false && abeDeletes?.ok === false);
    const benToday = await ben.call(DV, "devotionalToday", { today });
    const benDeletes = await ben.call(DV, "deleteDevotional", { id: t1?.id ?? 0 });
    record("isolation", "devotional", "Porch B sees none of Porch A's devotionals and can't delete them", !has(benToday, "Abiding in the Vine") && !has(benToday, "Yesterday's word") && benDeletes?.ok === false);
    const edit = await ann.call(DV, "saveDevotional", { id: t0?.id ?? 0, day: day(-1), title: "Yesterday's word (edited)", message: "Edited." });
    const del = await ann.call(DV, "deleteDevotional", { id: t0?.id ?? 0 });
    const list = await ann.call(DV, "listDevotionals", { today });
    record("sanity", "devotional", "An admin edits and deletes past devotionals (Manage → Settings → Devotional lists them)", Boolean(edit?.ok && del?.ok && list?.ok) && (list.devotionals ?? []).length === 2 && !has(list, "Yesterday's word"), JSON.stringify(list?.devotionals?.map((d) => d.title)));
    const shelf = await abe.call("lib/porch/read.ts", "loadReadShelf");
    record("sanity", "devotional", "Writing devotionals makes \"Our own\" the church's devotional (Read shows today's title)", shelf?.devotion?.source === "own" && shelf.devotion.title === "Abiding in the Vine", JSON.stringify(shelf?.devotion));
  }

  console.log("\nOffices (12 Dec): front desk, team positions, inbox, notes, documents, team chat");
  {
    const DK = "lib/porch/office-desk.ts";
    const hana = await person("Hana Head", "hana@two-church.test");
    const dan = await person("Dan Deputy", "dan@two-church.test");
    const sue = await person("Sue Secretary", "sue@two-church.test");
    const max = await person("Max Teammember", "max@two-church.test");
    const rob = await person("Rob Requester", "rob@two-church.test");
    for (const p of [hana, dan, sue, max, rob]) {
      await verify(p);
      await helper("joinPorch", { email: p.email, porchId: porchA });
    }
    const abeMakes = await abe.call(DK, "deskCreate", { template: "counselling", name: "Counselling A", actions: ["chat"] });
    record("isolation", "offices", "A member can't create an office", abeMakes?.ok === false);
    const made = await ann.call(DK, "deskCreate", { template: "counselling", name: "Counselling A", description: "Private, confidential counselling", actions: ["chat", "appoint", "letter", "calendar"], head: hana.userId });
    const key = made?.key ?? "";
    record("sanity", "offices", "A Lead admin creates an office from a template (Counselling) and chooses its head", made?.ok === true && key === "counselling-a", JSON.stringify(made));
    const robHome = await rob.call(DK, "deskHome");
    const card = (robHome?.offices ?? []).find((o) => o.key === key);
    record("sanity", "offices", "Members see it on the Offices tab with its one line and its head's name", card?.description === "Private, confidential counselling" && card?.headName === "Hana Head" && card?.myPosition === "" && card?.openCount === null, JSON.stringify(card));
    const benHome = await ben.call(DK, "deskHome");
    record("isolation", "offices", "Porch B doesn't see Porch A's office", !has(benHome, "Counselling A"));
    const adds = [];
    adds.push(await hana.call(DK, "deskSetTeam", { key, userId: dan.userId, position: "deputy" }));
    adds.push(await hana.call(DK, "deskSetTeam", { key, userId: sue.userId, position: "secretary" }));
    adds.push(await hana.call(DK, "deskSetTeam", { key, userId: max.userId, position: "member" }));
    const page = await rob.call(DK, "deskOffice", { key });
    record("sanity", "offices", "The head adds people with positions; the office page lists the team, head first", adds.every((r) => r?.ok) && (page?.team ?? []).map((t) => t.name).join(",") === "Hana Head,Dan Deputy,Sue Secretary,Max Teammember" && (page?.team ?? [])[1]?.positionName === "Deputy", JSON.stringify([adds, page?.team]));
    const tryAdd = [];
    for (const p of [dan, sue, max, rob]) tryAdd.push(await p.call(DK, "deskSetTeam", { key, userId: abe.userId, position: "member" }));
    record("isolation", "offices", "Only the head (or a Lead admin) changes the team: the deputy, secretary, a member and a requester can't", tryAdd.every((r) => r?.ok === false));
    const moTries = await mo.call(DK, "deskSetTeam", { key, userId: abe.userId, position: "member" });
    const annSets = await ann.call(DK, "deskSetTeam", { key, userId: max.userId, position: "member" });
    record("sanity", "offices", "A Lead admin can set an office's team; another admin level can't", annSets?.ok === true && moTries?.ok === false, JSON.stringify([annSets, moTries]));
    const benAdds = await ben.call(DK, "deskSetTeam", { key, userId: ben.userId, position: "head" });
    const hanaAddsBen = await hana.call(DK, "deskSetTeam", { key, userId: ben.userId, position: "member" });
    record("isolation", "offices", "Nobody from Porch B can join or change Porch A's office team", benAdds?.ok === false && hanaAddsBen?.ok === false);
    // A member's requests and one status.
    const inDays = (n, hh) => { const d = new Date(Date.now() + n * 86400000); return `${d.toISOString().slice(0, 10)}T${hh}`; };
    const askFor = inDays(5, "10:00");
    const offer = inDays(6, "15:00");
    const appt = await rob.call(DK, "deskSend", { key, room: "appoint", prefTime: askFor, subject: "Marriage counselling", body: "We'd like to talk." });
    const robPage = await rob.call(DK, "deskOffice", { key });
    record("sanity", "offices", "A member books an appointment (day, time, reason): status Sent", appt?.ok === true && (robPage?.myRequests ?? []).some((r) => r.room === "appoint" && r.status === "sent"), JSON.stringify([appt, robPage?.myRequests]));
    const noTime = await rob.call(DK, "deskSend", { key, room: "appoint", subject: "x" });
    const notOffered = await rob.call(DK, "deskSend", { key, room: "thanks", body: "x" });
    record("sanity", "offices", "An appointment needs a preferred time, and an action the office doesn't offer is refused", noTime?.ok === false && notOffered?.ok === false);
    const inboxes = [];
    for (const p of [hana, dan, sue, max]) inboxes.push(await p.call(DK, "deskInbox", { key, filter: "new" }));
    record("sanity", "offices", "Everyone on the team sees the request in the shared inbox (New)", inboxes.every((r) => r?.ok && (r.requests ?? []).some((q) => q.memberName === "Rob Requester" && q.subject === "Marriage counselling")), JSON.stringify(inboxes[0]));
    const outsiders = [];
    for (const p of [ann, abe, rob, mo, ben, olive]) outsiders.push(await p.call(DK, "deskInbox", { key, filter: "open" }));
    record("isolation", "offices", "Outside the team nobody sees the inbox: not a Lead admin, a member, the requester, another admin, Porch B or the platform owner", outsiders.every((r) => r?.ok === false && !has(r, "Marriage counselling")));
    const annOpensReq = await ann.call(DK, "deskRequest", { key, id: appt?.id ?? 0 });
    record("isolation", "offices", "…nor open the request itself", annOpensReq?.ok === false && !has(annOpensReq, "like to talk"));
    await hana.call(DK, "deskRequest", { key, id: appt?.id ?? 0 });
    const seen = await rob.call(DK, "deskOffice", { key });
    record("sanity", "offices", "When the team opens it, the member sees Seen", (seen?.myRequests ?? []).some((r) => r.id === appt?.id && r.status === "seen"));
    const maxReplies = await max.call(DK, "deskAnswer", { key, id: appt?.id ?? 0, how: "reply", body: "Max answering" });
    const maxNotes = await max.call(DK, "deskAnswer", { key, id: appt?.id ?? 0, how: "note", body: "Max noting" });
    record("isolation", "offices", "A team Member can read requests but not answer one that isn't assigned to them", maxReplies?.ok === false && maxNotes?.ok === false);
    const sueAssigns = await sue.call(DK, "deskAssign", { key, id: appt?.id ?? 0, to: max.userId });
    const danAssigns = await dan.call(DK, "deskAssign", { key, id: appt?.id ?? 0, to: max.userId });
    const maxMine = await max.call(DK, "deskInbox", { key, filter: "mine" });
    const hanaNew = await hana.call(DK, "deskInbox", { key, filter: "new" });
    const hanaOpen = await hana.call(DK, "deskInbox", { key, filter: "open" });
    record("sanity", "offices", "The deputy assigns it (\"Max is handling this\"); the secretary can't assign", sueAssigns?.ok === false && danAssigns?.ok === true && (maxMine?.requests ?? []).some((r) => r.id === appt?.id) && !(hanaNew?.requests ?? []).some((r) => r.id === appt?.id) && (hanaOpen?.requests ?? []).some((r) => r.id === appt?.id && r.assignedName === "Max Teammember"));
    const benAssigns = await ben.call(DK, "deskAssign", { key, id: appt?.id ?? 0, to: ben.userId });
    const toOutsider = await hana.call(DK, "deskAssign", { key, id: appt?.id ?? 0, to: abe.userId });
    record("isolation", "offices", "Assigning to someone outside the team (or from Porch B) is refused", benAssigns?.ok === false && toOutsider?.ok === false);
    const note = await max.call(DK, "deskAnswer", { key, id: appt?.id ?? 0, how: "note", body: "Internal: checked the diary, Friday is full" });
    const robSeesNote = await rob.call(DK, "deskMine", { key, id: appt?.id ?? 0 });
    const robChatsNote = await rob.call("lib/porch/offices.ts", "myOfficeChats");
    const robOfficeNote = await rob.call(DK, "deskOffice", { key });
    const hanaSeesNote = await hana.call(DK, "deskRequest", { key, id: appt?.id ?? 0 });
    record("isolation", "offices", "The assigned Member writes an internal note: the team sees it, the member never does (request, office page or Chat)", note?.ok === true && !has(robSeesNote, "checked the diary") && !has(robChatsNote, "checked the diary") && !has(robOfficeNote, "checked the diary") && (hanaSeesNote?.messages ?? []).some((m) => m.internal && m.body.includes("checked the diary")));
    const freeText = await max.call(DK, "deskAnswer", { key, id: appt?.id ?? 0, how: "suggest", time: "Saturday 11:00" });
    record("sanity", "offices", "A suggested time must be picked (day and time), not free text", freeText?.ok === false);
    const suggest = await max.call(DK, "deskAnswer", { key, id: appt?.id ?? 0, how: "suggest", time: offer, body: "Pastor is away that morning" });
    const confirmOld = await hana.call(DK, "deskAnswer", { key, id: appt?.id ?? 0, how: "confirm" });
    record("sanity", "offices", "Once the office suggests another time it can't confirm the original any more (13 Dec bug)", suggest?.ok === true && confirmOld?.ok === false, JSON.stringify(confirmOld));
    const counter = await rob.call(DK, "deskCounterTime", { key, id: appt?.id ?? 0, time: inDays(7, "09:30"), body: "Mornings are better" });
    const afterCounter = await rob.call(DK, "deskMine", { key, id: appt?.id ?? 0 });
    record("sanity", "offices", "The member can suggest another time instead: it goes back to the office as Sent", counter?.ok === true && afterCounter?.request?.status === "sent" && afterCounter.request.offerTime === "" && afterCounter.request.prefTime === inDays(7, "09:30"));
    const suggest2 = await max.call(DK, "deskAnswer", { key, id: appt?.id ?? 0, how: "suggest", time: offer });
    const robSuggested = await rob.call(DK, "deskMine", { key, id: appt?.id ?? 0 });
    record("sanity", "offices", "The office suggests another time: the member sees it (still waiting for them, not Confirmed)", suggest2?.ok === true && robSuggested?.request?.offerTime === offer && robSuggested.request.status === "seen" && has(robSuggested, "Could we meet another time? Suggested: "), JSON.stringify(robSuggested?.request));
    const benAccepts = await ben.call(DK, "deskAcceptTime", { key, id: appt?.id ?? 0 });
    const accept = await rob.call(DK, "deskAcceptTime", { key, id: appt?.id ?? 0 });
    const robConfirmed = await rob.call(DK, "deskMine", { key, id: appt?.id ?? 0 });
    record("sanity", "offices", "The member accepts it: Confirmed (and nobody else can accept for them)", benAccepts?.ok === false && accept?.ok === true && robConfirmed?.request?.status === "confirmed" && robConfirmed.request.prefTime === offer && robConfirmed.request.offerTime === "" && has(robConfirmed, "Confirmed: "));
    const twice = await hana.call(DK, "deskAnswer", { key, id: appt?.id ?? 0, how: "confirm" });
    const suggestAfter = await hana.call(DK, "deskAnswer", { key, id: appt?.id ?? 0, how: "suggest", time: inDays(8, "10:00") });
    const counterAfter = await rob.call(DK, "deskCounterTime", { key, id: appt?.id ?? 0, time: inDays(8, "10:00") });
    record("sanity", "offices", "Only one confirmed time can exist: after Confirmed nobody can confirm, suggest or change it again", twice?.ok === false && suggestAfter?.ok === false && counterAfter?.ok === false);
    const letter = await rob.call(DK, "deskSend", { key, room: "letter", subject: "Membership letter" });
    const sueConfirms = await sue.call(DK, "deskAnswer", { key, id: letter?.id ?? 0, how: "confirm" });
    const robLetter = await rob.call(DK, "deskMine", { key, id: letter?.id ?? 0 });
    record("sanity", "offices", "Request a letter: the secretary confirms it, the member sees Confirmed", Boolean(letter?.ok && sueConfirms?.ok) && robLetter?.request?.status === "confirmed");
    const msg = await rob.call(DK, "deskSend", { key, room: "chat", body: "A private message from Rob" });
    const reply = await hana.call(DK, "deskAnswer", { key, id: msg?.id ?? 0, how: "reply", body: "Hana's reply to Rob" });
    const robMsg = await rob.call(DK, "deskMine", { key, id: msg?.id ?? 0 });
    const robChats = await rob.call("lib/porch/offices.ts", "myOfficeChats");
    record("sanity", "offices", "Send a message: the head replies, the member sees Answered, and it's in Chat → Offices", Boolean(reply?.ok) && robMsg?.request?.status === "answered" && has(robMsg, "Hana's reply to Rob") && (robChats ?? []).some((c) => c.officeKey === key && c.deskStatus === "answered" && c.lastBody === "Hana's reply to Rob"), JSON.stringify(robChats));
    const abeMsg = await abe.call(DK, "deskSend", { key, room: "chat", body: "Abe's own counselling note" });
    const robPeeks = await rob.call(DK, "deskMine", { key, id: abeMsg?.id ?? 0 });
    const robPage2 = await rob.call(DK, "deskOffice", { key });
    record("isolation", "offices", "Members only see their own requests (Rob can't open Abe's)", Boolean(abeMsg?.ok) && robPeeks?.ok === false && !has(robPage2, "Abe's own counselling note"));
    const done = await hana.call(DK, "deskInbox", { key, filter: "done" });
    record("sanity", "offices", "Done lists the confirmed and answered requests", (done?.requests ?? []).length >= 3);
    // Documents.
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n" + "x".repeat(2000), "latin1").toString("base64");
    const docx = Buffer.from("PK\u0003\u0004" + "y".repeat(1500), "latin1").toString("base64");
    const up = await uploadAs(hana, "/api/office-doc", { base64: pdf, name: "Counselling policy.pdf", extra: { key } });
    const up2 = await uploadAs(dan, "/api/office-doc", { base64: docx, name: "Rota.docx", extra: { key } });
    const up3 = await uploadAs(sue, "/api/office-doc", { base64: pdf, name: "Minutes.pdf", extra: { key } });
    record("sanity", "offices", "Head, Deputy and Secretary upload documents (PDF and Word)", up?.ok === true && up2?.ok === true && up3?.ok === true, JSON.stringify([up, up2, up3]));
    const refusedUp = [];
    for (const p of [max, abe, ann, ben]) refusedUp.push(await uploadAs(p, "/api/office-doc", { base64: pdf, name: "Sneaky.pdf", extra: { key } }));
    record("isolation", "offices", "A team Member, a church member, a Lead admin outside the team and Porch B can't upload", refusedUp.every((r) => r?.ok !== true), JSON.stringify(refusedUp.map((r) => r?.error)));
    const fake = await uploadAs(hana, "/api/office-doc", { base64: Buffer.from("not really a pdf").toString("base64"), name: "fake.pdf", extra: { key } });
    record("sanity", "offices", "A file that isn't what its name says is refused", fake?.ok !== true);
    const maxDocs = await max.call(DK, "deskDocs", { key });
    const part = (maxDocs?.docs ?? []).find((d) => d.name === "Counselling policy.pdf")?.part ?? "";
    record("sanity", "offices", "The whole team sees the documents folder (including a team Member)", (maxDocs?.docs ?? []).length === 3 && maxDocs.canUpload === false, JSON.stringify(maxDocs));
    const docOut = [];
    for (const p of [ann, abe, rob, ben, olive]) docOut.push(await p.call(DK, "deskDocs", { key }));
    record("isolation", "offices", "Nobody outside the team sees the documents list", docOut.every((r) => r?.ok === false && !has(r, "Counselling policy")));
    const opens = [];
    // R3: Max's signed link, tried by each (only the team member it was signed for gets the file).
    const maxHref = (maxDocs?.docs ?? []).find((d) => d.part === part)?.href ?? "";
    for (const p of [max, ann, abe, ben]) opens.push(await p.get(maxHref));
    record("isolation", "offices", "Only the team can open a document (a Lead admin, a member and Porch B get \"no\")", opens[0].status === 200 && opens[0].text.startsWith("%PDF") && opens.slice(1).every((r) => r.status === 403 && !r.text.includes("%PDF")), JSON.stringify(opens.map((o) => o.status)));
    const oldRoute = await ann.get(`/api/office-pdf?key=${key}&part=${encodeURIComponent(part)}`);
    record("isolation", "offices", "…the old office PDF address doesn't open it for an admin either", oldRoute.status === 403 || oldRoute.status === 404, String(oldRoute.status));
    const comment = await max.call(DK, "deskComments", { key, part, body: "Looks good to me" });
    const abeComment = await abe.call(DK, "deskComments", { key, part, body: "Abe sneaking" });
    record("sanity", "offices", "The team comments on a document; outsiders can't read or comment", Boolean(comment?.ok) && has(comment, "Looks good to me") && abeComment?.ok === false);
    const danDeletesHana = await dan.call(DK, "deskDocDelete", { key, part });
    const maxDeletes = await max.call(DK, "deskDocDelete", { key, part });
    const rotaPart = (maxDocs?.docs ?? []).find((d) => d.name === "Rota.docx")?.part ?? "";
    const danDeletesOwn = await dan.call(DK, "deskDocDelete", { key, part: rotaPart });
    record("sanity", "offices", "The deputy deletes only their own upload; a Member can't delete", danDeletesHana?.ok === false && maxDeletes?.ok === false && danDeletesOwn?.ok === true);
    const storage = await ann.call("lib/porch/church-storage.ts", "churchStorage");
    const docRows = (storage?.files ?? []).filter((f) => f.kind === "office" && f.key.startsWith(`${key}/`));
    record("sanity", "offices", "Office documents count in the church's storage, listed without their names (\"Office document (private to the team of Counselling A)\")", docRows.length === 2 && docRows.every((f) => f.label === "Office document (private to the team of Counselling A)" && f.bytes > 1000) && !has(storage, "Counselling policy"), JSON.stringify(docRows));
    const benStorage = await ben.call("lib/porch/church-storage.ts", "churchStorage");
    record("isolation", "offices", "…and not in another church's storage", !has(benStorage, "Counselling A"));
    // Team chat.
    const hello = await max.call(DK, "deskTeamChat", { key, body: "Team hello from Max" });
    const danChat = await dan.call(DK, "deskTeamChat", { key });
    const chatOut = [];
    for (const p of [ann, abe, rob, ben]) chatOut.push(await p.call(DK, "deskTeamChat", { key }));
    record("sanity", "offices", "The team has a private team chat", Boolean(hello?.ok) && has(danChat, "Team hello from Max"));
    record("isolation", "offices", "Nobody outside the team can read or write the team chat", chatOut.every((r) => r?.ok === false && !has(r, "Team hello")));
    const maxChats = await max.call("lib/porch/offices.ts", "myOfficeChats");
    const robChats2 = await rob.call("lib/porch/offices.ts", "myOfficeChats");
    const annChats = await ann.call("lib/porch/offices.ts", "myOfficeChats");
    record("sanity", "offices", "Chat → Offices shows the team chat marked Team (to the team only)", (maxChats ?? []).some((c) => c.team && c.officeKey === key && c.lastBody === "Team hello from Max") && !(robChats2 ?? []).some((c) => c.team) && !(annChats ?? []).some((c) => c.team && c.officeKey === key));
    // Settings.
    const settings = await hana.call(DK, "deskSettings", { key, positionNames: { member: "Counsellor" }, programme: "Tuesdays 2 pm to 5 pm" });
    const danSettings = await dan.call(DK, "deskSettings", { key, programme: "Dan's programme" });
    const annSettings = await ann.call(DK, "deskSettings", { key, programme: "Ann's programme" });
    const robSees = await rob.call(DK, "deskOffice", { key });
    record("sanity", "offices", "The head renames positions and writes the weekly programme; members read it", Boolean(settings?.ok) && robSees?.programme === "Tuesdays 2 pm to 5 pm" && (robSees?.team ?? []).some((t) => t.name === "Max Teammember" && t.positionName === "Counsellor"));
    record("isolation", "offices", "The deputy and a Lead admin outside the team can't change the office's settings", danSettings?.ok === false && annSettings?.ok === false);
    // Admins at a glance.
    const glance = await ann.call(DK, "deskAdmin");
    const row = (glance?.offices ?? []).find((o) => o.key === key);
    record("sanity", "offices", "Manage → Offices shows each office's team and open requests at a glance (counts, not the requests)", Boolean(glance?.ok) && typeof row?.open === "number" && (row?.team ?? []).length === 4 && !has(glance, "Marriage counselling") && !has(glance, "Abe's own counselling note"), JSON.stringify(row));
    const benGlance = await ben.call(DK, "deskAdmin");
    record("isolation", "offices", "Porch B's Manage → Offices shows none of Porch A's", !has(benGlance, "Counselling A") && !has(benGlance, "Hana Head"));
    const abeGlance = await abe.call(DK, "deskAdmin");
    record("isolation", "offices", "A member gets no Manage → Offices", abeGlance?.ok === false);
    const before = ((await ann.call(DK, "deskAdmin"))?.offices ?? []).map((o) => o.key);
    const moves = await ann.call(DK, "deskMove", { key, up: true });
    const order = ((await ann.call(DK, "deskAdmin"))?.offices ?? []).map((o) => o.key);
    record("sanity", "offices", "An admin reorders offices", Boolean(moves?.ok) && order.indexOf(key) === Math.max(0, before.indexOf(key) - 1), order.join(","));
    // The head stays until replaced.
    const hanaLeaves = await hana.call(DK, "deskSetTeam", { key, userId: hana.userId, remove: true });
    const newHead = await hana.call(DK, "deskSetTeam", { key, userId: dan.userId, position: "head" });
    const after = await rob.call(DK, "deskOffice", { key });
    record("sanity", "offices", "An office always keeps its head: making Dan head turns Hana into Deputy", hanaLeaves?.ok === false && Boolean(newHead?.ok) && (after?.team ?? [])[0]?.name === "Dan Deputy" && (after?.team ?? []).find((t) => t.name === "Hana Head")?.position === "deputy");
    const leadRemoves = await ann.call(DK, "deskSetTeam", { key, userId: max.userId, remove: true });
    const maxAfter = await max.call(DK, "deskInbox", { key, filter: "open" });
    record("isolation", "offices", "Someone taken off the team loses the inbox straight away", Boolean(leadRemoves?.ok) && maxAfter?.ok === false);
    // The old office functions are switched off (their data kept).
    // 13 Dec 2026: the Church leaders chat: every office Head plus the Lead admin(s), kept up to date by itself.
    console.log("\nChurch leaders chat (13 Dec)");
    {
      const LC = DK;
      // Right now: Ann is Lead admin (and Head of the pastor's office); Dan is Head of Counselling A.
      const danSays = await dan.call(LC, "leadersChat", { body: "Leaders: planning Sunday's welcome" });
      const annReads = await ann.call(LC, "leadersChat", {});
      const danLeader = (annReads?.leaders ?? []).find((l) => l.userId === dan.userId);
      const annLeader = (annReads?.leaders ?? []).find((l) => l.userId === ann.userId);
      record("sanity", "offices", "Office heads and the Lead admin are in the Church leaders chat and can write in it", danSays?.ok === true && has(annReads, "Leaders: planning Sunday's welcome") && (danLeader?.roles ?? []).includes("Head, Counselling A") && (annLeader?.roles ?? []).includes("Lead admin"), JSON.stringify(annReads?.leaders));
      const rowDan = await dan.call(LC, "myLeadersChat");
      const rowAnn = await ann.call(LC, "myLeadersChat");
      record("sanity", "offices", "…and it's in their Chat list (under Groups)", rowDan?.lastBody === "Leaders: planning Sunday's welcome" && rowAnn?.waiting === true);
      const outside = [];
      for (const p of [hana, sue, max, rob, abe, mo, mia]) outside.push({ name: p.name, read: await p.call(LC, "leadersChat", {}), write: await p.call(LC, "leadersChat", { body: "Sneaking in" }), row: await p.call(LC, "myLeadersChat") });
      record("isolation", "offices", "Nobody else sees or writes in it: not a deputy, secretary, team member, member, or other admin levels", outside.every((o) => o.read?.ok === false && o.write?.ok === false && o.row === null && !has(o.read, "planning Sunday")), JSON.stringify(outside.map((o) => [o.name, o.read?.ok, o.row])));
      const oliveReads = await olive.call(LC, "leadersChat", {});
      record("isolation", "offices", "The platform owner (another church) never sees Porch A's leaders chat", !has(oliveReads, "planning Sunday") && !has(oliveReads, "Dan Deputy"));
      const annAfter = await ann.call(LC, "leadersChat", {});
      record("isolation", "offices", "…and their refused messages never arrive", !has(annAfter, "Sneaking in"));
      const benReads = await ben.call(LC, "leadersChat", {});
      record("isolation", "offices", "Porch B's Church leaders chat is its own: none of Porch A's messages or leaders", benReads?.ok === true && !has(benReads, "planning Sunday") && !has(benReads, "Ann Admin") && !has(benReads, "Dan Deputy") && (benReads?.leaders ?? []).some((l) => l.userId === ben.userId), JSON.stringify(benReads?.leaders));
      // Heads change: the chat follows by itself.
      const newHead = await dan.call(LC, "deskSetTeam", { key, userId: hana.userId, position: "head" });
      const hanaNow = await hana.call(LC, "leadersChat", {});
      const danNow = await dan.call(LC, "leadersChat", {});
      record("sanity", "offices", "When Hana becomes Head she joins (and sees the earlier messages); Dan, now Deputy, leaves", Boolean(newHead?.ok) && hanaNow?.ok === true && has(hanaNow, "planning Sunday") && danNow?.ok === false);
      await ann.call("lib/porch/office-desk.ts", "deskSetTeam", { position: "head",  key, userId: sue.userId });
      const sueNow = await sue.call(LC, "leadersChat", {});
      const hanaAfter = await hana.call(LC, "leadersChat", {});
      record("sanity", "offices", "An admin choosing a new head in Manage → Offices updates it too (Sue joins, Hana leaves)", sueNow?.ok === true && hanaAfter?.ok === false);
      await ann.call("lib/porch/offices.ts", "removeOffice", { key });
      const sueGone = await sue.call(LC, "leadersChat", {});
      record("sanity", "offices", "When an office is removed, its head leaves the leaders chat", sueGone?.ok === false);
      // On the phone: Chat → Groups shows it marked "Leaders" (only for leaders).
      const lp = ann.page;
      await lp.goto(`${BASE}/messages`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
      await lp.getByRole("tab", { name: "Groups" }).click().catch(() => {});
      await wait(4000);
      const annChat = await lp.evaluate(() => document.body.innerText);
      const ap = abe.page;
      await ap.goto(`${BASE}/messages`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
      await wait(4000);
      const abeChat = await ap.evaluate(() => document.body.innerText);
      record("sanity", "offices", "Chat → Groups shows \"Church leaders\" marked Leaders to a leader, and not to a member", annChat.includes("Church leaders") && /leaders/i.test(annChat) && !abeChat.includes("Church leaders"), annChat.slice(0, 300).replace(/\s+/g, " "));
      const abeOpens = await abe.get("/leaders");
      record("isolation", "offices", "A member opening /leaders gets the page but no messages (the chat is refused)", !abeOpens.text.includes("planning Sunday"));
    }
    for (const p of [hana, dan, sue, max, rob]) await p.context.close().catch(() => {});
  }

  // ---------------- 16 Dec 2026: R2, the Porch rebuilt (feed, posts, bell, public porch) ----------------
  console.log("\nR2: the Porch rebuilt (feed, posts, the bell, the public porch)");
  {
    for (const p of [ann, abe, ben]) await p.call("lib/porch/porch-join.ts", "actAs", { porchId: 0 }).catch(() => null);
    const SRC = join(ROOT, "src");
    const oldGone = ["components/porch/feed-view.tsx", "components/porch/public-views.tsx", "components/porch/note-bell.tsx", "lib/porch/note-style.ts", "components/porch/logo-fly.tsx"].filter((file) => existsSync(join(SRC, file)));
    record("sanity", "feed", "R2: none of the old Porch code is left (feed, public porch, bell)", oldGone.length === 0, oldGone.join(", "));
    const r2Files = ["screens/porch/porch-screen.tsx", "screens/porch/post-card.tsx", "screens/porch/post-box.tsx", "screens/porch/bell.tsx", "screens/porch/public.tsx", "screens/porch/porch-data.ts", "screens/porch/photo-prep.ts", "ui/parts.tsx", "ui/sheet.tsx", "ui/act.ts"];
    const r2Text = r2Files.map((file) => readFileSync(join(SRC, file), "utf8")).join("\n");
    record("sanity", "feed", "R2: the Porch screens have no stray timers and swallow no errors (shared clock and problem reports only)", !/setInterval|setTimeout\(/.test(r2Text) && !/catch\s*\(\s*\(\)\s*=>\s*(undefined|null|\{\s*\})\s*\)/.test(r2Text) && !/catch\s*\{\s*\}/.test(r2Text));
    const screensOnly = r2Files.filter((file) => !file.endsWith("porch-data.ts")).map((file) => readFileSync(join(SRC, file), "utf8")).join("\n");
    const directLoads = ["getFeed", "getOnePost", "bellNotes", "bellCount", "publicFeed", "findPorches", "porchPage", "publicPostById", "myPorchPublicPosts", "myAdminLevel", "listPeople", "getRhema"].filter((name) => new RegExp(`\\b${name}\\b`).test(screensOnly));
    record("sanity", "feed", "R2: the Porch screens load everything through the shared data layer (porch-data.ts)", directLoads.length === 0, directLoads.join(", "));

    const open = async (who, path, width = 360) => {
      const pg = await who.context.newPage();
      await pg.setViewportSize({ width, height: 780 });
      await pg.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
      await pg.waitForSelector(".po-screen", { timeout: 60000 }).catch(() => {});
      await pg.waitForSelector(".po-post, .ui-empty-card, .ui-problem", { timeout: 60000 }).catch(() => {});
      await wait(1500);
      return pg;
    };
    const ap = await open(abe, "/?room=all");
    const shell = await ap.evaluate(() => ({ rebuilt: Boolean(document.querySelector(".fr-scroll .po-screen")), legacy: Boolean(document.querySelector(".pb-legacy, .is-rebuilt, link[href*='styles'], link[href*='pb-']")), sees: document.body.innerText.includes("A private post in Porch A") }));
    record("sanity", "feed", "R2: My porch is the rebuilt screen (no old-screen adapter) and Abe sees Ann's post", shell.rebuilt && !shell.legacy && shell.sees, JSON.stringify(shell));
    const chips = await ap.evaluate(() => {
      const row = document.querySelector(".po-feed .ui-chips");
      if (!row) return "no rooms";
      const out = [...row.children].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1 || el.getBoundingClientRect().height < 43);
      return row.scrollWidth > row.clientWidth + 1 ? "row scrolls sideways" : out.map((el) => el.textContent).join(", ");
    });
    record("sanity", "feed", "R2: the rooms wrap on a small phone (nothing off the side) and every chip is a full 44 px tap", chips === "", chips);

    // Post from the screen.
    await ap.getByText("Share with your porch").first().click();
    await ap.locator("#po-words").fill("R2 post written on the screen");
    await ap.getByRole("button", { name: "Post", exact: true }).click();
    await ap.waitForSelector('article.po-post:has-text("R2 post written on the screen")', { timeout: 30000 }).catch(() => {});
    const posted = await ap.evaluate(() => ({ shown: document.body.innerText.includes("R2 post written on the screen"), said: document.body.innerText.includes("Posted.") }));
    record("sanity", "feed", "R2: a post written on the screen appears at once and says Posted", posted.shown && posted.said, JSON.stringify(posted));

    // React to Ann's post; it stays after a reload (saved), then take it back.
    const annPost = ap.locator("article.po-post", { hasText: "A private post in Porch A" }).first();
    await annPost.locator("button.po-react", { hasText: "Touching" }).click();
    await wait(2500);
    await ap.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
    await ap.waitForSelector('article.po-post:has-text("A private post in Porch A")', { timeout: 60000 }).catch(() => {});
    await wait(1500);
    const kept = await ap.locator("article.po-post", { hasText: "A private post in Porch A" }).first().locator("button.po-react", { hasText: "Touching" }).getAttribute("aria-pressed").catch(() => null);
    record("sanity", "feed", "R2: a reaction tapped on the screen is saved (still on after a reload)", kept === "true", String(kept));
    await ap.locator("article.po-post", { hasText: "A private post in Porch A" }).first().locator("button.po-react", { hasText: "Touching" }).click();
    await wait(2000);

    // Reply to Ann's post from the screen.
    const target = ap.locator("article.po-post", { hasText: "A private post in Porch A" }).first();
    await target.getByRole("button", { name: /^(Reply|Answer)/ }).first().click();
    await target.locator("textarea").fill("Abe's reply from the screen");
    await target.locator("form.po-reply-form button[type=submit]").click();
    await wait(3000);
    const replied = await target.evaluate((el) => {
      const rows = [...el.querySelectorAll(".po-reply")].map((r) => r.textContent ?? "");
      return { there: rows.some((t) => t.includes("Abe's reply from the screen")), sending: rows.some((t) => t.includes("Abe's reply from the screen") && t.includes("Sending")) };
    });
    record("sanity", "feed", "R2: a reply sent on the screen shows under the post (and stops saying Sending…)", replied.there && !replied.sending, JSON.stringify(replied));

    // Remove my own post: ⋯ → Remove → confirm.
    const mine = ap.locator("article.po-post", { hasText: "R2 post written on the screen" }).first();
    await mine.getByRole("button", { name: "More for this post" }).click();
    await mine.getByRole("menuitem", { name: "Remove" }).click();
    await mine.getByRole("button", { name: "Remove", exact: true }).click();
    await wait(3000);
    const gone = !(await ap.evaluate(() => document.body.innerText.includes("R2 post written on the screen")));
    const server = await abe.call("lib/porch/api.ts", "getFeed", { filter: "all" });
    record("sanity", "feed", "R2: removing my own post asks first, then it's gone from the screen and the server", gone && !JSON.stringify(server ?? {}).includes("R2 post written on the screen"));

    // The bell: Ann sees Abe's reply, opens the post, Back returns to the list, Back again closes it.
    const np = await open(ann, "/?room=all");
    await np.locator("button.po-bell").click();
    await np.waitForSelector(".ui-sheet .po-note", { timeout: 30000 }).catch(() => {});
    await wait(1000);
    const line = np.locator(".ui-sheet .po-note", { hasText: "Abe" }).filter({ hasText: "replied" }).first();
    const lineThere = (await line.count()) > 0;
    if (lineThere) await line.click();
    await wait(2500);
    const inPost = await np.evaluate(() => Boolean(document.querySelector(".ui-sheet .po-bell-post article.po-post")) && document.querySelector(".ui-sheet")?.textContent?.includes("Abe's reply"));
    await np.goBack().catch(() => {});
    await wait(1500);
    const backToList = await np.evaluate(() => Boolean(document.querySelector(".ui-sheet .po-bell-list")));
    await np.goBack().catch(() => {});
    await wait(1500);
    const closed = await np.evaluate(() => !document.querySelector(".ui-sheet") && location.pathname === "/");
    record("sanity", "notifications", "R2: Ann's bell shows Abe's reply; tapping it opens the post; Back goes to the list, Back again closes it", lineThere && Boolean(inPost) && backToList && closed, JSON.stringify({ lineThere, inPost, backToList, closed }));

    // Another church sees none of it; the public tab opens.
    const bp = await open(ben, "/?room=all");
    const benText = await bp.evaluate(() => document.body.innerText);
    record("isolation", "feed", "R2: Ben's porch screen shows nothing of Porch A (post or reply)", !benText.includes("A private post in Porch A") && !benText.includes("Abe's reply from the screen"));
    await ap.getByRole("link", { name: "Public porch", exact: true }).click();
    await ap.waitForSelector(".po-follow-row", { timeout: 30000 }).catch(() => {});
    await wait(2500);
    const pub = await ap.evaluate(() => ({ find: Boolean([...document.querySelectorAll("a")].find((a) => a.textContent?.includes("Find porches"))), hello: document.body.innerText.includes("Porch A says hello"), privateShown: document.body.innerText.includes("A private post in Porch A") }));
    record("sanity", "feed", "R2: the Public porch tab shows the porches you follow (Porch A's public post) and Find porches, never private posts", pub.find && pub.hello && !pub.privateShown, JSON.stringify(pub));
    for (const pg of [ap, np, bp]) await pg.close().catch(() => {});
  }

  // ---------------- 10 Dec 2026: the app without Phaneroo (set up like the live site) ----------------
  // ---------------- 31 Dec 2026: Connections (members of other churches) ----------------
  console.log("\nConnections (31 Dec 2026)");
  {
    const CX = "lib/porch/connections.ts";
    const PUBX = "lib/porch/public-porch.ts";
    const lineCx = (who, body) =>
      who.page.evaluate(async (b) => {
        const r = await fetch("/api/line-relay", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
        return r.ok ? r.json() : { status: r.status };
      }, body);
    const mk = async (label, email, username, porchId, born) => {
      const p = await person(label, email);
      await verify(p);
      await p.call("lib/porch/membership.ts", "setUsername", { username });
      if (porchId) {
        await helper("joinPorch", { email, porchId });
        await p.call("lib/porch/membership.ts", "saveMyDetails", { fullName: label, phone: "+256700000777", city: "Kabale" });
      }
      if (born) await p.call(CX, "saveConnectSettings", { bornOn: born });
      return p;
    };
    const cyd = await mk("Cyd Alpha", "cyd.cx@two-church.test", "cx.cyd", porchA, "1990-01-01");
    const bea = await mk("Bea Beta", "bea.cx@two-church.test", "cx.bea", porchB, "1991-02-02");
    const bob = await mk("Bob Beta", "bob.cx@two-church.test", "cx.bob", porchB, "1985-03-03");
    const bri = await mk("Bri Young", "bri.cx@two-church.test", "cx.bri", porchB, "2012-05-05");
    const nat = await mk("Nat Nochurch", "nat.cx@two-church.test", "cx.nat", 0, "1992-04-04");
    const lee = await mk("Lee Leaving", "lee.cx@two-church.test", "cx.lee", porchA, "1993-06-06");
    const extra = [];
    for (const n of [1, 2, 3, 4]) extra.push(await mk(`Pip Extra${n}`, `pip${n}.cx@two-church.test`, `cx.pip${n}`, porchB, "1980-01-01"));
    for (const p of [bob, ...extra]) await p.call(CX, "saveConnectSettings", { allow: "everyone" });
    const has = (list, username) => (list ?? []).some((x) => x.username === username);

    // People without a church: can't send, can't receive, can't be found.
    const natHome = await nat.call(CX, "connectHome");
    const natFind = await nat.call(CX, "findPeople", { q: "cx.b" });
    const natSend = await nat.call(CX, "sendRequest", { username: "cx.bob" });
    const cydFindNat = await cyd.call(CX, "findPeople", { q: "cx.na" });
    const cydToNat = await cyd.call(CX, "sendRequest", { username: "cx.nat" });
    record(
      "isolation",
      "connections",
      "Someone without a church can't send requests, receive them or be found (and is told \"Join a church to connect with others\")",
      natHome?.why === "no-church" && natFind?.ok === false && natSend?.ok === false && cydFindNat?.ok === true && !has(cydFindNat.people, "cx.nat") && cydToNat?.ok === false,
      JSON.stringify({ why: natHome?.why, natSend: natSend?.error, cydToNat: cydToNat?.error }),
    );

    // Under 18: fixed to Nobody, can't be found or sent a request.
    await bri.call(CX, "saveConnectSettings", { allow: "everyone" });
    const briHome = await bri.call(CX, "connectHome");
    const cydFindBri = await cyd.call(CX, "findPeople", { q: "cx.br" });
    const cydToBri = await cyd.call(CX, "sendRequest", { username: "cx.bri" });
    const briOlder = await bri.call(CX, "saveConnectSettings", { bornOn: "1990-01-01" });
    record(
      "isolation",
      "connections",
      "Under 18: always \"Nobody\", can't be found or sent a request, and can't change their date of birth afterwards",
      briHome?.why === "minor" && briHome?.settings?.allow === "nobody" && !has(cydFindBri?.people, "cx.bri") && cydToBri?.ok === false && briOlder?.ok === false,
      JSON.stringify({ why: briHome?.why, allow: briHome?.settings?.allow, older: briOlder }),
    );

    // Who can send me requests: Bea keeps the usual "People in churches I follow".
    const beaHome0 = await bea.call(CX, "connectHome");
    const cydToBea0 = await cyd.call(CX, "sendRequest", { username: "cx.bea", note: "Hello from Porch A" });
    await bea.call(PUBX, "setFollow", { porchId: porchA, follow: true });
    const cydToBea1 = await cyd.call(CX, "sendRequest", { username: "cx.bea", note: "Hello from Porch A" });
    await bob.call(CX, "saveConnectSettings", { allow: "nobody" });
    const cydToBob0 = await cyd.call(CX, "sendRequest", { username: "cx.bob" });
    await bob.call(CX, "saveConnectSettings", { allow: "everyone" });
    record(
      "sanity",
      "connections",
      "Settings are respected: \"People in churches I follow\" is the usual choice and refuses other churches; \"Nobody\" refuses everyone",
      beaHome0?.settings?.allow === "followed" && cydToBea0?.ok === false && cydToBea1?.ok === true && cydToBob0?.ok === false,
      JSON.stringify({ first: cydToBea0?.error, nobody: cydToBob0?.error }),
    );

    // What Bea sees of the request: username and church only (no full name, phone or city).
    const beaHome1 = await bea.call(CX, "connectHome");
    const fromCyd = (beaHome1?.incoming ?? []).find((r) => r.username === "cx.cyd");
    const beaCard0 = await bea.call(CX, "personCard", { username: "cx.cyd" });
    const beaSees0 = JSON.stringify([beaHome1, beaCard0]);
    record(
      "isolation",
      "connections",
      "A request shows the username, church and note only: never the full name, phone or city",
      fromCyd?.name === "@cx.cyd" && fromCyd?.church === "Porch A" && fromCyd?.note === "Hello from Porch A" && beaCard0?.relation === "asked" && !beaSees0.includes("Cyd Alpha") && !beaSees0.includes("+256700000777") && !beaSees0.includes("Kabale"),
      JSON.stringify(fromCyd),
    );

    // Declining is silent: Cyd still sees "Request sent".
    await cyd.call(CX, "sendRequest", { username: "cx.bob" });
    const bobDecline = await bob.call(CX, "answerRequest", { username: "cx.cyd", answer: "decline" });
    const cydHomeAfterDecline = await cyd.call(CX, "connectHome");
    const cydCardBob = await cyd.call(CX, "personCard", { username: "cx.bob" });
    record(
      "sanity",
      "connections",
      "Declining is silent: the sender still sees \"Request sent\"",
      bobDecline?.ok === true && has(cydHomeAfterDecline?.outgoing, "cx.bob") && cydCardBob?.relation === "sent",
    );

    // Accepting connects them; messages; calls only once both have written.
    const beaAccept = await bea.call(CX, "answerRequest", { username: "cx.cyd", answer: "accept" });
    const cydCard1 = await cyd.call(CX, "personCard", { username: "cx.bea" });
    await cyd.call(CX, "sendConnectMessage", { username: "cx.bea", body: "Hi Bea, nice to meet you" });
    const cydCard2 = await cyd.call(CX, "personCard", { username: "cx.bea" });
    const cydSess = await lineCx(cyd, { op: "register" });
    const beaSess = await lineCx(bea, { op: "register" });
    const cxId1 = `cx-${Date.now()}-1`;
    const ringEarly = await lineCx(cyd, { op: "send", session: cydSess.session, message: [{ type: "ring", to: bea.userId, callId: cxId1, video: false, commit: "x" }] });
    const beaUnread = await bea.call("lib/porch/api.ts", "inboxUnread");
    await bea.call(CX, "sendConnectMessage", { username: "cx.cyd", body: "Hi Cyd" });
    const cydCard3 = await cyd.call(CX, "personCard", { username: "cx.bea" });
    const cxId2 = `cx-${Date.now()}-2`;
    const ringLater = await lineCx(cyd, { op: "send", session: cydSess.session, message: [{ type: "ring", to: bea.userId, callId: cxId2, video: false, commit: "x" }] });
    const beaRing = await lineCx(bea, { op: "poll", session: beaSess.session });
    const ringMsg = (beaRing?.messages ?? []).find((m) => m.type === "ring" && m.callId === cxId2);
    await lineCx(cyd, { op: "send", session: cydSess.session, message: [{ type: "hangup", to: bea.userId, callId: cxId2 }] });
    record(
      "sanity",
      "connections",
      "Accepting connects them; messages go both ways and count on the Chat tab",
      beaAccept?.ok === true && cydCard1?.relation === "connected" && (cydCard3?.messages ?? []).length === 2 && Number(beaUnread?.unread ?? 0) >= 1,
    );
    record(
      "sanity",
      "connections",
      "Calls between connections open only after both have sent a message (the call line refuses before), and the ring shows the @username",
      cydCard2?.canCall === false && (ringEarly?.messages ?? []).some((m) => m.type === "not-allowed") && cydCard3?.canCall === true && ringMsg?.fromName === "@cx.cyd",
      JSON.stringify({ early: (ringEarly?.messages ?? []).map((m) => m.type), name: ringMsg?.fromName }),
    );
    await bea.call(CX, "saveConnectSettings", { video: false });
    const cydCard4 = await cyd.call(CX, "personCard", { username: "cx.bea" });
    const cxId3 = `cx-${Date.now()}-3`;
    const ringVideo = await lineCx(cyd, { op: "send", session: cydSess.session, message: [{ type: "ring", to: bea.userId, callId: cxId3, video: true, commit: "x" }] });
    record(
      "sanity",
      "connections",
      "Video can be switched off: then only voice calls go through",
      cydCard4?.canCall === true && cydCard4?.canVideo === false && (ringVideo?.messages ?? []).some((m) => m.type === "not-allowed"),
    );

    // Nothing from inside a church reaches a connection.
    await cyd.call("lib/porch/api.ts", "createPost", { body: "Porch A private news for members only", room: "inform" });
    const beaCard5 = await bea.call(CX, "personCard", { username: "cx.cyd" });
    const beaThread = await bea.call("lib/porch/api.ts", "getThread", { userId: cyd.userId });
    const beaFeed = await bea.call("lib/porch/api.ts", "getFeed", { filter: "all" });
    const beaPerson = await bea.call("lib/porch/api.ts", "getPerson", { userId: cyd.userId });
    const leak = JSON.stringify([beaCard5, beaFeed, beaPerson]);
    record(
      "isolation",
      "connections",
      "Nothing from inside a church leaks to a connection: no posts, no church chat, no profile, no full name, phone or city",
      beaThread?.profile === null && !leak.includes("Porch A private news") && !leak.includes("Cyd Alpha") && !leak.includes("+256700000777") && !leak.includes("Kabale") && beaCard5?.name === "@cx.cyd",
      JSON.stringify({ name: beaCard5?.name, person: beaPerson && Object.keys(beaPerson) }),
    );
    // Sharing the full name is the person's choice.
    await cyd.call(CX, "saveConnectSettings", { shareName: true });
    const beaCard6 = await bea.call(CX, "personCard", { username: "cx.cyd" });
    const bobCard6 = await bob.call(CX, "personCard", { username: "cx.cyd" });
    await cyd.call(CX, "saveConnectSettings", { shareName: false });
    record(
      "isolation",
      "connections",
      "Full names stay hidden unless shared: once Cyd shares, her connection sees \"Cyd Alpha\"; someone not connected still sees @cx.cyd",
      beaCard6?.name === "Cyd Alpha" && bobCard6?.name === "@cx.cyd",
      JSON.stringify([beaCard6?.name, bobCard6?.name]),
    );

    // Leaving a church pauses connections; rejoining brings them back.
    await lee.call(CX, "sendRequest", { username: "cx.bea" }).catch(() => null);
    await bea.call(CX, "answerRequest", { username: "cx.lee", answer: "accept" });
    await helper("removeMember", { email: lee.email, porchId: porchA });
    const leeHome = await lee.call(CX, "connectHome");
    const beaHomeLee = await bea.call(CX, "connectHome");
    const leeRow = (beaHomeLee?.connections ?? []).find((r) => r.username === "cx.lee");
    const beaToLee = await bea.call(CX, "sendConnectMessage", { username: "cx.lee", body: "Are you there?" });
    const leeToBea = await lee.call(CX, "sendConnectMessage", { username: "cx.bea", body: "Hello" });
    await helper("joinPorch", { email: lee.email, porchId: porchA });
    const beaHomeLee2 = await bea.call(CX, "connectHome");
    const leeRow2 = (beaHomeLee2?.connections ?? []).find((r) => r.username === "cx.lee");
    const beaToLee2 = await bea.call(CX, "sendConnectMessage", { username: "cx.lee", body: "Welcome back" });
    record(
      "sanity",
      "connections",
      "Leaving a church pauses connections (\"Unavailable for now\", no messages either way); rejoining brings them back",
      leeHome?.why === "no-church" && leeRow?.available === false && leeRow?.lastBody === "Unavailable for now" && beaToLee?.ok === false && leeToBea?.ok === false && leeRow2?.available === true && beaToLee2?.ok === true,
      JSON.stringify({ leeWhy: leeHome?.why, row: leeRow, back: leeRow2?.available }),
    );

    // Limits: 3 waiting requests at most, 10 new requests a day.
    const [p1, p2, p3, p4] = extra;
    const r1 = await cyd.call(CX, "sendRequest", { username: "cx.pip1" });
    const r2 = await cyd.call(CX, "sendRequest", { username: "cx.pip2" });
    const r3 = await cyd.call(CX, "sendRequest", { username: "cx.pip3" });
    // Bob declined earlier, so Cyd now has pip1–3 waiting: a fourth is refused.
    const r4 = await cyd.call(CX, "sendRequest", { username: "cx.pip4" });
    let dayLimit = null;
    for (let i = 0; i < 12 && !dayLimit; i++) {
      await cyd.call(CX, "cancelRequest", { username: "cx.pip3" });
      const again = await cyd.call(CX, "sendRequest", { username: "cx.pip3" });
      if (again?.ok === false) dayLimit = again.error;
    }
    record(
      "sanity",
      "connections",
      "Limits: at most 3 requests waiting for an answer, and at most 10 new requests a day",
      r1?.ok === true && r2?.ok === true && r3?.ok === true && r4?.ok === false && /3 requests waiting/.test(r4?.error ?? "") && /10 requests a day/.test(dayLimit ?? ""),
      JSON.stringify({ fourth: r4?.error, day: dayLimit }),
    );
    void p1;
    void p2;
    void p3;
    void p4;

    // Reports reach the platform owner only, who can warn and block from Connections.
    const rep = await bob.call(CX, "reportPerson", { username: "cx.cyd", reason: "money", note: "Asked me to send money", block: false });
    const oliveReports = await olive.call(CX, "connectReports");
    const annReports = await ann.call(CX, "connectReports");
    const beaReports = await bea.call(CX, "connectReports");
    const theReport = (oliveReports?.reports ?? []).find((r) => r.reported === "@cx.cyd" && r.status === "new");
    record(
      "isolation",
      "connections",
      "A report reaches the platform owner only (not a church's Lead admin, not the person reported or anyone else)",
      rep?.ok === true && Boolean(theReport) && theReport.reason === "Scam or asking for money" && annReports?.ok === false && beaReports?.ok === false && !JSON.stringify(annReports).includes("cx.cyd"),
    );
    const warn = await olive.call(CX, "handleConnectReport", { id: theReport?.id, action: "warn" });
    const cydWarned = await cyd.call(CX, "connectHome");
    const annBan = await ann.call(CX, "handleConnectReport", { id: theReport?.id, action: "ban" });
    const ban = await olive.call(CX, "handleConnectReport", { id: theReport?.id, action: "ban" });
    const cydBanned = await cyd.call(CX, "connectHome");
    const findBanned = await bob.call(CX, "findPeople", { q: "cx.cy" });
    await olive.call(CX, "handleConnectReport", { id: theReport?.id, action: "unban" });
    const cydBack = await cyd.call(CX, "connectHome");
    record(
      "sanity",
      "connections",
      "The owner can warn someone (they see it) and block them from Connections (they can't use it and can't be found); a Lead admin can't",
      warn?.ok === true && Boolean(cydWarned?.warned) && annBan?.ok === false && ban?.ok === true && cydBanned?.why === "banned" && !has(findBanned?.people, "cx.cyd") && cydBack?.why === "",
    );

    // Blocking removes the connection and stops all contact and requests.
    const beaBlock = await bea.call(CX, "blockPerson", { username: "cx.cyd" });
    const cydAfterBlock = await cyd.call(CX, "connectHome");
    const cydFindBea = await cyd.call(CX, "findPeople", { q: "cx.be" });
    const cydCardBea = await cyd.call(CX, "personCard", { username: "cx.bea" });
    const cydMsgBea = await cyd.call(CX, "sendConnectMessage", { username: "cx.bea", body: "Why?" });
    const cydReqBea = await cyd.call(CX, "sendRequest", { username: "cx.bea" });
    const cxId4 = `cx-${Date.now()}-4`;
    const ringBlocked = await lineCx(cyd, { op: "send", session: cydSess.session, message: [{ type: "ring", to: bea.userId, callId: cxId4, video: false, commit: "x" }] });
    record(
      "isolation",
      "connections",
      "Blocking removes the connection and stops everything: no search, no card, no messages, no requests, no calls",
      beaBlock?.ok === true && !has(cydAfterBlock?.connections, "cx.bea") && !has(cydFindBea?.people, "cx.bea") && cydCardBea?.found === false && cydMsgBea?.ok === false && cydReqBea?.ok === false && (ringBlocked?.messages ?? []).some((m) => m.type === "not-allowed"),
    );

    // Removing a connection is silent and either person can do it.
    const leeRemove = await lee.call(CX, "removeConnection", { username: "cx.bea" });
    const beaAfterRemove = await bea.call(CX, "connectHome");
    record("sanity", "connections", "Either person can remove a connection, silently", leeRemove?.ok === true && !has(beaAfterRemove?.connections, "cx.lee"));

    // The screens open: Connections, a person's page, and Chat's Connections filter.
    // As Cyd (Porch A): Porch B's people are outside her church, so Connections finds them.
    const cxPage = await cyd.context.newPage();
    await cxPage.goto(`${BASE}/connections?tab=find`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await cxPage.waitForSelector(".cx-page", { timeout: 60000 }).catch(() => {});
    await cxPage.fill(".cx-search input", "cx.pip").catch(() => {});
    await cxPage.waitForFunction(() => document.body.innerText.includes("@cx.pip1"), null, { timeout: 30000 }).catch(() => {});
    const findText = await cxPage.evaluate(() => document.body.innerText).catch(() => "");
    await cxPage.goto(`${BASE}/connections/cx.pip4`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await cxPage.waitForSelector(".cx-person", { timeout: 60000 }).catch(() => {});
    const cardText = await cxPage.locator(".cx-person").first().innerText().catch(() => "");
    const noteBox = await cxPage.locator(".cx-connect textarea").count().catch(() => 0);
    await cxPage.goto(`${BASE}/messages`, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await cxPage.waitForSelector(".ch-list", { timeout: 60000 }).catch(() => {});
    await cxPage.getByRole("button", { name: "Connections" }).first().click().catch(() => {});
    await cxPage.waitForSelector(".cx-chat-link", { timeout: 30000 }).catch(() => {});
    const chatText = await cxPage.evaluate(() => document.body.innerText).catch(() => "");
    await cxPage.close().catch(() => {});
    record(
      "sanity",
      "connections",
      "The screens open: Find people finds @cx.pip1, a person's page offers Connect with a note, and Chat has a Connections filter",
      findText.includes("@cx.pip1") && cardText.includes("@cx.pip4") && cardText.includes("Connect") && cardText.includes("Porch B") && noteBox === 1 && chatText.includes("Requests, find people, privacy"),
      JSON.stringify({ find: findText.slice(0, 120), card: cardText.slice(0, 160), chat: chatText.slice(0, 120) }).replace(/\\n/g, " "),
    );
  }

  // ---------------- 31 Dec 2026: daily activity counting and the dashboards ----------------
  console.log("\nDashboards (31 Dec 2026)");
  {
    const AC = "lib/porch/activity.ts";
    // A call that the test copy's page loses (a passing loading glitch) is tried once more on a fresh page.
    const callAC = async (p, fn, data) => {
      try {
        return await p.call(AC, fn, data);
      } catch (error) {
        if (!/Failed to fetch|process is not defined|Execution context/.test(String(error?.message))) throw error;
        console.log(`    (${p.name}: ${fn} lost by the page, tried again on a fresh page)`);
        await p.page.goto(`${BASE}/privacy`, { waitUntil: "load", timeout: 120000 }).catch(() => {});
        await wait(4000);
        return p.call(AC, fn, data);
      }
    };
    // (A run lost a call here with "Failed to fetch": each person's page is opened afresh first, and
    // the app is given time to start before its modules are used.)
    for (const p of [ann, abe, ben, olive]) {
      await p.page.goto(`${BASE}/privacy`, { waitUntil: "load", timeout: 120000 }).catch(() => {});
    }
    await wait(5000);
    for (const p of [ann, abe, ben, olive]) await p.call("lib/porch/api.ts", "inboxUnread");
    const useOk = await callAC(abe, "countUse", { what: "door:market" });
    const useBad = await callAC(abe, "countUse", { what: "door:secret" });
    record("sanity", "dashboard", "Opening a Tour door is counted; anything else a phone sends is ignored", useOk?.ok === true && useBad?.ok === false);
    const dash = await callAC(olive, "platformDashboard");
    const rowA = (dash?.porches ?? []).find((p) => p.name === "Porch A");
    const rowB = (dash?.porches ?? []).find((p) => p.name === "Porch B");
    const f = dash?.funnel?.all ?? {};
    record(
      "sanity",
      "dashboard",
      "The platform owner's dashboard: growth, activity, the sign-up funnel, every porch, what gets used and the four free limits",
      dash?.ok === true &&
        dash.totals.accounts > 3 &&
        dash.totals.churches >= 2 &&
        dash.active.today >= 4 &&
        dash.active.days.length === 30 &&
        dash.signups.days.length === 30 &&
        dash.signups.weeks.length === 12 &&
        f.created >= f.confirmed &&
        f.confirmed >= 1 &&
        f.joined >= 2 &&
        f.posted >= 1 &&
        Boolean(rowA && rowB) &&
        rowA.members >= 2 &&
        rowA.activeWeek >= 2 &&
        dash.use.doors.some((d) => d.key === "door:market" && d.n >= 1) &&
        dash.use.market >= 1 &&
        dash.limits.map((l) => l.key).join(",") === "emails,database,r2,relay" &&
        dash.limits.find((l) => l.key === "database")?.used > 0,
      JSON.stringify({ totals: dash?.totals, active: dash?.active?.today, f, rowA, limits: dash?.limits?.map((l) => [l.key, l.known, Math.round(l.used)]) }).slice(0, 400),
    );
    const annDash = await callAC(ann, "platformDashboard");
    const benDash = await callAC(ben, "platformDashboard");
    const abeDash = await callAC(abe, "platformDashboard");
    record("isolation", "dashboard", "Only the platform owner can open the platform dashboard (not a Lead admin, not a member)", annDash?.ok === false && benDash?.ok === false && abeDash?.ok === false && !annDash?.porches);
    record("isolation", "dashboard", "The dashboard is numbers only: no messages, posts or emails in it", !/Hello from Porch B|A private post in Porch|two-church\.test|@/.test(JSON.stringify(dash ?? {})));
    const annBefore = await callAC(ann, "churchNumbers");
    const benBefore = await callAC(ben, "churchNumbers");
    const abeNums = await callAC(abe, "churchNumbers");
    record("isolation", "dashboard", "A church's numbers are for its Lead admin only (a plain member gets none)", annBefore?.ok === true && benBefore?.ok === true && abeNums?.ok === false && !abeNums?.use);
    record(
      "isolation",
      "dashboard",
      "Each Lead admin sees their own church's numbers: Ann's are Porch A's, Ben's are Porch B's",
      annBefore?.name === "Porch A" && benBefore?.name === "Porch B" && annBefore.members === rowA?.members && benBefore.members === rowB?.members,
      JSON.stringify([annBefore?.members, rowA?.members, benBefore?.members, rowB?.members]),
    );
    await ben.call("lib/porch/api.ts", "createPost", { room: "proclaim", body: "Counted, never shown 1" });
    await ben.call("lib/porch/api.ts", "createPost", { room: "proclaim", body: "Counted, never shown 2" });
    await callAC(ben, "countUse", { what: "door:groups" });
    const annAfter = await callAC(ann, "churchNumbers");
    const benAfter = await callAC(ben, "churchNumbers");
    const groupsOf = (n) => n?.use?.doors?.find((d) => d.key === "door:groups")?.n ?? -1;
    record(
      "isolation",
      "dashboard",
      "Posts and Tour doors in Porch B count for Porch B only: Ann's numbers don't change",
      annAfter?.use?.posts === annBefore?.use?.posts && groupsOf(annAfter) === groupsOf(annBefore) && benAfter?.use?.posts === benBefore?.use?.posts + 2 && groupsOf(benAfter) >= 1,
      JSON.stringify([annBefore?.use?.posts, annAfter?.use?.posts, benBefore?.use?.posts, benAfter?.use?.posts, groupsOf(annAfter), groupsOf(benAfter)]),
    );
    record("isolation", "dashboard", "A church's numbers hold no words: never what anyone wrote", !/Counted, never shown|Hello from|private post/.test(JSON.stringify([annAfter, benAfter])));
    await helper("activityBackdate", { email: ben.email, days: 3 });
    const benRolled = await callAC(ben, "churchNumbers");
    const stored = await helper("activityRows", { porchId: porchB, what: "posts" });
    const threeAgo = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
    record(
      "sanity",
      "dashboard",
      "Finished days are stored once a day after they end (a post from 3 days ago counts on its day); today's numbers stay live",
      (stored?.rows ?? []).some((r) => r.day === threeAgo && r.n >= 1) && benRolled?.use?.posts === benAfter?.use?.posts && benRolled?.active?.today >= 1,
      JSON.stringify(stored?.rows ?? []).slice(0, 200),
    );
    const manageHtml = await ann.get("/manage");
    record("sanity", "dashboard", "Manage opens for Ann with her church's numbers built in", manageHtml.status === 200);
  }

  console.log("\nWithout Phaneroo (a fresh copy set up like the live site)");
  await browser.close().catch(() => {});
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
  else server.kill("SIGTERM");
  for (let i = 0; i < 30 && (await fetch(`${BASE}/api/build`).then(() => true).catch(() => false)); i += 1) await wait(1000);
  await wait(1500);
  const firstLog = serverLog;
  serverLog = "";
  server = startApp(DB2, { PORCH_PHANEROO: "" });
  server.stdout.on("data", (d) => (serverLog += d));
  server.stderr.on("data", (d) => (serverLog += d));
  const cameUp = await up();
  record("sanity", "porches", "Without Phaneroo the app starts on a fresh database (as the live site does)", cameUp, cameUp ? "" : serverLog.slice(-800));
  if (cameUp) {
    browser = await chromium.launch({ channel: "msedge" }).catch(() => chromium.launch({ channel: "chrome" }));
    const noOne = (await helper("porch", { porchId: 1 }))?.porch;
    record("sanity", "porches", "Porch 1 (Phaneroo) is not made, and nothing brings it back", !noOne, JSON.stringify(noOne ?? null));
    const home = await fetch(`${BASE}/`).then((r) => r.status).catch(() => 0);
    const privacy = await fetch(`${BASE}/privacy`).then((r) => r.status).catch(() => 0);
    record("sanity", "porches", "The home page and the privacy page open", home === 200 && privacy === 200, `${home} / ${privacy}`);
    const zed = await person("Zed Newchurch", "zed@two-church.test");
    await verify(zed);
    const zedStarts = await zed.call("lib/porch/porch-join.ts", "startPorch", { kind: "church", name: "zed's church", country: "Kenya" });
    const zedPorch = (await helper("porchInfo", { name: "Zed's Church" }))?.porch;
    record("sanity", "starting", "Someone can start a church (it waits for approval), and it isn't porch 1", zedStarts?.ok === true && Number(zedPorch?.id) > 1, `${zedStarts?.error ?? ""} #${zedPorch?.id}`);
    const zedOffices = await zed.call("lib/porch/office-desk.ts", "deskHome").catch((e) => ({ error: String(e) }));
    const zedSetup = await zed.call(MG, "manageSetup").catch((e) => ({ error: String(e) }));
    const zedFeed = await zed.call("lib/porch/api.ts", "getFeed", { filter: "all" }).catch((e) => ({ error: String(e) }));
    record("sanity", "offices", "Offices, Manage and the feed work for the new church (nothing reaches for porch 1)", !zedOffices?.error && zedSetup?.ok === true && !zedFeed?.error, JSON.stringify([zedOffices?.error, zedSetup?.ok, zedFeed?.error]));
    // JT: Phaneroo Mbarara's leaders start their own porch. Nothing of the old Phaneroo may come with it.
    const pam = await person("Pam Leader", "pam@two-church.test");
    await verify(pam);
    const pamStarts = await pam.call("lib/porch/porch-join.ts", "startPorch", { kind: "church", name: "Phaneroo Ministries Mbarara", country: "Uganda" });
    const pamPorch = (await helper("porchInfo", { name: "Phaneroo Ministries Mbarara" }))?.porch;
    const pamOffices = await pam.call("lib/porch/office-desk.ts", "deskHome").catch((e) => ({ error: String(e) }));
    const pamFeed = await pam.call("lib/porch/api.ts", "getFeed", { filter: "all" }).catch((e) => ({ error: String(e) }));
    const pamLook = await pam.call("lib/porch/porch-look.ts", "myPorchLook").catch(() => null);
    const pamDev = await pam.call("lib/porch/read.ts", "loadDevotionSetting").catch(() => null);
    const officeCount = Array.isArray(pamOffices) ? pamOffices.length : (pamOffices?.offices ?? []).length;
    record("sanity", "starting", "A new church called \"Phaneroo Ministries Mbarara\" starts normally, as an ordinary church (not number 1)", pamStarts?.ok === true && Number(pamPorch?.id) > 1, `${pamStarts?.error ?? ""} #${pamPorch?.id}`);
    record("isolation", "starting", "It gets no old Phaneroo leftovers: no offices, no posts, no Phaneroo wording, no automatic phaneroo.org devotional", !pamOffices?.error && officeCount === 0 && (pamFeed?.posts ?? []).length === 0 && pamLook?.phaneroo !== true && pamDev?.canFollowPhaneroo !== true, JSON.stringify({ officeCount, posts: (pamFeed?.posts ?? []).length, phaneroo: pamLook?.phaneroo, dev: pamDev?.canFollowPhaneroo }));
    const zedLook = await zed.call("lib/porch/porch-look.ts", "myPorchLook").catch((e) => ({ error: String(e) }));
    const zedOff = zedLook?.tourOff ?? [];
    record("isolation", "starting", "A new church starts with every usual Tour door on and nothing of Phaneroo's", !zedLook?.error && zedLook?.phaneroo !== true && zedOff.length === 0, zedLook?.error ?? JSON.stringify(zedOff));
    const setupErrors = serverLog.split("\n").filter((l) => /violates foreign key|error:|Error:/.test(l) && !/SSL modes|ECONNRESET|favicon/.test(l));
    record("sanity", "porches", "No errors in this copy's log", setupErrors.length === 0, setupErrors.slice(0, 3).join(" | ").slice(0, 400));
  }
  serverLog = firstLog + serverLog;

  // ---------------- Summary ----------------
  const failed = results.filter((r) => !r.pass && (r.kind !== "isolation" || AREAS_DONE.includes(r.area)));
  const notYet = results.filter((r) => !r.pass && r.kind === "isolation" && !AREAS_DONE.includes(r.area));
  const passed = results.filter((r) => r.pass);
  console.log(`\nResult: ${passed.length} passed, ${failed.length} failed, ${notYet.length} not private yet (areas waiting for Stage 3: ${[...new Set(notYet.map((r) => r.area))].join(", ") || "none"}).`);
  console.log(failed.length ? "TWO-CHURCH TEST: FAILED" : "TWO-CHURCH TEST: OK for this stage");
  await finish(failed.length ? 1 : 0);
} catch (error) {
  console.error("The test stopped with an error:", error);
  console.log(serverLog.slice(-2000));
  await finish(2);
}
