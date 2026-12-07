// Downloads every JavaScript file the live site serves to phones (following each file's imports)
// and lists every outside address written in them. Reads only; changes nothing.
//   node scripts/live-code-scan.mjs [https://porchbook.app]
const BASE = (process.argv[2] || "https://porchbook.app").replace(/\/+$/, "");
// Addresses that must never appear in code that runs: the original creator's and unagreed services.
export const BLOCKED = ["onrender.com", "formsubmit.co", "grok.me", "grok.com", "x.ai", "app-builder-testing.com", "porch.team", "firebaseio.com", "firebaseapp.com", "anthropic.com", "groq.com", "elevenlabs.io", "sunbird.ai"];

const seen = new Set();
const queue = [];
const found = new Map(); // host -> files
const blockedHits = [];

function queueFrom(text) {
  for (const m of text.matchAll(/["'(`]((?:\/|\.\/)?assets\/[A-Za-z0-9._-]+\.js)["')`]/g)) {
    const path = "/" + m[1].replace(/^\.?\//, "");
    if (!seen.has(path)) {
      seen.add(path);
      queue.push(path);
    }
  }
}

const pages = ["/", "/read", "/messages", "/offices", "/people", "/porches", "/privacy"];
for (const page of pages) {
  const html = await (await fetch(BASE + page, { redirect: "follow" })).text();
  for (const m of html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)) if (!seen.has(m[1])) { seen.add(m[1]); queue.push(m[1]); }
  queueFrom(html);
}
while (queue.length) {
  const path = queue.shift();
  const res = await fetch(BASE + path);
  if (!res.ok) continue;
  const text = await res.text();
  queueFrom(text);
  for (const m of text.matchAll(/(?:https?|wss?):\/\/([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)/g)) {
    const host = m[1].toLowerCase();
    if (!found.has(host)) found.set(host, new Set());
    found.get(host).add(path);
  }
  for (const word of BLOCKED) if (text.includes(word)) blockedHits.push(`${word} in ${path}`);
}
console.log(`Live code files checked: ${seen.size}`);
console.log("Outside addresses written in them:");
for (const [host, files] of [...found].sort()) console.log(`  ${host} (${files.size} file${files.size === 1 ? "" : "s"})`);
console.log(blockedHits.length ? `CREATOR / UNAGREED ADDRESSES FOUND:\n  ${blockedHits.join("\n  ")}` : "None of the creator's or unagreed addresses appear in any of them.");
