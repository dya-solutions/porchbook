// The call screens moved to call-screen.tsx (8 Dec 2026 redesign). These names stay so the rest of
// the app keeps working; the old "glass card" look and its preview are gone.
export { CallScreen as CallCard, openCallCard, useCallMinimized } from "@/components/porch/call-screen";

/** There is one call look now. */
export function useGlassCalls() {
  return true;
}
