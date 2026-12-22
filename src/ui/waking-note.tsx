// 22 Dec 2026: the calm note shown while Porchbook waits for a server that was asleep (lib/data/waking.ts).
import { useWaking } from "@/lib/data/waking";

export function WakingNote() {
  const waking = useWaking();
  if (!waking) return null;
  return (
    <p className="wk-note" role="status" aria-live="polite">
      <span className="wk-dot" aria-hidden="true" />
      Waking up… this takes a few seconds after a quiet spell.
    </p>
  );
}
