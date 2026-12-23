// R6 (18 Dec 2026): Manage → Reports, written fresh: complaints and feedback from members in one inbox
// (New / Handled / All). Mark each one handled, with a line they'll read if you like.

import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { refreshData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { handleTrouble, loadTrouble, type TroubleReport } from "@/lib/porch/trouble";
import { formatWhen } from "@/lib/porch/model";
import { act } from "@/ui/act";
import { CardShapes, Chip, EmptyNote, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { CommentReports } from "./comment-reports";

const KIND_NAMES: Record<string, string> = {
  urgent: "Urgent",
  needs: "Urgent",
  unclear: "Something's unclear",
  none: "Something's unclear",
  local: "Something's missing",
  missed: "Something's missing",
  praise: "Thank you",
};
const CHOICES = [
  ["new", "New"],
  ["handled", "Handled"],
  ["all", "All"],
] as const;

export function Reports({ filter, ministry = false }: { filter: string; ministry?: boolean }) {
  const navigate = useNavigate();
  const chosenFilter = filter === "handled" || filter === "all" ? filter : "new";
  // 23 Dec 2026: a ministry's reports are reported comments only (it has no members' feedback).
  if (ministry) {
    return (
      <>
        <p className="pp-lead">Comments people reported on your public posts. Hide or delete them, or dismiss the report.</p>
        <FilterChips chosen={chosenFilter} counts={null} onPick={(key) => void navigate({ to: "/manage", search: { s: "reports", ...(key === "new" ? {} : { f: key }) } as never, replace: true })} />
        <CommentReports scope="porch" filter={chosenFilter} />
      </>
    );
  }
  return <ChurchReports filter={chosenFilter} />;
}

function FilterChips({ chosen, counts, onPick }: { chosen: string; counts: Record<string, number> | null; onPick: (key: string) => void }) {
  return (
    <span className="tr-chips" role="group" aria-label="Show">
      {CHOICES.map(([key, label]) => (
        <Chip key={key} on={chosen === key} onClick={() => onPick(key)}>
          {label}
          {counts ? <> <span className="mg-count">{counts[key]}</span></> : null}
        </Chip>
      ))}
    </span>
  );
}

function ChurchReports({ filter }: { filter: string }) {
  const me = useMe();
  const navigate = useNavigate();
  const reports = useData(me.id ? `manage:reports:${me.id}` : null, () => loadTrouble({ data: { ...me.seed, reports: true, kind: "" } }), { live: 60_000, liveHidden: 0, what: "the reports" });
  const chosen = filter === "handled" || filter === "all" ? filter : "new";
  const all = reports.data?.founder ? reports.data.reports : [];
  const counts = { new: all.filter((r) => !r.handled).length, handled: all.filter((r) => r.handled).length, all: all.length };
  return (
    <>
      <p className="pp-lead">Complaints and feedback from members, in one inbox. Mark each one handled; you can add a line they&apos;ll read. Comments reported on your public posts are below.</p>
      <FilterChips chosen={chosen} counts={counts} onPick={(key) => void navigate({ to: "/manage", search: { s: "reports", ...(key === "new" ? {} : { f: key }) } as never, replace: true })} />
      <p className="ui-label pp-group">From members</p>
      <Loaded state={reports} shapes={<CardShapes count={3} label="Opening the reports" />}>
        {(data) => {
          if (!data.founder) return <EmptyNote title="Reports are for Lead admins and Moderators" />;
          const list = data.reports.filter((r) => chosen === "all" || (chosen === "new" ? !r.handled : r.handled));
          if (!list.length) return <EmptyNote title={chosen === "new" ? "Nothing new" : "Nothing here yet"}>{chosen === "new" ? "Everything is handled." : "What members send from Feedback shows here."}</EmptyNote>;
          return list.map((report) => <ReportCard key={report.id} report={report} />);
        }}
      </Loaded>
      <CommentReports scope="porch" filter={chosen} />
    </>
  );
}

function ReportCard({ report }: { report: TroubleReport }) {
  const [line, setLine] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  async function handle() {
    setBusy(true);
    setSaid("");
    const result = await act("manage:handle-report", () => handleTrouble({ data: { id: report.id, line } }), "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    void refreshData("manage:");
  }
  const kind = KIND_NAMES[report.kind] ?? "Feedback";
  const where = report.page.replace(/\s\/\S*$/, "").trim();
  const tone = report.kind === "urgent" || report.kind === "needs" ? " is-urgent" : report.kind === "praise" ? " is-done" : "";
  return (
    <article className={`ui-card pp-card mg-report${report.handled ? " is-handled" : ""}`}>
      <span className="mg-report-top">
        <span className={`of-tag${tone}`}>{kind}</span>
        <span className="pp-hint">{formatWhen(report.createdAt)}</span>
      </span>
      <p className="pp-words mg-report-words">{report.words || report.shown || "(no words)"}</p>
      <p className="pp-hint">
        From {report.name}
        {where ? ` · on ${where}` : ""}
      </p>
      {report.picture ? <img className="mg-report-pic" src={report.picture} alt="What they saw" /> : null}
      {report.handled ? (
        <p className="mg-handled">
          <Check size={16} aria-hidden="true" /> Handled{report.reply ? `: "${report.reply}"` : ""}
        </p>
      ) : (
        <>
          <input className="ui-field" value={line} maxLength={300} onChange={(event) => setLine(event.target.value)} placeholder="A line for them (optional)" aria-label="A line for them (optional)" />
          <Said text={said} bad />
          <button type="button" className="ui-btn of-start" disabled={busy} onClick={() => void handle()}>
            {busy ? "Saving…" : "Mark handled"}
          </button>
        </>
      )}
    </article>
  );
}
