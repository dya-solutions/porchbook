// Stage 8 (8 Dec 2026): "Do not disturb" and a short call history, on the Calls page.
import { useEffect, useState } from "react";
import { PbIcon } from "@/components/porch/pb-shell";
import { myCalls } from "@/lib/porch/call-history";
import { askLine, useLine } from "@/lib/porch/line-call";
import { chooseQuiet, usePorch } from "@/lib/porch/presence-store";
import { playButtonSound } from "@/lib/porch/button-sound-play";

type Row = Extract<Awaited<ReturnType<typeof myCalls>>, { ok: true }>["calls"][number];

const WHAT: Record<string, { out: string; in: string }> = {
  answered: { out: "Outgoing", in: "Incoming" },
  ended: { out: "Outgoing", in: "Incoming" },
  ringing: { out: "Ringing…", in: "Ringing…" },
  missed: { out: "No answer", in: "Missed" },
  declined: { out: "Declined", in: "You declined" },
  busy: { out: "Busy", in: "Missed (you were busy)" },
  dnd: { out: "Do not disturb was on", in: "Missed (Do not disturb)" },
};

/** "Do not disturb" for calls: a switch row, in the brand look. */
export function QuietSwitch() {
  const porch = usePorch();
  const on = porch.quiet || porch.status === "dnd";
  return (
    <div className="pb-card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 6 }}>
      <div className="pb-row">
        <p style={{ margin: 0, flex: 1, fontWeight: 700, fontSize: 16 }}>Do not disturb</p>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Do not disturb"
          className="pb-switch"
          onClick={() => {
            playButtonSound();
            void chooseQuiet(!on);
          }}
        />
      </div>
      <p className="pb-quiet" style={{ margin: 0, fontSize: 13, lineHeight: 1.4 }}>
        {on ? "Calls to you are turned away politely, and message rings stay quiet." : "Turn this on when you can't take calls."}
      </p>
    </div>
  );
}

/** The last calls you made or got, with a button to call back. */
export function RecentCalls() {
  const line = useLine();
  const [rows, setRows] = useState<Row[] | null>(null);
  const busy = Boolean(line.call);
  useEffect(() => {
    if (busy) return;
    let cancel = false;
    myCalls()
      .then((result) => !cancel && setRows(result.ok ? result.calls : []))
      .catch(() => !cancel && setRows([]));
    return () => {
      cancel = true;
    };
  }, [busy]);
  if (!rows) return null;
  const when = (at: string) => new Date(at).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="pb-card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 4 }}>
      <p style={{ margin: 0, fontWeight: 700, fontSize: 16 }}>Recent calls</p>
      {rows.length === 0 ? <p className="pb-quiet" style={{ margin: 0, fontSize: 15 }}>No calls yet.</p> : null}
      {rows.map((row) => {
        const what = WHAT[row.status] ?? WHAT.ended;
        const missed = !row.outgoing && (row.status === "missed" || row.status === "busy" || row.status === "dnd");
        return (
          <div key={row.id} className="pb-row" style={{ padding: "8px 0", borderTop: "1px solid var(--pb-line, #e6e2d6)", gap: 10 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontWeight: 700, fontSize: 16, color: missed ? "var(--pb-danger, #b3261e)" : undefined }}>{row.withName}</p>
              <p className="pb-quiet" style={{ margin: "1px 0 0", fontSize: 13 }}>
                {row.video ? "Video · " : ""}
                {row.outgoing ? what.out : what.in}
                {row.minutes > 0 ? ` · ${row.minutes} min` : ""} · {when(row.at)}
              </p>
            </div>
            <button
              type="button"
              className="pb-iconbtn is-green"
              aria-label={`Call ${row.withName} back`}
              disabled={busy}
              onClick={() => {
                playButtonSound();
                askLine(row.withId, false, row.withName);
              }}
            >
              <PbIcon name="phone" size={18} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** Both, together (the Calls page). */
export function CallExtras() {
  return (
    <div className="pb" style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 16, background: "transparent", minHeight: 0 }}>
      <QuietSwitch />
      <RecentCalls />
    </div>
  );
}
