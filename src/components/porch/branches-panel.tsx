// Stage 7: Porch settings → Branches (a church's Lead admin). Ask to become a branch of another
// church, approve or decline churches asking to be yours, and end a link from either side.
import { loadProblem } from "@/lib/auth/connection";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { askToBeBranch, branchPanel, decideBranch, endBranchLink, findMainChurches } from "@/lib/porch/porch-branches";

type Ready = Extract<Awaited<ReturnType<typeof branchPanel>>, { ok: true }>;
type Found = Awaited<ReturnType<typeof findMainChurches>>[number];

const PRIVATE_NOTE =
  "A branch link is public only: \"Branch of …\" on the branch's public page, and the branches listed on the main church's page. Neither church sees anything inside the other: members, phone numbers, messages and offices stay private to each church, and members still belong to one church.";

export function BranchesPanel() {
  const [data, setData] = useState<Ready | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(0);
  const [asking, setAsking] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found[]>([]);
  const [ending, setEnding] = useState<{ id: number; name: string; mine: boolean } | null>(null);

  const load = () =>
    branchPanel()
      .then((result) => (result.ok ? setData(result) : setError(result.error)))
      .catch(() => setError(loadProblem("your branches")));
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    if (!asking || query.trim().length < 2) {
      setFound([]);
      return;
    }
    const timer = setTimeout(() => {
      findMainChurches({ data: { query } })
        .then(setFound)
        .catch(() => setFound([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [asking, query]);

  async function act(id: number, run: () => Promise<{ ok: boolean; error?: string } | null>, done: string) {
    setBusy(id);
    setNote("");
    const result = await run().catch(() => null);
    setBusy(0);
    if (!result?.ok) {
      setNote(result?.error ?? "That didn't go through. Try again.");
      return;
    }
    setNote(done);
    setAsking(false);
    setQuery("");
    setEnding(null);
    void load();
  }

  if (error) {
    return (
      <div className="pb ps">
        <h1 className="pb-ttl" style={{ fontSize: 28 }}>Branches</h1>
        <p className="pb-quiet">{error}</p>
        <Link to="/manage" search={{ s: "settings" } as never} className="pb-link mg-hide">← Settings</Link>
      </div>
    );
  }
  if (!data) return null;
  const isBranchSide = Boolean(data.main);
  const hasBranches = data.branches.length > 0 || data.waiting.length > 0;

  return (
    <div className="pb ps">
      <div>
        <h1 className="pb-ttl" style={{ fontSize: 28 }}>Branches</h1>
        <p className="pb-quiet" style={{ margin: "4px 0 0", fontSize: 15 }}>For {data.church.name}.</p>
      </div>
      {note ? <p className="pb-quiet" role="status" style={{ margin: 0 }}>{note}</p> : null}

      {data.waiting.length ? (
        <section>
          <p className="ofc-sec">Asking to be your branch</p>
          {data.waiting.map((church) => (
            <div key={church.id} className="pb-card ofc-form" style={{ marginBottom: 10 }}>
              <div>
                <p className="ofc-name">{church.name}</p>
                <p className="ofc-hint" style={{ whiteSpace: "normal" }}>
                  {[church.place, church.approved ? "" : "not yet approved by Porchbook"].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="ofc-admin">
                <button type="button" className="pb-btn" disabled={busy === church.id} onClick={() => void act(church.id, () => decideBranch({ data: { branchId: church.id, approve: true } }), `${church.name} is now a branch of ${data.church.name}.`)}>
                  Approve
                </button>
                <button type="button" className="pb-btn2" disabled={busy === church.id} onClick={() => void act(church.id, () => decideBranch({ data: { branchId: church.id, approve: false } }), `You declined ${church.name}'s request.`)}>
                  Decline
                </button>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {data.branches.length ? (
        <section>
          <p className="ofc-sec">Your branches</p>
          <div className="pb-card ofc-list" style={{ marginTop: 0 }}>
            {data.branches.map((church) => (
              <div key={church.id} className="ofc-row">
                <span className="ofc-words">
                  <span className="ofc-name" style={{ fontSize: 15 }}>{church.name}</span>
                  <span className="ofc-hint">{church.place || "Branch"}</span>
                </span>
                <button type="button" className="pb-btn2" style={{ minHeight: 40, padding: "0 14px" }} onClick={() => setEnding({ id: church.id, name: church.name, mine: false })}>
                  End link
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {data.main ? (
        <section>
          <p className="ofc-sec">Main church</p>
          <div className="pb-card ofc-form">
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.45 }}>
              {data.main.status === "linked" ? (
                <>{data.church.name} is a <strong>branch of {data.main.name}</strong>.</>
              ) : (
                <>You asked for {data.church.name} to be a branch of <strong>{data.main.name}</strong>. Waiting for its Lead admin to approve.</>
              )}
            </p>
            <button type="button" className="pb-btn2" onClick={() => setEnding({ id: data.church.id, name: data.main?.name ?? "", mine: true })}>
              {data.main.status === "linked" ? "End the link" : "Cancel the request"}
            </button>
          </div>
        </section>
      ) : null}

      {!isBranchSide && !hasBranches ? (
        <section>
          <p className="ofc-sec">Is {data.church.name} a branch of another church?</p>
          <div className="pb-card ofc-form">
            {!asking ? (
              <>
                <p style={{ margin: 0, fontSize: 15, lineHeight: 1.45 }}>
                  Ask to be listed as a branch of your main church (for example "Phaneroo Kampala" under "Phaneroo Ministries"). Its Lead admin approves or declines.
                </p>
                <button type="button" className="pb-btn2" onClick={() => setAsking(true)}>Ask to become a branch</button>
              </>
            ) : (
              <>
                <label className="ofc-lbl">
                  Find the main church
                  <input className="ofc-input" value={query} placeholder="Its name" autoFocus onChange={(event) => setQuery(event.target.value)} />
                </label>
                {found.map((church) => (
                  <button
                    key={church.id}
                    type="button"
                    className="ofc-row pb-card"
                    style={{ textAlign: "left", font: "inherit", padding: "10px 14px" }}
                    disabled={busy === church.id}
                    onClick={() => void act(church.id, () => askToBeBranch({ data: { mainId: church.id } }), `Asked. ${church.name}'s Lead admin will approve or decline.`)}
                  >
                    <span className="ofc-words">
                      <span className="ofc-name" style={{ fontSize: 15 }}>{church.name}</span>
                      <span className="ofc-hint">{church.place || "Church"} · tap to ask</span>
                    </span>
                  </button>
                ))}
                {query.trim().length >= 2 && !found.length ? <p className="pb-quiet" style={{ margin: 0, fontSize: 14 }}>No approved church by that name.</p> : null}
                <button type="button" className="pb-link" style={{ alignSelf: "flex-start" }} onClick={() => setAsking(false)}>Cancel</button>
              </>
            )}
          </div>
        </section>
      ) : null}

      {ending ? (
        <div className="pb-card ofc-form" role="alertdialog" aria-label="End the branch link">
          <p style={{ margin: 0, fontWeight: 700, fontSize: 17 }}>
            {ending.mine ? `End the link with ${ending.name}?` : `End ${ending.name}'s link?`}
          </p>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.45 }}>
            "Branch of …" disappears from the public pages. Nothing private changes, since neither church could see inside the other. It can be asked for again later.
          </p>
          <div className="ofc-admin">
            <button type="button" className="pb-btn" style={{ background: "var(--pb-danger, #b3261e)", borderColor: "transparent" }} disabled={busy === ending.id} onClick={() => void act(ending.id, () => endBranchLink({ data: { branchId: ending.id } }), "The link is ended.")}>
              Yes, end it
            </button>
            <button type="button" className="pb-btn2" onClick={() => setEnding(null)}>Keep it</button>
          </div>
        </div>
      ) : null}

      <p className="pb-quiet" style={{ margin: "4px 4px 0", fontSize: 13, lineHeight: 1.45 }}>{PRIVATE_NOTE}</p>
      <Link to="/manage" search={{ s: "settings" } as never} className="pb-link mg-hide" style={{ alignSelf: "flex-start" }}>← Settings</Link>
    </div>
  );
}
