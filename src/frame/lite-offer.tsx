// R9 (22 Dec 2026): the card that offers Porchbook Lite when the phone is saving data or the line is
// slow. Asked once (lib/porch/lite.ts remembers); a moment after Porchbook opens, so it never
// interrupts the first screen. It sits above the menu bar, never over it.
import { useEffect, useState } from "react";
import { after } from "@/lib/data/live";
import { markLiteAsked, setLite, shouldOfferLite } from "@/lib/porch/lite";

export function LiteOffer() {
  const [show, setShow] = useState(false);
  useEffect(() => after("lite-offer", 2500, () => setShow(shouldOfferLite())), []);
  if (!show) return null;
  const answer = (useLite: boolean) => {
    markLiteAsked();
    if (useLite) setLite(true);
    setShow(false);
  };
  return (
    <div className="fr-lite" role="dialog" aria-labelledby="fr-lite-title">
      <h2 id="fr-lite-title" className="fr-lite-title">
        Your connection is slow
      </h2>
      <p className="fr-lite-words">
        Porchbook Lite uses less data: photos in posts wait for a tap, and the devotional shows without its picture. You can switch back any time in Your account.
      </p>
      <div className="ui-row">
        <button type="button" className="ui-btn" onClick={() => answer(true)}>
          Use Porchbook Lite
        </button>
        <button type="button" className="ui-btn is-quiet" onClick={() => answer(false)}>
          Not now
        </button>
      </div>
    </div>
  );
}
