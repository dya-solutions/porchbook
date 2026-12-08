// Brand sweep (8 Dec 2026): checks that the old Porchbook look (the butterfly logo, old textures,
// old icons) is never served again. Used by scripts/two-church-test.mjs ("Brand" section), and can run
// on its own against any copy:   node scripts/old-look-check.mjs http://127.0.0.1:8080
// The list of retired pictures and the fingerprints of the old butterfly files are in
// scripts/retired-assets.json.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const fingerprint = (buf) => createHash("sha256").update(buf).digest("hex");

export async function oldLookChecks(BASE, ROOT, record) {
  const list = JSON.parse(readFileSync(join(ROOT, "scripts", "retired-assets.json"), "utf8"));
  const oldPrints = new Set(Object.values(list.oldFingerprints));
  const get = async (path, headers = {}) => {
    const res = await fetch(`${BASE}${path}`, { headers });
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, type: res.headers.get("content-type") ?? "", buf };
  };
  const isPicture = (r) => r.status === 200 && !r.type.includes("text/html");

  // 1. Retired pictures are no longer served.
  const stillServed = [];
  for (const path of list.retired) {
    const r = await get(path);
    if (isPicture(r)) stillServed.push(path);
  }
  record("sanity", "brand", `None of the ${list.retired.length} retired old-look pictures is served (${stillServed.join(", ") || "none served"})`, stillServed.length === 0);

  // 2. The icons a browser or phone asks for are the new ones, never the butterfly.
  const head = await get("/", { accept: "text/html", "x-forwarded-host": "porchbook.app" });
  const html = head.buf.toString("utf8");
  const hrefs = [...html.matchAll(/<link[^>]*rel="(?:icon|shortcut icon|apple-touch-icon)"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
  const manifestHref = html.match(/<link[^>]*rel="manifest"[^>]*href="([^"]+)"/)?.[1] ?? "";
  const manifest = manifestHref ? JSON.parse((await get(manifestHref)).buf.toString("utf8")) : {};
  const og = (html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] ?? "").replace(/^https?:\/\/[^/]+/, "");
  const sw = (await get("/sw.js")).buf.toString("utf8");
  const swIcons = [...sw.matchAll(/new URL\("([^"?]+\.png(?:\?[^"]*)?)"/g)].map((m) => m[1]);
  const paths = [...new Set(["/favicon.ico", "/favicon.svg", ...hrefs, ...(manifest.icons ?? []).map((i) => i.src), og, ...swIcons, "/email-logo.png"].filter(Boolean))];
  const bad = [];
  for (const path of paths) {
    const r = await get(path);
    if (!isPicture(r)) bad.push(`${path} missing (${r.status})`);
    else if (oldPrints.has(fingerprint(r.buf))) bad.push(`${path} is the old butterfly`);
    else if (r.type.includes("svg") && /#90C840|#F8A018/i.test(r.buf.toString("utf8"))) bad.push(`${path} has the old green/orange`);
  }
  record("sanity", "brand", `Tab icons, home-screen icons, share picture and alert icons are all the new brand (${paths.length} checked${bad.length ? `: ${bad.join("; ")}` : ""})`, bad.length === 0 && paths.length >= 8);
  record("sanity", "brand", `The share picture is set (og:image ${og || "missing"}) and the page has a title and description`, Boolean(og) && /<title>Porchbook/.test(html) && /<meta name="description" content="[^"]{20,}/.test(html) && /<meta property="og:description"/.test(html));
  record(
    "sanity",
    "brand",
    `The phone app details are Porchbook's (name ${manifest.name}, colour ${manifest.theme_color}, background ${manifest.background_color}, ${(manifest.icons ?? []).filter((i) => String(i.purpose).includes("maskable")).length} maskable icons)`,
    manifest.name === "Porchbook" && /^#576C31$/i.test(manifest.theme_color ?? "") && /^#576C31$/i.test(manifest.background_color ?? "") && (manifest.icons ?? []).some((i) => String(i.purpose).includes("maskable")),
  );
  record("sanity", "brand", "No old black theme colour or Grok home-screen icon is added to pages", !/content="#000000"/.test(html) && !html.includes("/__grok/icon-180.png"));

  // 3. The app's own code no longer points at any retired picture or old font.
  // Pictures, films and fonts only (a retired "styles.css" or "license.txt" would match the app's own files).
  // Full paths: old-icons/icon-192.png is retired, the new /icon-192.png is not.
  const names = list.retired.map((p) => p.slice(1)).filter((n) => /\.(png|jpe?g|webp|svg|ico|gif|mp4|webm|glb|gltf|bin|woff2?)$/i.test(n));
  const hits = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(tsx?|css|mjs|js|html)$/.test(name)) {
        const text = readFileSync(full, "utf8");
        for (const n of names) if (text.includes(`/${n}`)) hits.push(`${n} in ${full.slice(ROOT.length + 1)}`);
        if (/Fraunces/.test(text)) hits.push(`Fraunces in ${full.slice(ROOT.length + 1)}`);
      }
    }
  };
  walk(join(ROOT, "src"));
  walk(join(ROOT, "server"));
  for (const f of ["public/sw.js", "scripts/grok-pwa-shared.mjs"]) {
    const text = readFileSync(join(ROOT, f), "utf8");
    for (const n of names) if (text.includes(`/${n}`)) hits.push(`${n} in ${f}`);
  }
  record("sanity", "brand", `The app's code names no retired picture and no old font (${hits.slice(0, 6).join("; ") || "none found"}${hits.length > 6 ? ` and ${hits.length - 6} more` : ""})`, hits.length === 0);
}

// Run on its own: node scripts/old-look-check.mjs http://127.0.0.1:8080
if (process.argv[1] && process.argv[1].endsWith("old-look-check.mjs")) {
  const ROOT = join(new URL("..", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1"));
  let failed = 0;
  await oldLookChecks(process.argv[2] || "http://127.0.0.1:8080", ROOT, (_k, _a, name, pass) => {
    if (!pass) failed += 1;
    console.log(`  [${pass ? "PASS" : "FAIL"}] ${name}`);
  });
  process.exit(failed ? 1 : 0);
}
