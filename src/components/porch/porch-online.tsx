import { useState } from "react";
import { choosePresence, onlineState, usePorch } from "@/lib/porch/presence-store";


/** A small dot on someone's picture while they're on the porch. */
export function PresenceDot({ userId }: { userId: string }) {
  usePorch();
  const state = onlineState(userId);
  if (!state) return null;
  return <span className={`presence-dot is-${state}`} aria-label={state === "dnd" ? "Do not disturb" : state === "idle" ? "Idle" : "Online"} />;
}



/** Once: invite a member to show themselves on the porch. */
export function PresenceInvite() {
  // Asked once per person (not once per phone), the first time they arrive. Their answer, even
  // "Not now", is saved as their choice, so being hidden is never a silent default (Stage 4b).
  const porch = usePorch();
  const [gone, setGone] = useState(false);
  if (gone || !porch.loaded || porch.chose) return null;
  const done = () => setGone(true);
  return (
    <div className="pi-card" role="dialog" aria-label="Show you're on the porch">
      <p>Show your church you're on the Porch now?</p>
      <div>
        <button
          type="button"
          className="pi-yes"
          onClick={() => {
            done();
            void choosePresence("online");
          }}
        >
          Show me
        </button>
        <button
          type="button"
          className="pi-no"
          onClick={() => {
            done();
            void choosePresence("hidden");
          }}
        >
          Not now
        </button>
      </div>
    </div>
  );
}

