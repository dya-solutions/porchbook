// R1 (16 Dec 2026, REBUILD-PLAN.md rule 3): when something goes wrong, people see kind words and a way
// forward, never a blank or broken screen, and the fault is reported.
//
// - <ScreenGuard> wraps every screen: if a screen crashes, the frame (top bar, menu bar) stays, and the
//   screen area shows "Something went wrong on this screen" with Try again and Go to Porch.
// - <ProblemNote> is the one way a screen shows that its data couldn't load (words + Try again).

import { Component, type ErrorInfo, type ReactNode } from "react";
import { refreshData } from "@/lib/data/store";
import { reportProblem } from "@/lib/data/problems";

type GuardProps = { place: string; children: ReactNode };
type GuardState = { failed: boolean };

export class ScreenGuard extends Component<GuardProps, GuardState> {
  state: GuardState = { failed: false };

  static getDerivedStateFromError(): GuardState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportProblem(`screen:${this.props.place}`, `${error.name}: ${error.message} ${info.componentStack?.split("\n").slice(0, 4).join(" ") ?? ""}`);
  }

  componentDidUpdate(previous: GuardProps) {
    // Moving to another screen gives it a fresh start.
    if (previous.place !== this.props.place && this.state.failed) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <ProblemCard
        title="Something went wrong on this screen"
        words="It's been reported, so it can be fixed. Try again, or go back to your porch."
        onRetry={() => {
          void refreshData();
          this.setState({ failed: false });
        }}
        home
      />
    );
  }
}

/** A screen's data couldn't load: kind words and Try again (the data layer is retrying by itself too). */
export function ProblemNote({ words, onRetry }: { words: string; onRetry: () => void }) {
  return (
    <div className="ui-problem" role="status">
      <p>{words}</p>
      <button type="button" className="ui-btn is-quiet" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

export function ProblemCard({ title, words, onRetry, home = false }: { title: string; words: string; onRetry: () => void; home?: boolean }) {
  return (
    <section className="ui-problem-card" role="alert">
      <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7.5v5.5M12 16.5v.01" />
      </svg>
      <h2>{title}</h2>
      <p>{words}</p>
      <div className="ui-row">
        <button type="button" className="ui-btn" onClick={onRetry}>
          Try again
        </button>
        {home ? (
          <a className="ui-btn is-quiet" href="/?room=all">
            Go to Porch
          </a>
        ) : null}
      </div>
    </section>
  );
}
