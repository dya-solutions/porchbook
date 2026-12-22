// R9 (22 Dec 2026): "Keep Porchbook running", rebuilt. Inside the Porchbook Android app only (the app
// tells the page it's there through window.PorchApp). A guide so the phone lets Porchbook keep running
// when it's minimised: calls ring and messages arrive. The app can only open the right settings page;
// the person switches each one on. Opened from Your account. (It had stopped opening on 13 Dec 2026,
// when its old file was trimmed; this brings it back.)

import { useEffect, useState } from "react";
import { setting } from "@/lib/data/phone";
import { Sheet } from "@/ui/sheet";
import { W } from "@/ui/words";

type KeepState = { battery: boolean; notify: boolean; maker: string; autostart: boolean };
type Host = Window & {
  PorchApp?: { keepState?: () => string; openBattery?: () => void; openAutoStart?: () => void; openNotifications?: () => void };
};
const TICKS = "porch-keep-ticks";

/** True inside the Porchbook app (where the guide applies). */
export function inPorchApp() {
  return typeof window !== "undefined" && typeof (window as Host).PorchApp?.keepState === "function";
}

function readState(): KeepState | null {
  const host = typeof window === "undefined" ? undefined : (window as Host).PorchApp;
  if (typeof host?.keepState !== "function") return null;
  try {
    return JSON.parse(host.keepState()) as KeepState;
  } catch {
    return null; // the app answered something unexpected: the guide stays closed
  }
}

function readTicks(): Record<string, boolean> {
  try {
    return JSON.parse(setting.get(TICKS) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}

function lockHow(maker: string) {
  if (maker.includes("samsung")) return "Open recent apps, tap the Porchbook icon above its card, and choose Keep open.";
  if (/xiaomi|redmi|poco/.test(maker)) return "Open recent apps, press and hold the Porchbook card, and tap the lock.";
  if (/tecno|infinix|itel/.test(maker)) return "Open recent apps, swipe the Porchbook card down (or press and hold it), and tap the lock.";
  return "Open recent apps, press and hold the Porchbook card (or swipe it down), and tap the lock if your phone shows one.";
}

export function KeepRunningSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [state, setState] = useState<KeepState | null>(null);
  const [ticks, setTicks] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open) return;
    setState(readState());
    setTicks(readTicks());
    // Coming back from the phone's settings: see what changed.
    const again = () => {
      if (document.visibilityState === "visible") setState(readState());
    };
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, [open]);

  const host = typeof window === "undefined" ? undefined : (window as Host).PorchApp;
  const tick = (key: string) => {
    const next = { ...ticks, [key]: !ticks[key] };
    setTicks(next);
    setting.set(TICKS, JSON.stringify(next));
  };
  const maker = (state?.maker ?? "").toLowerCase();
  const showAuto = Boolean(state?.autostart) || /tecno|infinix|itel|xiaomi|redmi|poco|oppo|realme|vivo|huawei|honor/.test(maker);
  const steps = [
    {
      key: "notify",
      done: Boolean(state?.notify),
      title: <W k="keep.notify">Notifications on</W>,
      help: <W k="keep.notify-help">Lets calls ring and messages arrive, and shows what's playing with Stop.</W>,
      action: (
        <button type="button" className="ui-btn" onClick={() => host?.openNotifications?.()}>
          <W k="keep.notify-open">Turn on</W>
        </button>
      ),
    },
    {
      key: "battery",
      done: Boolean(state?.battery),
      title: <W k="keep.battery">Battery: Unrestricted</W>,
      help: <W k="keep.battery-help">Choose Allow, or Unrestricted / Don't optimise, so the phone doesn't put Porchbook to sleep.</W>,
      action: (
        <button type="button" className="ui-btn" onClick={() => host?.openBattery?.()}>
          <W k="keep.battery-open">Open battery settings</W>
        </button>
      ),
    },
    ...(showAuto
      ? [
          {
            key: "auto",
            done: Boolean(ticks.auto),
            title: <W k="keep.auto">Auto-start on</W>,
            help: <W k="keep.auto-help">Find Porchbook in the list and switch it on. On Tecno, Infinix and itel this is in Phone Master.</W>,
            action: (
              <>
                <button type="button" className="ui-btn is-quiet" onClick={() => host?.openAutoStart?.()}>
                  <W k="keep.auto-open">Open auto-start</W>
                </button>
                <DidIt on={Boolean(ticks.auto)} onChange={() => tick("auto")} />
              </>
            ),
          },
        ]
      : []),
    {
      key: "lock",
      done: Boolean(ticks.lock),
      title: <W k="keep.lock">Lock Porchbook in recent apps</W>,
      help: <>{lockHow(maker)}</>,
      action: <DidIt on={Boolean(ticks.lock)} onChange={() => tick("lock")} />,
    },
  ];

  return (
    <Sheet open={open} onClose={onClose} title="Keep Porchbook running" tag="account:keep" closeLabel="Done">
      {state ? (
        <div className="pp-keep">
          <p className="pp-lead">
            <W k="keep.intro">So calls and messages reach you when Porchbook is minimised. Your phone needs these switched on. Tap each one; Porchbook opens the right page.</W>
          </p>
          <ol className="pp-keep-steps">
            {steps.map((step, index) => (
              <li key={step.key} className={`pp-keep-step${step.done ? " is-done" : ""}`}>
                <span className="pp-keep-num" aria-hidden="true">
                  {step.done ? "✓" : index + 1}
                </span>
                <div className="pp-keep-words">
                  <b>
                    {step.title}
                    {step.done ? <span className="sr-only"> (done)</span> : null}
                  </b>
                  <p>{step.help}</p>
                  {step.done && step.key !== "auto" && step.key !== "lock" ? null : <div className="ui-row">{step.action}</div>}
                </div>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <p className="pp-lead">This guide is for the Porchbook app on Android.</p>
      )}
    </Sheet>
  );
}

function DidIt({ on, onChange }: { on: boolean; onChange: () => void }) {
  return (
    <label className="pp-keep-tick">
      <input type="checkbox" checked={on} onChange={onChange} /> <W k="keep.did-it">I've done it</W>
    </label>
  );
}
