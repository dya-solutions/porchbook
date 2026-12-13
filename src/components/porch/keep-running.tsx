
type Host = Window & {
  PorchApp?: { keepState?: () => string; openBattery?: () => void; openAutoStart?: () => void; openNotifications?: () => void };
};

export const OPEN_KEEP = "porch-keep-open";



/** True inside the Porchbook app (where this guide applies). */
export function inPorchApp() {
  return typeof window !== "undefined" && typeof (window as Host).PorchApp?.keepState === "function";
}


