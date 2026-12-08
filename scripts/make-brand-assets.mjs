// Brand sweep (8 Dec 2026): makes every icon and share picture from the brand files in brand/.
// Usage (from the porchbook folder):   node scripts/make-brand-assets.mjs
// Draws the SVGs in a browser (Playwright, already installed) and writes the pictures to public/.
// Nothing is downloaded; nothing online is touched.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const APP = new URL("..", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const require = createRequire(join(APP, "package.json"));
const { chromium } = require("playwright");
const OLIVE = "#576C31";
const brand = (file) => readFileSync(join(APP, "brand", file), "utf8").replace(/<\?xml[^>]*>/, "");
const appIcon = brand("porchbook-app-icon.svg");
const mark = brand("porchbook-mark.svg");
const tile = brand("porchbook-logo-tile.svg");
const pub = (file) => join(APP, "public", file);

const browser = await chromium.launch({ channel: "msedge" }).catch(() => chromium.launch({ channel: "chrome" }));
const page = await browser.newPage({ deviceScaleFactor: 1 });

/** Draw some HTML at an exact size and return PNG (or JPEG) bytes. */
async function draw(width, height, body, { type = "png", transparent = false } = {}) {
  await page.setViewportSize({ width, height });
  await page.setContent(
    `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500&family=Source+Sans+3:wght@400;600&display=swap"><style>html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden;background:${transparent ? "transparent" : "#fff"}}svg{display:block}</style></head><body>${body}</body></html>`,
    { waitUntil: "load" },
  );
  await page.evaluate(() => document.fonts.ready);
  return page.screenshot({ type, quality: type === "jpeg" ? 90 : undefined, omitBackground: transparent, clip: { x: 0, y: 0, width, height } });
}
const sized = (svg, w, h) => svg.replace("<svg ", `<svg width="${w}" height="${h}" `);

// 1. App icon at the sizes not already in brand/ (48 for favicon.ico).
const icon = async (size) => draw(size, size, sized(appIcon, size, size));
const png16 = readFileSync(join(APP, "brand", "app-icon-16.png"));
const png32 = readFileSync(join(APP, "brand", "app-icon-32.png"));
const png48 = await icon(48);

// 2. favicon.ico: the 16, 32 and 48 pictures in one file (PNG inside ICO, read by every browser).
function ico(images) {
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, i) => {
    const at = 6 + i * 16;
    head.writeUInt8(size >= 256 ? 0 : size, at);
    head.writeUInt8(size >= 256 ? 0 : size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.data)]);
}
writeFileSync(pub("favicon.ico"), ico([{ size: 16, data: png16 }, { size: 32, data: png32 }, { size: 48, data: png48 }]));

// 3. favicon.svg: the app icon itself, with rounded corners so it sits well in a browser tab.
writeFileSync(pub("favicon.svg"), appIcon.replace('<rect width="1024" height="1024" fill="#576C31"/>', '<rect width="1024" height="1024" rx="224" fill="#576C31"/>'));

// 4. Maskable icons: the phone may cut the icon into a circle or a squircle, so the people sit
//    well inside the middle (the "safe zone" is the inner 80%).
const maskable = async (size) => draw(size, size, `<div style="width:${size}px;height:${size}px;background:${OLIVE};display:flex;align-items:center;justify-content:center;color:#fff">${sized(mark, Math.round(size * 0.5), Math.round(size * 0.5 * (444.2 / 466.9)))}</div>`);
writeFileSync(pub("icon-maskable-192.png"), await maskable(192));
writeFileSync(pub("icon-maskable-512.png"), await maskable(512));

// 5. Phone alert badge: the circle of people in white on nothing (Android draws it as a silhouette).
const badge = await draw(96, 96, `<div style="width:96px;height:96px;display:flex;align-items:center;justify-content:center;color:#fff">${sized(mark, 80, Math.round(80 * (444.2 / 466.9)))}</div>`, { transparent: true });
writeFileSync(pub("badge-icon.png"), badge);

// 6. The share picture for WhatsApp / Facebook / X: the tile logo in white on olive, 1200 x 630.
const share = await draw(
  1200,
  630,
  `<div style="width:1200px;height:630px;background:radial-gradient(120% 90% at 50% 0%,#66803a 0%,${OLIVE} 55%,#4a5c29 100%);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:44px;color:#fff">
    ${sized(tile, 760, Math.round(760 * (536.7 / 2084.6)))}
    <div style="font-family:'Source Sans 3',sans-serif;font-size:34px;letter-spacing:.2px;color:#E6EBD8">A community of communion with other believers</div>
  </div>`,
  { type: "jpeg" },
);
writeFileSync(pub("og.jpg"), share);

// 7. The logo at the top of emails: the tile logo in white on olive (emails can't show SVG).
const emailLogo = await draw(560, 144, `<div style="width:560px;height:144px;background:${OLIVE};display:flex;align-items:center;justify-content:center;color:#fff">${sized(tile, 400, Math.round(400 * (536.7 / 2084.6)))}</div>`);
writeFileSync(pub("email-logo.png"), emailLogo);

await browser.close();
console.log("Made: favicon.ico, favicon.svg, icon-maskable-192.png, icon-maskable-512.png, badge-icon.png, og.jpg, email-logo.png");
