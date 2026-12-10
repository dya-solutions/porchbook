// 10 Dec 2026: proves the new join QR card scans. For several church names and codes it draws the
// card exactly as the app does (src/lib/porch/join-qr.ts), shows it in a real browser at a large
// size and at small phone-camera sizes, and reads it back with two free QR readers:
//   - ZXing (the reader Android's scanning grew from) reads the WHOLE card, name and all;
//   - jsQR, a simpler reader, reads the code itself (jsQR mistakes letters of a long name for the
//     corner markers, which phone cameras don't, so it gets the card without the name band).
// Every reading must give back the exact join link.
// Usage: node scripts/qr-scan-check.mjs   (also used by scripts/two-church-test.mjs)
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(APP, "package.json"));

export const QR_CASES = [
  { name: "Test Church One", link: "https://porchbook.app/join/TCHR-4K7Q" },
  { name: "Grace Fellowship Mbarara and Surrounding Villages", link: "https://porchbook.app/join/GRCE-82ZP" },
  { name: "St. Peter's Youth Ministry", link: "https://porchbook.app/join/YUTH-0XLM" },
  { name: "Église Évangélique de Kigali", link: "https://porchbook.app/join/EGLS-9QWD" },
];

/** Make each card's SVG in Node (with Vite, so the brand mark loads as the app loads it). */
async function cards() {
  const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
  const vite = await createServer({ root: APP, configFile: false, logLevel: "silent", server: { middlewareMode: true }, appType: "custom", optimizeDeps: { noDiscovery: true } });
  try {
    const mod = await vite.ssrLoadModule("/src/lib/porch/join-qr.ts");
    return QR_CASES.map((c) => ({ ...c, svg: mod.joinQrSvg(c.link, c.name, !process.env.QX_NONAME).svg }));
  } finally {
    await vite.close();
  }
}

/** ZXing, trying hard, on raw RGBA pixels. */
function zxingRead(rgba, w, h) {
  const zx = require("@zxing/library");
  const lum = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i += 1) lum[i] = (rgba[i * 4] * 299 + rgba[i * 4 + 1] * 587 + rgba[i * 4 + 2] * 114) / 1000;
  const hints = new Map([[zx.DecodeHintType.TRY_HARDER, true], [zx.DecodeHintType.POSSIBLE_FORMATS, [zx.BarcodeFormat.QR_CODE]]]);
  const reader = new zx.QRCodeReader();
  try {
    return reader.decode(new zx.BinaryBitmap(new zx.HybridBinarizer(new zx.RGBLuminanceSource(lum, w, h))), hints).getText();
  } catch {
    return null;
  }
}

/** Returns one line per reading: { name, size, reader, ok, got }. `browser` is a Playwright browser. */
export async function checkQrScans(browser) {
  const jsQR = require("jsqr");
  const list = await cards();
  const page = await browser.newPage();
  const out = [];
  try {
    for (const card of list) {
      // 1200 px: a print. 360 and 240 px: about what a phone camera sees across a room.
      for (const size of (process.env.QR_SIZES || "1200,360,240").split(",").map(Number)) {
        const pixels = await page.evaluate(
          async ({ svg, size }) => {
            const img = new Image();
            await new Promise((ok, bad) => {
              img.onload = ok;
              img.onerror = bad;
              img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
            });
            const h = Math.round((size * img.naturalHeight) / img.naturalWidth) || size;
            const canvas = document.createElement("canvas");
            canvas.width = size;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, size, Math.round((size * img.naturalHeight) / img.naturalWidth) || size);
            // Sent back as one compact string (far quicker than a list of millions of numbers).
            const bytes = ctx.getImageData(0, 0, size, h).data;
            let text = "";
            for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
            return { w: size, h, data: btoa(text) };
          },
          { svg: card.svg, size },
        );
        const whole = new Uint8ClampedArray(Buffer.from(pixels.data, "base64"));
        const zx = zxingRead(whole, pixels.w, pixels.h);
        out.push({ name: card.name, size, reader: "ZXing, whole card", ok: zx === card.link, got: zx ?? "(nothing read)" });
        const square = await page.evaluate(
          async ({ svg, size }) => {
            const img = new Image();
            await new Promise((ok, bad) => {
              img.onload = ok;
              img.onerror = bad;
              img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
            });
            const canvas = document.createElement("canvas");
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, size, Math.round((size * img.naturalHeight) / img.naturalWidth));
            const bytes = ctx.getImageData(0, 0, size, size).data;
            let text = "";
            for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
            return btoa(text);
          },
          { svg: card.svg, size },
        );
        const found = jsQR(new Uint8ClampedArray(Buffer.from(square, "base64")), size, size);
        out.push({ name: card.name, size, reader: "jsQR, the code", ok: found?.data === card.link, got: found?.data ?? "(nothing read)" });
      }
    }
  } finally {
    await page.close();
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { chromium } = require("playwright");
  const browser = await chromium.launch({ channel: "msedge" }).catch(() => chromium.launch({ channel: "chrome" }));
  const results = await checkQrScans(browser);
  await browser.close();
  for (const r of results) console.log(`${r.ok ? "SCANS" : "FAILS"}  ${r.size}px  ${r.reader}  ${r.name}  →  ${r.got}`);
  const bad = results.filter((r) => !r.ok).length;
  console.log(bad ? `${bad} reading(s) failed` : `All ${results.length} readings gave back the exact join link.`);
  process.exit(bad ? 1 : 0);
}
