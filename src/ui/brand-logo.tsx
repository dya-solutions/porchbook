// R9 (22 Dec 2026): the Porchbook logos from brand/, used exactly as they are (never recoloured,
// stretched or redrawn). They're drawn in "currentColor", so they take the colour of the words around
// them: white on olive, olive on cream or white, night olive on dark (brand/BRAND.md).
import { WakingNote } from "@/ui/waking-note";
import tileSvg from "../../brand/porchbook-logo-tile.svg?raw";
import markSvg from "../../brand/porchbook-mark.svg?raw";

const FILES = { tile: tileSvg, mark: markSvg } as const;
// The tile logo is 2084.6 x 536.7; the mark is 466.9 x 444.2. Sizes keep these proportions.
const RATIO = { tile: 2084.6 / 536.7, mark: 466.9 / 444.2 } as const;

/**
 * - "tile": the main logo (people in a rounded tile + the word): Welcome, sign-in, help pages.
 * - "mark": the circle of people alone: the opening screen, the Public porch, small headers.
 */
export function BrandLogo({ kind, height, className = "", label = "Porchbook" }: { kind: "tile" | "mark"; height: number; className?: string; label?: string }) {
  return (
    <span
      className={`brand-logo ${className}`}
      role="img"
      aria-label={label}
      style={{ height, width: Math.round(height * RATIO[kind]) }}
      dangerouslySetInnerHTML={{ __html: FILES[kind] }}
    />
  );
}

/** The opening screen: the circle of people, gently breathing, and "Waking up…" when the server is slow. */
export function BrandLoading() {
  return (
    <div className="brand-loading" aria-label="Opening Porchbook" role="status">
      <BrandLogo kind="mark" height={72} />
      <WakingNote />
    </div>
  );
}
