// The call screens moved to call-screen.tsx (8 Dec 2026 redesign). These names stay so the rest of
// the app keeps working; the old "glass card" look and its preview are gone.
export { CallScreen as CallCard, openCallCard, useCallMinimized } from "@/components/porch/call-screen";

/** There is one call look now. */
export function useGlassCalls() {
  return true;
}
export function setGlassCalls(_on: boolean) {
  /* one look only */
}
export function useCallPreview() {
  return false;
}
export function previewCall(_kind: "out" | "in") {
  /* the preview went with the old look */
}
/** The shrunk call now shows its own bar (call-screen.tsx), not in the radio strip. */
export function CallBar() {
  return null;
}
