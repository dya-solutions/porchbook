// 24 Dec 2026: checks Porchbook's Cloudflare R2 code on this computer, with no Cloudflare account.
//
// A stand-in R2 runs here (127.0.0.1:8097). Like R2 it checks every request's S3 signature (and a
// signed link's expiry, type and exact size) and refuses anything else. Porchbook's real storage
// code (stored-file.server.ts, r2.server.ts, direct-upload.server.ts) then stores, reads, signs,
// lists and deletes against it. Test keys only, made up here; nothing online is touched.
//
// Run from porchbook/:  node --no-warnings scripts/r2-check.mjs
import { createServer as createHttp } from "node:http";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { AwsV4Signer } from "aws4fetch";
import { createServer as createVite } from "vite";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PORT = 8097;
const KEY_ID = "porch-test-key";
const SECRET = randomBytes(24).toString("hex");
const BUCKET = "porchbook-test";

// ---------------- The stand-in R2 ----------------
const objects = new Map();
async function signatureOk(req, url, body) {
  const auth = req.headers.authorization ?? "";
  if (auth.startsWith("AWS4-HMAC-SHA256 ")) {
    const signedNames = /SignedHeaders=([^,]+)/.exec(auth)?.[1]?.split(";") ?? [];
    const headers = {};
    for (const name of signedNames) if (name !== "host") headers[name] = req.headers[name] ?? "";
    const signer = new AwsV4Signer({ method: req.method, url: url.toString(), headers, accessKeyId: KEY_ID, secretAccessKey: SECRET, service: "s3", region: "auto", datetime: req.headers["x-amz-date"], allHeaders: true });
    const expected = (await signer.sign()).headers.get("authorization");
    return expected === auth;
  }
  const given = url.searchParams.get("X-Amz-Signature");
  if (!given) return false;
  const date = url.searchParams.get("X-Amz-Date") ?? "";
  const expires = Number(url.searchParams.get("X-Amz-Expires") ?? 0);
  const when = Date.parse(date.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, "$1-$2-$3T$4:$5:$6Z"));
  if (!when || Date.now() > when + expires * 1000) return false;
  const signedNames = (url.searchParams.get("X-Amz-SignedHeaders") ?? "").split(";");
  const headers = {};
  for (const name of signedNames) if (name && name !== "host") headers[name] = name === "content-length" ? String(body.length) : (req.headers[name] ?? "");
  const unsigned = new URL(url);
  unsigned.searchParams.delete("X-Amz-Signature");
  const signer = new AwsV4Signer({ method: req.method, url: unsigned.toString(), headers, accessKeyId: KEY_ID, secretAccessKey: SECRET, service: "s3", region: "auto", datetime: date, signQuery: true, allHeaders: true });
  return new URL((await signer.sign()).url).searchParams.get("X-Amz-Signature") === given;
}
const stand = createHttp(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-methods": "PUT, GET", "access-control-allow-headers": "content-type" });
    return res.end();
  }
  if (!(await signatureOk(req, url, body))) {
    res.writeHead(403, { "content-type": "application/xml" });
    return res.end("<Error><Code>SignatureDoesNotMatch</Code></Error>");
  }
  const [, bucket, ...rest] = decodeURIComponent(url.pathname).split("/");
  const key = rest.join("/");
  if (bucket !== BUCKET) {
    res.writeHead(404);
    return res.end();
  }
  if (!key && req.method === "GET") {
    const items = [...objects.entries()].map(([k, v]) => `<Contents><Key>${k.replace(/&/g, "&amp;")}</Key><Size>${v.bytes.length}</Size></Contents>`).join("");
    res.writeHead(200, { "content-type": "application/xml" });
    return res.end(`<ListBucketResult><IsTruncated>false</IsTruncated>${items}</ListBucketResult>`);
  }
  if (req.method === "PUT") {
    objects.set(key, { bytes: body, type: req.headers["content-type"] ?? "application/octet-stream" });
    res.writeHead(200);
    return res.end();
  }
  const found = objects.get(key);
  if (req.method === "DELETE") {
    objects.delete(key);
    res.writeHead(204);
    return res.end();
  }
  if (!found) {
    res.writeHead(404);
    return res.end();
  }
  if (req.method === "HEAD") {
    res.writeHead(200, { "content-length": found.bytes.length, "content-type": found.type });
    return res.end();
  }
  const range = /bytes=(\d+)-(\d+)/.exec(req.headers.range ?? "");
  if (range) {
    const start = Number(range[1]);
    const end = Math.min(Number(range[2]), found.bytes.length - 1);
    res.writeHead(206, { "content-type": found.type, "content-range": `bytes ${start}-${end}/${found.bytes.length}` });
    return res.end(found.bytes.subarray(start, end + 1));
  }
  res.writeHead(200, { "content-type": found.type, "content-length": found.bytes.length });
  res.end(found.bytes);
});
await new Promise((resolve) => stand.listen(PORT, "127.0.0.1", resolve));

