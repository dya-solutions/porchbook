// 10 Dec 2026: the church's join QR code, drawn as a card: rounded, joined-up dots in deep olive on
// white, rounded-square corner markers with a round centre, the Porchbook mark in a white-ringed
// olive circle in the middle, and the church's name in Fredoka underneath, with a thin frame.
// It uses the strongest error correction (H, up to 30% can be covered) so the mark in the middle
// doesn't stop it scanning, and keeps a quiet margin of 4 dots all round. The two-church test
// reads it back with a QR reader to prove it scans.
import QRCode from "qrcode";
import markSvg from "../../../brand/porchbook-mark.svg?raw";

export const QR_OLIVE = "#576C31";
const MARGIN = 4; // the quiet zone, in dots
const FONT = `"Fredoka", "Source Sans 3", "Segoe UI", sans-serif`;

// Only the mark's drawing (its paths): the file also carries a signature block that can't sit inside another SVG.
const markInner = (markSvg.match(/<path\b[^>]*\/>/g) ?? []).join("").replace(/currentColor/g, "#FFFFFF");
const MARK_W = 466.9;
const MARK_H = 444.2;
/** The point of the mark that should sit on the circle's centre (halfway between its outline centre and its ink centre). */
const MARK_OPTICAL_X = 226.4;
const MARK_OPTICAL_Y = 237.5;

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type JoinQrLayout = {
  svg: string;
  /** Card size in dots (the drawing's own units). */
  width: number;
  height: number;
  /** Where the name sits, for drawing it again with the real font on a canvas. */
  nameY: number;
  nameSize: number;
};

/** The card as SVG. `withName` false leaves the name out (the PNG writes it with the loaded font). */
export function joinQrSvg(link: string, churchName: string, withName = true): JoinQrLayout {
  const qr = QRCode.create(link, { errorCorrectionLevel: "H" });
  const n = qr.modules.size;
  const dark = (r: number, c: number) => r >= 0 && c >= 0 && r < n && c < n && Boolean(qr.modules.get(r, c));
  const finder = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  // The middle circle: no dots under it.
  const mid = n / 2;
  const logoR = n * 0.14;
  const underLogo = (r: number, c: number) => Math.hypot(r + 0.5 - mid, c + 0.5 - mid) < logoR + 0.9;
  const on = (r: number, c: number) => dark(r, c) && !finder(r, c) && !underLogo(r, c);

  const pad = MARGIN;
  // The name sits BELOW the full quiet margin: letters inside the margin stop readers finding the code.
  const nameMax = n * 0.085;
  const width = n + pad * 2;
  const nameY = n + pad * 2 + nameMax * 0.35;
  const height = Math.ceil(nameY + nameMax * 0.75 + 1.4);
  // Everything dark is ONE path: separate shapes leave hairline light seams where they meet,
  // which QR readers can trip over (found by the scan test, 10 Dec 2026).
  const parts: string[] = [];
  const dot = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 1 ${r * 2} 0a${r} ${r} 0 1 1 ${-r * 2} 0z`;
  const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;
  // Dots, joined to their right and lower neighbours so runs become smooth rounded bars.
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (!on(r, c)) continue;
      const x = c + pad;
      const y = r + pad;
      parts.push(dot(x + 0.5, y + 0.5, 0.5));
      if (on(r, c + 1)) parts.push(box(x + 0.5, y, 1, 1));
      if (on(r + 1, c)) parts.push(box(x, y + 0.5, 1, 1));
    }
  }
  // Corner markers: a rounded-square ring with a round dot in the middle.
  const rings: string[] = [];
  for (const [r, c] of [
    [0, 0],
    [0, n - 7],
    [n - 7, 0],
  ]) {
    const x = c + pad;
    const y = r + pad;
    rings.push(`<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.9" fill="none" stroke="${QR_OLIVE}" stroke-width="1"/>`);
    parts.push(dot(x + 3.5, y + 3.5, 1.55));
  }
  const cx = mid + pad;
  // 11 Dec 2026: the mark 17% smaller (the circle stays the same size), and centred by eye. The people
  // mark is heavier at the bottom (the heads): its ink centre is at (226.4, 246.4) in its own drawing
  // and its outline's centre at (226.5, 228.6), so the point halfway between them sits on the circle's centre.
  const markW = logoR * 1.18;
  const markH = (markW * MARK_H) / MARK_W;
  const scale = markW / MARK_W;
  const logo =
    `<circle cx="${cx}" cy="${cx}" r="${logoR + 0.55}" fill="#FFFFFF"/>` +
    `<circle cx="${cx}" cy="${cx}" r="${logoR}" fill="${QR_OLIVE}"/>` +
    `<svg x="${cx - MARK_OPTICAL_X * scale}" y="${cx - MARK_OPTICAL_Y * scale}" width="${markW}" height="${markH}" viewBox="0 0 ${MARK_W} ${MARK_H}">${markInner}</svg>`;
  // The name: Fredoka, olive, shrunk to fit on one line.
  let nameSize = nameMax;
  const room = width - pad * 2;
  const guess = (size: number) => churchName.length * size * 0.56;
  while (guess(nameSize) > room && nameSize > nameMax * 0.45) nameSize -= 0.1;
  const name = withName
    ? `<text x="${width / 2}" y="${nameY}" text-anchor="middle" dominant-baseline="middle" font-family='${FONT}' font-weight="500" font-size="${nameSize.toFixed(2)}" fill="${QR_OLIVE}">${esc(churchName)}</text>`
    : "";
  const frame = `<rect x="0.6" y="0.6" width="${width - 1.2}" height="${height - 1.2}" rx="1.2" fill="none" stroke="${QR_OLIVE}" stroke-width="0.3"/>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(`QR code to join ${churchName}`)}">` +
    `<rect width="${width}" height="${height}" fill="#FFFFFF"/>${frame}` +
    `<path fill="${QR_OLIVE}" fill-rule="nonzero" d="${parts.join("")}"/>${rings.join("")}${logo}${name}</svg>`;
  return { svg, width, height, nameY, nameSize };
}

/** A high-resolution PNG of the card (as a data URL), with the name written in Fredoka. */
export async function joinQrPng(link: string, churchName: string, pixelsWide = 2400): Promise<string> {
  const layout = joinQrSvg(link, churchName, false);
  const scale = pixelsWide / layout.width;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(layout.width * scale);
  canvas.height = Math.round(layout.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("QR picture"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(layout.svg)}`;
  });
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const px = layout.nameSize * scale;
  await document.fonts?.load(`500 ${Math.round(px)}px Fredoka`).catch(() => undefined);
  ctx.fillStyle = QR_OLIVE;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let size = px;
  ctx.font = `500 ${size}px ${FONT}`;
  while (ctx.measureText(churchName).width > canvas.width - MARGIN * 2 * scale && size > 10) {
    size -= 2;
    ctx.font = `500 ${size}px ${FONT}`;
  }
  ctx.fillText(churchName, canvas.width / 2, layout.nameY * scale);
  return canvas.toDataURL("image/png");
}
