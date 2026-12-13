import { useEffect, useState, useSyncExternalStore } from "react";
import { BrandMarkFill } from "@/components/porch/brand-logo";

/**
 * The butterfly of the Porchbook logo: when someone starts writing a post it flies down and rests
 * on the post box's bottom corner (a tap makes it flap); when they post (or clear the box) it flies home.
 */

type Phase = "home" | "out" | "landed" | "back";
let phase: Phase = "home";
let flight: { from: DOMRect; to: DOMRect; going: Phase } | null = null;
const listeners = new Set<() => void>();
function set(next: Phase) {
  phase = next;
  listeners.forEach((fn) => fn());
}
function usePhase() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => phase,
    () => "home" as Phase,
  );
}

/** Where the butterfly sits in the logo at the top (the visible one). */
function logoSpot(): DOMRect | null {
  const logo = [...document.querySelectorAll<HTMLImageElement>("img.head-logo")].find((img) => img.offsetParent && img.getBoundingClientRect().width > 0);
  if (!logo) return null;
  const r = logo.getBoundingClientRect();
  // In the logo picture the butterfly spans about 26–74% across and 9–65% down.
  const w = r.width * 0.48;
  const h = r.height * 0.56;
  return new DOMRect(r.left + r.width * 0.26, r.top + r.height * 0.09, w, h);
}

/** Its resting place on the post box's bottom-right corner. */
function restSpot(box: HTMLElement): DOMRect {
  const r = box.getBoundingClientRect();
  const size = 38;
  return new DOMRect(r.right - size - 8, r.bottom - size - 6, size, size * 0.67);
}

let restingBox: HTMLElement | null = null;

/** Someone started writing: fly down to their post box. */
export function flyToBox(box: HTMLElement | null) {
  if (!box || phase === "out" || phase === "landed") return;
  restingBox = box;
  const from = logoSpot();
  const to = restSpot(box);
  if (!from) {
    set("landed");
    return;
  }
  flight = { from, to, going: "out" };
  set("out");
}

/** Posted, or the box was cleared: fly home to the logo. */
export function flyHome() {
  if (phase === "home" || phase === "back") return;
  const resting = document.querySelector<HTMLElement>(".lf-rest");
  const from = resting?.getBoundingClientRect() ?? (restingBox ? restSpot(restingBox) : null);
  const to = logoSpot();
  if (!from || !to) {
    set("home");
    return;
  }
  flight = { from, to, going: "back" };
  set("back");
}


/** Brand sweep (8 Dec 2026): the brand mark instead of the butterfly wings (this flyer is hidden by pb.css). */
function Wings(_props: { flapping: boolean }) {
  return <BrandMarkFill />;
}


/** The butterfly resting on the post box's corner. A tap makes it flap. */
export function RestingFly() {
  const now = usePhase();
  const [flap, setFlap] = useState(false);
  useEffect(() => {
    if (!flap) return;
    const timer = window.setTimeout(() => setFlap(false), 1100);
    return () => window.clearTimeout(timer);
  }, [flap]);
  if (now !== "landed") return null;
  return (
    <button type="button" className="lf-rest butterfly" aria-label="The Porchbook butterfly" onClick={() => setFlap(true)} onMouseDown={(event) => event.preventDefault()}>
      <Wings flapping={flap} />
    </button>
  );
}
