// 10 Dec 2026 (UX rebuild of Read): the devotional's own small toolbar: text size and Share.
// The size is the same one the Bible uses (kept on this phone).
import { useEffect, useState } from "react";
import { SIZES, shareText, useReadingSize } from "@/lib/porch/reading-prefs";

export function DevotionTools({ title }: { title: string }) {
  const [size, setSize] = useReadingSize();
  const [said, setSaid] = useState("");
  useEffect(() => {
    document.documentElement.style.setProperty("--dev-size", `${size}px`);
  }, [size]);
  const share = async () => {
    const sheet = document.querySelector(".devotion-sheet");
    const heading = sheet?.querySelector("h1")?.textContent?.trim() || title || "Today's devotional";
    const verse = sheet?.querySelector(".devotion-verse")?.textContent?.trim() ?? "";
    const text = `${heading}\n\n${verse}\n\nRead today's devotional on Porchbook: ${window.location.origin}/read?open=devotion`;
    const how = await shareText(text, heading);
    if (how === "copied") {
      setSaid("Copied, ready to paste");
      window.setTimeout(() => setSaid(""), 2200);
    }
  };
  const smaller = () => setSize(SIZES[Math.max(0, SIZES.indexOf(size) - 1)] ?? 18);
  const larger = () => setSize(SIZES[Math.min(SIZES.length - 1, SIZES.indexOf(size) + 1)] ?? 20);
  return (
    <div className="pb dev-tools" role="toolbar" aria-label="Devotional">
      <p className="dev-tools-name">Today&apos;s devotional</p>
      <button type="button" aria-label="Smaller text" onClick={smaller} disabled={size <= SIZES[0]}>
        A−
      </button>
      <button type="button" aria-label="Larger text" onClick={larger} disabled={size >= SIZES[SIZES.length - 1]}>
        A+
      </button>
      <button type="button" onClick={() => void share()}>
        Share
      </button>
      {said ? (
        <span className="dev-tools-said" role="status">
          {said}
        </span>
      ) : null}
    </div>
  );
}
