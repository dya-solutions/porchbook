// 31 Dec 2026: simple charts for the dashboards (Platform, and Manage → Overview). Plain bars drawn
// with the brand's colours, so they follow Light and Dark; every chart also says its numbers in words
// for screen readers. Numbers only.
import type { ReactNode } from "react";

export type ChartPoint = { day: string; n: number };

/** "4 Dec" from "2026-12-04" (days are UTC days). */
export function dayName(day: string) {
  if (!day) return "";
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export const whole = (n: number) => Math.round(n).toLocaleString();

/** Bars, one per day (or week), oldest on the left. */
export function BarChart({
  points,
  label,
  per = "day",
}: {
  points: ChartPoint[];
  label: string;
  per?: "day" | "week";
}) {
  const max = Math.max(1, ...points.map((p) => p.n));
  const total = points.reduce((sum, p) => sum + p.n, 0);
  const top = points.reduce((best, p) => (p.n > best.n ? p : best), points[0] ?? { day: "", n: 0 });
  const first = points[0]?.day ?? "";
  const last = points[points.length - 1]?.day ?? "";
  const words = `${label}: ${whole(total)} in all from ${dayName(first)} to ${dayName(last)}${top.n ? `; the most was ${whole(top.n)} ${per === "week" ? "in the week to" : "on"} ${dayName(top.day)}` : ""}.`;
  return (
    <figure className="gr-chart">
      <div className="gr-bars" role="img" aria-label={words}>
        {points.map((p) => (
          <span
            key={p.day}
            className="gr-slot"
            title={`${per === "week" ? "Week to " : ""}${dayName(p.day)}: ${whole(p.n)}`}
          >
            <span
              className={`gr-bar${p.n ? "" : " is-zero"}`}
              style={{ height: `${Math.max(p.n ? 4 : 0, (p.n / max) * 100)}%` }}
            />
          </span>
        ))}
      </div>
      <div className="gr-axis" aria-hidden="true">
        <span>{dayName(first)}</span>
        <span>Most: {whole(top.n)}</span>
        <span>{dayName(last)}</span>
      </div>
    </figure>
  );
}

/** How much of a free limit is used. Turns to a warning at 80%. */
export function Meter({ used, of, label }: { used: number; of: number; label: string }) {
  const share = of > 0 ? used / of : 0;
  const warn = share >= 0.8;
  return (
    <div
      className={`gr-meter${warn ? " is-warn" : ""}`}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={of}
      aria-valuenow={Math.round(used * 100) / 100}
    >
      <span style={{ width: `${Math.min(100, Math.max(used > 0 ? 1 : 0, share * 100))}%` }} />
    </div>
  );
}

/** A list of named numbers with a bar each (what gets used, the sign-up funnel). */
export function BarList({
  rows,
  label,
}: {
  rows: { name: ReactNode; n: number; note?: string }[];
  label: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="gr-list" aria-label={label}>
      {rows.map((row, i) => (
        <li key={i} className="gr-row">
          <span className="gr-row-name">{row.name}</span>
          <span className="gr-row-bar" aria-hidden="true">
            <span style={{ width: `${row.n ? Math.max(2, (row.n / max) * 100) : 0}%` }} />
          </span>
          <span className="gr-row-n">
            {whole(row.n)}
            {row.note ? <span className="gr-row-note"> {row.note}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
