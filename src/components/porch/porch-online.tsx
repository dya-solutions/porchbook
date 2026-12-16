import { onlineState, usePorch } from "@/lib/porch/presence-store";


/** A small dot on someone's picture while they're on the porch. */
export function PresenceDot({ userId }: { userId: string }) {
  usePorch();
  const state = onlineState(userId);
  if (!state) return null;
  return <span className={`presence-dot is-${state}`} aria-label={state === "dnd" ? "Do not disturb" : state === "idle" ? "Idle" : "Online"} />;
}