// ---------------- Porchbook's own code, against it ----------------
Object.assign(process.env, { R2_ACCOUNT_ID: "test", R2_ACCESS_KEY_ID: KEY_ID, R2_SECRET_ACCESS_KEY: SECRET, R2_BUCKET: BUCKET, R2_ENDPOINT: `http://127.0.0.1:${PORT}` });
delete process.env.BLOB_STORE_ID;
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.PORCH_FAKE_BLOB_DIR;
const vite = await createVite({ configFile: false, root: ROOT, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false }, resolve: { alias: { "@": join(ROOT, "src") } } });
const files = await vite.ssrLoadModule("/src/lib/porch/stored-file.server.ts");
const r2 = await vite.ssrLoadModule("/src/lib/porch/r2.server.ts");
const direct = await vite.ssrLoadModule("/src/lib/porch/direct-upload.server.ts");
const guard = await vite.ssrLoadModule("/src/lib/outside-guard.server.ts");

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? "[PASS]" : "[FAIL]"} ${name}${ok || !detail ? "" : `  (${detail})`}`);
}
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));

try {
  // 25 Dec 2026: online, R2 lives at <account>.r2.cloudflarestorage.com. The outside-service guard
  // once refused that address, so the real R2 was never reached (this check uses a stand-in here).
  check("Outside guard: the real R2 address is an agreed service (not refused)", guard.blockedHost("https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/porchbook?list-type=2") === "");
  check("Outside guard: R2's public r2.dev address stays refused (the bucket is private)", guard.blockedHost("https://pub-abc.r2.dev/x.jpg") === "r2.dev");
  delete process.env.PORCH_FILES;
  check("Switch: without PORCH_FILES=r2, R2 isn't used (Blob stays in use online)", files.storeMode() !== "r2");
  process.env.PORCH_FILES = "r2";
  check("Switch: PORCH_FILES=r2 with the four R2 settings uses R2", files.storeMode() === "r2");

  const photo = new Uint8Array(randomBytes(5000));
  const ref = await files.storeFile("posts", photo, "image/jpeg");
  const path = ref.slice(files.BLOB_PREFIX.length);
  check("Store: a photo goes to R2 and the database keeps the same kind of reference (blob:<path>)", ref.startsWith("blob:posts/") && objects.has(path) && objects.get(path).type === "image/jpeg");
  const back = await files.readStored(ref, "image/png");
  check("Read: the photo comes back whole, with its type", back && same(back.bytes, photo) && back.mime === "image/jpeg");
  check("Size: its size is right", (await files.storedSize(ref)) === photo.length);
  const piece = await files.readStoredPiece(ref, 100, 199);
  check("Pieces: a piece of a big file (a book) comes back with the whole size", piece && piece.bytes.length === 100 && same(piece.bytes, photo.slice(100, 200)) && piece.total === photo.length);
  const total = await files.storeTotal();
  check("Platform: the total counts R2's files and bytes", total?.files === 1 && total?.bytes === photo.length, JSON.stringify(total));

  const link = await files.signedDownload(ref);
  const got = link ? await fetch(link).then(async (r) => ({ status: r.status, bytes: new Uint8Array(await r.arrayBuffer()) })) : null;
  check("Signed link (music): a 2-hour link opens that one file", got?.status === 200 && same(got.bytes, photo) && /X-Amz-Expires=7200/.test(link ?? ""));
  const otherFile = link ? link.replace(path, "posts/someone-else.jpg") : "";
  check("Signed link: changing the file in the link is refused", (await fetch(otherFile).then((r) => r.status)) === 403);

  const put = await r2.r2SignedPut("prayer/p3/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.mp3", "audio/mpeg", 64, 1800);
  const okPut = await fetch(put.url, { method: "PUT", headers: put.headers, body: new Uint8Array(64) }).then((r) => r.status);
  const biggerPut = await fetch(put.url, { method: "PUT", headers: put.headers, body: new Uint8Array(65) }).then((r) => r.status);
  const otherType = await fetch(put.url, { method: "PUT", headers: { "content-type": "text/html" }, body: new Uint8Array(64) }).then((r) => r.status);
  check("Direct upload: the signed address takes exactly that file", okPut === 200);
  check("Direct upload: a bigger file at the same address is refused (the size is signed)", biggerPut === 403);
  check("Direct upload: another type at the same address is refused (the type is signed)", otherType === 403);

  // The whole three-step upload (start → send to R2 → saved), as the phone does it.
  const kind = { folder: "prayer/p0", types: { mp3: "audio/mpeg" }, maxBytes: 1000 };
  const opts = { who: async () => "test-user", kind: async () => kind, wrongType: "Wrong type.", tooBig: "Too big.", saved: async (_who, file) => ({ ok: true, size: file.bytes.length }) };
  const post = (body) => direct.directUploadPost(new Request("http://127.0.0.1/api/prayer-music", { method: "POST", body: JSON.stringify(body) }), opts).then((r) => r.json());
  const start = await post({ action: "start", name: "song.mp3", size: 300 });
  check("Direct upload: \"start\" answers with a signed R2 address (and no test stand-in)", start.ok === true && typeof start.r2?.url === "string" && start.localApi === null);
  const sent = start.r2 ? await fetch(start.r2.url, { method: "PUT", headers: start.r2.headers, body: new Uint8Array(300) }).then((r) => r.status) : 0;
  const saved = await post({ action: "saved", pathname: start.pathname, name: "song.mp3" });
  check("Direct upload: the phone sends it to R2, and \"saved\" reads it back from R2", sent === 200 && saved.ok === true && saved.size === 300, JSON.stringify({ sent, saved }));
  const tooBigStart = await post({ action: "start", name: "song.mp3", size: 5000 });
  check("Direct upload: a file over the limit is refused before anything is sent", tooBigStart.ok === false && tooBigStart.tooBig === true);

  await files.deleteStored(ref);
  check("Delete: a removed photo is gone from R2", !objects.has(path) && (await files.readStored(ref)) === null);

  process.env.R2_SECRET_ACCESS_KEY = "wrong-secret";
  const r2fresh = await vite.ssrLoadModule("/src/lib/porch/r2.server.ts?wrong");
  const wrong = await r2fresh.r2Put("posts/x.jpg", new Uint8Array(3), "image/jpeg").then(() => "stored", (error) => String(error.message));
  check("Wrong key: R2 refuses, and the error is reported (not hidden)", wrong.startsWith("R2 upload failed: 403"), wrong);
  process.env.R2_SECRET_ACCESS_KEY = SECRET;

  // 30 Dec 2026: when R2 can't be reached at all, the error says why and how R2_ACCOUNT_ID looks, never its value.
  const shapeOf = async (value) => { process.env.R2_ACCOUNT_ID = value; return r2.accountIdShape(); };
  check("Account ID shape: 32 characters 0-9/a-f is \"yes\"", (await shapeOf("0123456789abcdef0123456789ABCDEF")) === "R2_ACCOUNT_ID looks like a 32-character ID: yes");
  const pasted = "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com";
  const shape = await shapeOf(pasted);
  check("Account ID shape: a pasted whole address is \"no\", says why, and never shows the value", shape.includes(": no (") && shape.includes("https://") && shape.includes("a dot") && !shape.includes("0123456789abcdef"), shape);
  check("Account ID shape: empty is reported", (await shapeOf("")) === "R2_ACCOUNT_ID is empty");
  process.env.R2_ACCOUNT_ID = "test";
  process.env.R2_ENDPOINT = "http://127.0.0.1:8099";
  const refused = await r2.r2List().then(() => "listed", (error) => String(error.message));
  check("No connection: the error says why (refused), not just \"fetch failed\"", refused.startsWith("fetch failed: couldn't reach R2: R2 refused the connection (ECONNREFUSED)"), refused);
  delete process.env.R2_ENDPOINT;
  process.env.R2_ACCOUNT_ID = "bad id/with space";
  const badUrl = await r2.r2List().then(() => "listed", (error) => String(error.message));
  check("No connection: a broken address is explained with the ID's shape, never its value", badUrl.includes("couldn't reach R2") && badUrl.includes(": no (") && !badUrl.includes("bad id"), badUrl);
  process.env.R2_ACCOUNT_ID = "test";
  process.env.R2_ENDPOINT = `http://127.0.0.1:${PORT}`;

  delete process.env.PORCH_FILES;
  check("Switch back: removing PORCH_FILES leaves R2 unused again", files.storeMode() !== "r2");
} catch (error) {
  failed += 1;
  console.log(`[FAIL] The check stopped: ${error instanceof Error ? error.stack : String(error)}`);
}

console.log(`\nR2 check: ${passed} passed, ${failed} failed.`);
console.log(failed ? "R2 CHECK: FAILED" : "R2 CHECK: OK");
await vite.close();
stand.close();
process.exit(failed ? 1 : 0);
