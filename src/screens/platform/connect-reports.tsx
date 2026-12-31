// 31 Dec 2026 (JT): Connections reports, for Porchbook's owners only (Platform → Porches and tools).
// Each report shows who was reported (username and church), the reason, any note, and who reported.
// Hide: they leave Connections search and get no new requests. Warn: they see a warning in Connections.
// Block from Connections: they can't use Connections at all (their connections pause). Dismiss: nothing.
import { useState } from "react";
import { useData } from "@/lib/data/use-data";
import { refreshData } from "@/lib/data/store";
import { connectReports, handleConnectReport, type ConnectReport } from "@/lib/porch/connections";
import { formatWhen } from "@/lib/porch/model";
import { act } from "@/ui/act";
import { CardShapes, Chip, EmptyNote, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";

const ACTIONS: { action: string; label: string; show: (r: ConnectReport) => boolean; danger?: boolean }[] = [
  { action: "hide", label: "Hide", show: (r) => !r.hidden },
  { action: "unhide", label: "Show again", show: (r) => r.hidden },
  { action: "warn", label: "Warn", show: () => true },
  { action: "ban", label: "Block from Connections", show: (r) => !r.banned, danger: true },
  { action: "unban", label: "Let back into Connections", show: (r) => r.banned },
  { action: "dismiss", label: "Dismiss", show: (r) => r.status === "new" },
];

export function ConnectReports() {
  const me = useMe();
  const [show, setShow] = useState<"new" | "all">("new");
  const [said, setSaid] = useState({ text: "", bad: false });
  const [busy, setBusy] = useState(0);
  const reports = useData(me.id ? `platform:connect-reports:${me.id}` : null, () => connectReports(), { live: 60_000, liveHidden: 0, what: "the Connections reports" });
  async function decide(report: ConnectReport, action: string, label: string) {
    setBusy(report.id);
    const result = await act("platform:connect-report", () => handleConnectReport({ data: { id: report.id, action } }), "That didn't go through. Try again.");
    setBusy(0);
    setSaid(result.ok ? { text: `${label}: ${report.reported}`, bad: false } : { text: result.error, bad: true });
    void refreshData("platform:connect-reports:");
  }
  return (
    <>
      <h2 className="pp-h2 cx-reports">Connections reports</h2>
      <div className="ui-chips" role="group" aria-label="Show">
        <Chip on={show === "new"} onClick={() => setShow("new")}>
          New
        </Chip>
        <Chip on={show === "all"} onClick={() => setShow("all")}>
          All
        </Chip>
      </div>
      <Said text={said.text} bad={said.bad} />
      <Loaded state={reports} shapes={<CardShapes count={1} label="Opening the Connections reports" />}>
        {(data) => {
          if (!data.ok) return <Said text={data.error} bad />;
          const list = data.reports.filter((r) => show === "all" || r.status === "new");
          if (!list.length) return <EmptyNote title={show === "new" ? "No new reports" : "No reports yet"}>Reports from Connections show here, for Porchbook&apos;s owners only.</EmptyNote>;
          return (
            <ul className="cx-requests">
              {list.map((report) => (
                <li key={report.id} className="ui-card cx-card cx-report">
                  <p className="cx-who">
                    <b>{report.reported}</b>
                    <small>
                      {[report.church, `${report.reportsAgainst} ${report.reportsAgainst === 1 ? "report" : "reports"}`, report.hidden ? "Hidden" : "", report.banned ? "Blocked from Connections" : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </p>
                  <p>
                    <b>{report.reason}</b>
                    {report.note ? ` · “${report.note}”` : ""}
                  </p>
                  <p className="pp-hint">
                    Reported by {report.reporter} · <time dateTime={report.at}>{formatWhen(report.at)}</time> · {report.status === "new" ? "New" : `Done (${report.status})`}
                  </p>
                  <div className="cx-buttons">
                    {ACTIONS.filter((a) => a.show(report)).map((a) => (
                      <button key={a.action} type="button" className={`ui-btn is-quiet${a.danger ? " is-danger" : ""}`} disabled={busy === report.id} onClick={() => void decide(report, a.action, a.label)}>
                        {a.label}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          );
        }}
      </Loaded>
    </>
  );
}
