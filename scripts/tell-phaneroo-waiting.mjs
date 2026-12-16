// 10 Dec 2026 (JT): one short email to the 4 people who were waiting to join the old built-in
// Phaneroo porch, before it's removed. Sent only with --yes, and only after JT approved the wording.
//
//   node --no-warnings --env-file=../NEON-URL.txt --env-file=../BREVO-KEY.txt scripts/tell-phaneroo-waiting.mjs          (shows the email, sends nothing)
//   node --no-warnings --env-file=../NEON-URL.txt --env-file=../BREVO-KEY.txt scripts/tell-phaneroo-waiting.mjs --yes    (sends)
//
// The people are read from the live database: join requests still waiting for porch 1. It never
// prints the database address or the Brevo key. The email uses the same look as Porchbook's others.
import "./live-guard.mjs"; // 16 Dec 2026: read-only on the live database unless run with --yes
import pg from "pg";

const SUBJECT = "Phaneroo Mbarara is coming to Porchbook";
const TITLE = "Phaneroo Mbarara's new porch";
const PARAGRAPHS = [
  "Thank you for asking to join Phaneroo Ministries Mbarara on Porchbook.",
  "Phaneroo Mbarara is setting up its new porch on Porchbook, run by its own leaders. Because of that, your earlier request has been closed.",
  "Very soon you'll be able to ask to join again: when the new porch is ready, its leaders will share its invite code or link. Your Porchbook account stays as it is, so you won't need to sign up again.",
  "God bless you, and see you on the porch.",
];
const really = process.argv.includes("--yes");

if (!process.env.DATABASE_URL) {
  console.error("No DATABASE_URL: pass ../NEON-URL.txt with --env-file.");
  process.exit(1);
}
// The key: from the settings, or read from the key file as it is (never printed).
let key = process.env.BREVO_API_KEY?.trim();
const keyFile = process.argv.find((a) => a.startsWith("--key-file="))?.slice("--key-file=".length);
if (!key && keyFile) {
  const { readFileSync } = await import("node:fs");
  const raw = readFileSync(keyFile, "utf8");
  const found = raw.match(/xkeysib-[A-Za-z0-9-]+/);
  key = found ? found[0] : raw.trim().split(/\s+/)[0];
}
const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim() || "no-reply@porchbook.app";
const senderName = process.env.BREVO_SENDER_NAME?.trim() || "Porchbook";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
let people = [];
try {
  people = (
    await client.query(
      `select r.full_name as name, coalesce(u.email, p.email) as email
         from join_requests r left join "user" u on u.id = r.user_id left join profiles p on p.user_id = r.user_id
        where r.porch_id = 1 and r.status = 'waiting' order by r.created_at`,
    )
  ).rows.filter((x) => x.email);
} finally {
  await client.end();
}
const firstName = (full) => {
  const word = String(full ?? "").trim().split(/\s+/)[0] ?? "";
  return word ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : "there";
};

console.log(`Subject: ${SUBJECT}\n\nHello <first name>,\n\n${PARAGRAPHS.join("\n\n")}\n\nPorchbook\n`);
console.log(`To: ${people.length} people (${people.map((x) => firstName(x.name)).join(", ")}).`);
if (!really) {
  console.log("Nothing sent: this only shows the email. Add --yes to send.");
  process.exit(0);
}
if (!key || !senderEmail) {
  console.error("The Brevo settings weren't found (BREVO_API_KEY and BREVO_SENDER_EMAIL). Nothing sent.");
  process.exit(1);
}
const { noticeEmailHtml, noticeEmailText } = await import("../src/lib/porch/email-look.ts").catch(() => ({}));
let sent = 0;
for (const person of people) {
  const name = firstName(person.name);
  const html = noticeEmailHtml ? noticeEmailHtml({ title: TITLE, name, paragraphs: PARAGRAPHS }) : undefined;
  const text = noticeEmailText ? noticeEmailText(name, PARAGRAPHS) : `Hello ${name},\n\n${PARAGRAPHS.join("\n\n")}\n\nPorchbook`;
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { email: senderEmail, name: senderName }, to: [{ email: person.email, name }], subject: SUBJECT, textContent: text, ...(html ? { htmlContent: html } : {}) }),
  }).catch(() => null);
  if (response?.ok) sent += 1;
  console.log(`${name}: ${response?.ok ? "sent" : `not sent (${response?.status ?? "no connection"})`}`);
}
console.log(`Sent ${sent} of ${people.length}.`);
