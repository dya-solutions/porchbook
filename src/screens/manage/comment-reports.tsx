// 23 Dec 2026 (JT): reported public-porch comments. In Manage → Reports for the porch's admins (its own
// posts only), and in Platform for the owner (every porch), who can also block an account from
// commenting anywhere. Each reported comment: Hide, Delete or Dismiss.

import { useState } from "react";
import { refreshData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { formatWhen } from "@/lib/porch/model";
import { blockCommenter, blockedCommenters, commentReports, decideCommentReport, type CommentReport } from "@/lib/porch/public-comments";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";

const OUTCOME: Record<string, string> = { hidden: "Hidden", deleted: "Deleted", dismissed: "Dismissed" };

export function CommentReports({ scope, filter = "new", porchId = 0 }: { scope: "porch" | "platform"; filter?: string; porchId?: number }) {
  const me = useMe();
  const reports = useData(me.id ? `${scope === "platform" ? "platform" : "manage"}:comment-reports:${me.id}:${porchId}` : null, () => commentReports({ data: { scope, porchId } }), {
    live: 60_000,
    liveHidden: 0,
    what: "the reported comments",
  });
  return (
    <Loaded state={reports} shapes={<CardShapes count={1} label="Opening the reported comments" />}>
      {(data) => {
        if (!data.ok) return null;
        const list = data.reports.filter((r) => filter === "all" || (filter === "handled" ? r.handled : !r.handled));
        return (
          <section aria-label="Reported comments" className="pc-reports">
            <p className="ui-label pp-group">Reported comments on the public porch{list.length ? ` (${list.length})` : ""}</p>
            {list.length ? (
              list.map((report) => <ReportedComment key={report.commentId} report={report} scope={scope} />)
            ) : (
              <EmptyNote title={filter === "handled" ? "No handled comment reports" : "No reported comments"}>
                {scope === "platform" ? "When anyone reports a public comment, it shows here." : "When someone reports a comment on your public posts, it shows here."}
              </EmptyNote>
            )}
          </section>
        );
      }}
    </Loaded>
  );
}

function ReportedComment({ report, scope }: { report: CommentReport; scope: "porch" | "platform" }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });

  async function decide(action: "hide" | "delete" | "dismiss") {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("manage:comment-report", () => decideCommentReport({ data: { id: report.commentId, action } }), "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    await Promise.all([refreshData("manage:comment-reports"), refreshData("platform:comment-reports"), refreshData(`porch:comments:${report.postId}:`), refreshData("porch:bell")]);
  }

  async function block(on: boolean) {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("platform:block-commenter", () => blockCommenter({ data: { userId: report.authorId, block: on } }), "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setSaid({ text: on ? `${report.name} can't comment anywhere now.` : `${report.name} can comment again.`, bad: false });
    await Promise.all([refreshData("platform:comment-reports"), refreshData("platform:comment-blocks")]);
  }

  return (
    <article className={`ui-card pp-card mg-report${report.handled ? " is-handled" : ""}`}>
      <span className="mg-report-top">
        <span className="of-tag is-urgent">
          {report.reports} {report.reports === 1 ? "report" : "reports"}
        </span>
        <span className="pp-hint">{formatWhen(report.reportedAt)}</span>
      </span>
      <p className="pp-words mg-report-words">{report.deleted ? "(deleted)" : report.body}</p>
      <p className="pp-hint">
        By {report.name}
        {report.church ? ` (${report.church})` : ""} · {formatWhen(report.at)}
        {report.hidden ? " · hidden" : ""}
      </p>
      <p className="pp-hint">
        On {scope === "platform" ? `${report.porchName}'s` : "the"} post: &ldquo;{report.post}&rdquo;
      </p>
      {report.reasons.length ? <p className="pp-hint">Why: {report.reasons.join(", ")}</p> : null}
      {report.handled ? (
        <p className="mg-handled">{OUTCOME[report.outcome] ?? "Handled"}</p>
      ) : (
        <span className="tr-actions">
          {!report.hidden && !report.deleted ? (
            <button type="button" className="ui-btn" disabled={busy} onClick={() => void decide("hide")}>
              Hide
            </button>
          ) : null}
          {!report.deleted ? (
            <button type="button" className="ui-btn is-danger" disabled={busy} onClick={() => void decide("delete")}>
              Delete
            </button>
          ) : null}
          <button type="button" className="ui-btn is-quiet" disabled={busy} onClick={() => void decide("dismiss")}>
            Dismiss
          </button>
        </span>
      )}
      {scope === "platform" && report.authorId ? (
        <button type="button" className="pp-link" disabled={busy} onClick={() => void block(!report.authorBlocked)}>
          {report.authorBlocked ? `Let ${report.name} comment again` : `Block ${report.name} from commenting anywhere`}
        </button>
      ) : null}
      <Said text={said.text} bad={said.bad} />
    </article>
  );
}

/** Platform: accounts blocked from commenting anywhere, with Unblock. */
export function BlockedCommenters() {
  const me = useMe();
  const list = useData(me.id ? `platform:comment-blocks:${me.id}` : null, () => blockedCommenters(), { what: "the blocked accounts" });
  const [said, setSaid] = useState({ text: "", bad: false });
  async function unblock(userId: string, name: string) {
    const result = await act("platform:unblock-commenter", () => blockCommenter({ data: { userId, block: false } }), "That didn't go through. Try again.");
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setSaid({ text: `${name} can comment again.`, bad: false });
    await Promise.all([refreshData("platform:comment-blocks"), refreshData("platform:comment-reports")]);
  }
  return (
    <Loaded state={list} shapes={<CardShapes count={1} label="Opening the blocked accounts" />}>
      {(data) =>
        data.ok ? (
          <div className="ui-card pp-card">
            <span className="pp-row-name">Blocked from commenting</span>
            {data.people.length ? (
              <ul className="pc-blocked">
                {data.people.map((person) => (
                  <li key={person.userId}>
                    <span>
                      {person.name} <span className="pp-hint">since {formatWhen(person.since)}</span>
                    </span>
                    <button type="button" className="pp-link" onClick={() => void unblock(person.userId, person.name)}>
                      Unblock
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="pp-hint">Nobody. Block someone from a reported comment above.</p>
            )}
            <Said text={said.text} bad={said.bad} />
          </div>
        ) : null
      }
    </Loaded>
  );
}
