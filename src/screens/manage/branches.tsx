// R6 (18 Dec 2026): Manage → Settings → Branches (a church's Lead admin), written fresh. Ask to become
// a branch of another church, approve or decline churches asking to be yours, end a link from either
// side (asks first). A branch link is public only: nothing private crosses between the churches.

import { useState } from "react";
import { refreshData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { askToBeBranch, branchPanel, decideBranch, endBranchLink, findMainChurches } from "@/lib/porch/porch-branches";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Loaded, Said } from "@/ui/parts";
import { useFind } from "@/ui/find";
import { useMe } from "@/screens/porch/porch-data";

type Ready = Extract<Awaited<ReturnType<typeof branchPanel>>, { ok: true }>;

const PRIVATE_NOTE =
  'A branch link is public only: "Branch of …" on the branch\'s public page, and the branches listed on the main church\'s page. Neither church sees anything inside the other: members, phone numbers, messages and offices stay private to each church, and members still belong to one church.';

export function BranchesPanel() {
  const me = useMe();
  const panel = useData(me.id ? `manage:branches:${me.id}` : null, () => branchPanel(), { what: "your branches" });
  return (
    <Loaded state={panel} shapes={<CardShapes count={2} label="Opening your branches" />}>
      {(data) => (data.ok ? <Branches data={data} /> : <EmptyNote title="Branches can't open">{data.error}</EmptyNote>)}
    </Loaded>
  );
}

function Branches({ data }: { data: Ready }) {
  const [busy, setBusy] = useState(0);
  const [asking, setAsking] = useState(false);
  const [query, setQuery] = useState("");
  const [ending, setEnding] = useState<{ id: number; name: string; mine: boolean } | null>(null);
  const [said, setSaid] = useState({ text: "", bad: false });

  const me = useMe();
  const search = useFind(`main-churches:${me.id}`, asking ? query : "", (words) => findMainChurches({ data: { query: words } }), "the churches");
  const found = search.query ? (search.data ?? []) : [];

  async function run(id: number, work: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(id);
    setSaid({ text: "", bad: false });
    const result = await act("manage:branches", work as () => Promise<{ ok: true } | { ok: false; error: string }>, "That didn't go through. Try again.");
    setBusy(0);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setSaid({ text: done, bad: false });
    setAsking(false);
    setQuery("");
    setEnding(null);
    void refreshData("manage:branches");
  }

  const isBranch = Boolean(data.main);
  const hasBranches = data.branches.length > 0 || data.waiting.length > 0;
  return (
    <>
      <p className="pp-lead">For {data.church.name}.</p>
      <Said text={said.text} bad={said.bad} />
      {data.waiting.length ? (
        <section className="pp-section">
          <p className="ui-label">Asking to be your branch</p>
          {data.waiting.map((church) => (
            <div key={church.id} className="ui-card pp-card">
              <span className="pp-row-words">
                <span className="pp-row-name">{church.name}</span>
                <span className="pp-row-sub">{[church.place, church.approved ? "" : "not yet approved by Porchbook"].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="tr-actions">
                <button type="button" className="ui-btn" disabled={busy === church.id} onClick={() => void run(church.id, () => decideBranch({ data: { branchId: church.id, approve: true } }), `${church.name} is now a branch of ${data.church.name}.`)}>
                  Approve
                </button>
                <button type="button" className="ui-btn is-quiet" disabled={busy === church.id} onClick={() => void run(church.id, () => decideBranch({ data: { branchId: church.id, approve: false } }), `You declined ${church.name}'s request.`)}>
                  Decline
                </button>
              </span>
            </div>
          ))}
        </section>
      ) : null}
      {data.branches.length ? (
        <section className="pp-section">
          <p className="ui-label">Your branches</p>
          <ul className="ui-card pp-list">
            {data.branches.map((church) => (
              <li key={church.id} className="pp-row">
                <span className="pp-row-words">
                  <span className="pp-row-name">{church.name}</span>
                  <span className="pp-row-sub">{church.place || "Branch"}</span>
                </span>
                <button type="button" className="ui-btn is-quiet pp-small" onClick={() => setEnding({ id: church.id, name: church.name, mine: false })}>
                  End link
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {data.main ? (
        <section className="pp-section">
          <p className="ui-label">Main church</p>
          <div className="ui-card pp-card">
            <p className="pp-words">
              {data.main.status === "linked" ? (
                <>
                  {data.church.name} is a <b>branch of {data.main.name}</b>.
                </>
              ) : (
                <>
                  You asked for {data.church.name} to be a branch of <b>{data.main.name}</b>. Waiting for its Lead admin to approve.
                </>
              )}
            </p>
            <button type="button" className="ui-btn is-quiet of-start" onClick={() => setEnding({ id: data.church.id, name: data.main?.name ?? "", mine: true })}>
              {data.main.status === "linked" ? "End the link" : "Cancel the request"}
            </button>
          </div>
        </section>
      ) : null}
      {!isBranch && !hasBranches ? (
        <section className="pp-section">
          <p className="ui-label">Is {data.church.name} a branch of another church?</p>
          <div className="ui-card pp-card pp-form">
            {!asking ? (
              <>
                <p className="pp-words">Ask to be listed as a branch of your main church (for example &quot;Phaneroo Kampala&quot; under &quot;Phaneroo Ministries&quot;). Its Lead admin approves or declines.</p>
                <button type="button" className="ui-btn is-quiet of-start" onClick={() => setAsking(true)}>
                  Ask to become a branch
                </button>
              </>
            ) : (
              <>
                <label className="pp-field">
                  <span className="ui-label">Find the main church</span>
                  <input className="ui-field" value={query} placeholder="Its name" onChange={(event) => setQuery(event.target.value)} />
                </label>
                {found.length ? (
                  <div className="ui-card pp-menu">
                    {found.map((church) => (
                      <button key={church.id} type="button" className="pp-menu-row" disabled={busy === church.id} onClick={() => void run(church.id, () => askToBeBranch({ data: { mainId: church.id } }), `Asked. ${church.name}'s Lead admin will approve or decline.`)}>
                        <span className="pp-menu-words">
                          <span className="pp-menu-name">{church.name}</span>
                          <span className="pp-menu-hint">{church.place || "Church"} · tap to ask</span>
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}
                {search.problem ? <Said text={search.problem} bad /> : null}
                {search.query && search.data && !found.length ? <p className="pp-hint">No approved church by that name.</p> : null}
                <button type="button" className="ui-btn is-quiet of-start" onClick={() => setAsking(false)}>
                  Cancel
                </button>
              </>
            )}
          </div>
        </section>
      ) : null}
      {ending ? (
        <div className="ui-card pp-card of-confirm" role="alertdialog" aria-label="End the branch link">
          <p className="pp-row-name">{ending.mine ? `End the link with ${ending.name}?` : `End ${ending.name}'s link?`}</p>
          <p className="pp-words">&quot;Branch of …&quot; disappears from the public pages. Nothing private changes, since neither church could see inside the other. It can be asked for again later.</p>
          <span className="tr-actions">
            <button type="button" className="ui-btn is-danger" disabled={busy === ending.id} onClick={() => void run(ending.id, () => endBranchLink({ data: { branchId: ending.id } }), "The link is ended.")}>
              Yes, end it
            </button>
            <button type="button" className="ui-btn is-quiet" onClick={() => setEnding(null)}>
              Keep it
            </button>
          </span>
        </div>
      ) : null}
      <p className="pp-hint">{PRIVATE_NOTE}</p>
    </>
  );
}
