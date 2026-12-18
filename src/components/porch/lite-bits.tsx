import { useEffect, useState } from "react";
import { markLiteAsked, setLite, shouldOfferLite } from "@/lib/porch/lite";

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
      <p>Porchbook Lite uses less data: photos in posts wait for a tap, and the devotional shows without its picture. You can switch back any time in Your account.</p>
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

