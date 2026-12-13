import { useEffect, useState, type ReactNode } from "react";
import { markLiteAsked, setLite, shouldOfferLite, useLite } from "@/lib/porch/lite";

/** The card that offers Lite when the phone is saving data or the line is slow. */
export function LiteOffer() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setShow(shouldOfferLite()), 2500);
    return () => window.clearTimeout(timer);
  }, []);
  if (!show) return null;
  return (
    <div className="lite-offer" role="dialog" aria-label="Porchbook Lite">
      <span className="lite-offer-mark" aria-hidden="true">
        🐢
      </span>
      <b>Your connection is slow</b>
      <p>Porchbook Lite loads faster and uses much less data. You can switch back any time.</p>
      <button
        type="button"
        className="lite-offer-yes"
        onClick={() => {
          markLiteAsked();
          setLite(true);
          setShow(false);
        }}
      >
        Use Porchbook Lite
      </button>
      <button
        type="button"
        className="lite-offer-no"
        onClick={() => {
          markLiteAsked();
          setShow(false);
        }}
      >
        Not now
      </button>
    </div>
  );
}


/** K41 (7 Dec 2026): Lite as a plain on/off row in Your account, in the brand look. */
export function LiteRow() {
  const lite = useLite();
  return (
    <div className="pb-lite-row">
      <span>
        <strong>Porchbook Lite</strong>
        <small>Uses less data: smaller pictures, fewer extras</small>
      </span>
      <button type="button" role="switch" aria-checked={lite} aria-label="Porchbook Lite" className="pb-switch" onClick={() => setLite(!lite)} />
    </div>
  );
}

/** A photo that waits for a tap in Lite. */
export function LitePhoto({ children }: { children: ReactNode }) {
  const lite = useLite();
  const [open, setOpen] = useState(false);
  if (!lite || open) return <>{children}</>;
  return (
    <button type="button" className="lite-photo" onClick={() => setOpen(true)}>
      📷 Photo · <b>tap to load</b>
    </button>
  );
}

