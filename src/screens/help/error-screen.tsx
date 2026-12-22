// R9 (22 Dec 2026): "Something went wrong", for a problem before the frame is drawn (the frame's own
// ScreenGuard catches problems inside a screen). The problem is reported; the words are kind.
import { useEffect } from "react";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { reportProblem } from "@/lib/data/problems";
import { failWords } from "@/ui/act";
import { HelpPage } from "./help-page";

export function AppErrorComponent({ error }: ErrorComponentProps) {
  useEffect(() => reportProblem("page", error), [error]);
  return (
    <HelpPage title="Something went wrong" back={false} middle>
      <p className="hp-lead">{failWords(error, "Porchbook couldn't open this page just now. Tap Try again.")}</p>
      <button type="button" className="ui-btn hp-wide" onClick={() => window.location.reload()}>
        Try again
      </button>
      <a href="/?room=all" className="si-link">
        Go to my porch
      </a>
    </HelpPage>
  );
}
