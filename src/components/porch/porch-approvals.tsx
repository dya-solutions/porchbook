// Stage 5a: the platform owner's "Porches waiting for approval" list, and "Your porches" for
// anyone who started or runs a porch.
// 10 Dec 2026 (JT): this is now the owner's Platform section (a tab in the bottom bar): waiting
// porches first, then every porch with its admins, Assign a Lead admin, Blocked attempts and Photos.
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { blockedAttempts, decidePorch, myPorches, waitingPorches, actAs } from "@/lib/porch/porch-join";
import { kindName } from "@/lib/porch/porch-kinds";
import { fileStorageStatus, moveFilesToBlob } from "@/lib/porch/file-move";
import { PlatformStorage } from "@/components/porch/storage-panel";
import { shown as featureShown } from "@/lib/porch/on-hold";
import { assignLeadAdmin, platformPorches } from "@/lib/porch/platform";

// Tells the Platform tab's badge to count again (after Approve or Decline).
import { PLATFORM_CHANGED } from "@/components/porch/platform-count";
const statusName = (status: string) =>
  status === "waiting" ? "Waiting for approval" : status === "approved" ? "Approved" : status === "declined" ? "Declined" : "Paused";

type Ready = Extract<Awaited<ReturnType<typeof waitingPorches>>, { ok: true }>;
type Waiting = Ready["porches"][number];

export function PorchApprovals() {
  const [porches, setPorches] = useState<Waiting[] | null>(null);
  const [changed, setChanged] = useState<Ready["changed"]>([]);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(0);
  const [round, setRound] = useState(0);

  const load = () =>
    waitingPorches()
      .then((result) => {
        if (!result.ok) setError(result.error);
        else {
          setPorches(result.porches);
          setChanged(result.changed);
        }
      })
      .catch(() => setError("Couldn't load the list."));
  useEffect(() => {
    void load();
  }, []);

  async function decide(porch: Waiting, approve: boolean) {
    setBusy(porch.id);
    const result = await decidePorch({ data: { id: porch.id, approve } }).catch(() => null);
    setBusy(0);
    if (!result?.ok) {
      setNote(result?.error ?? "That didn't go through.");
      return;
    }
    setNote(`${porch.name} ${approve ? "is approved" : "was declined"}.`);
    void load();
    setRound((n) => n + 1);
    window.dispatchEvent(new Event(PLATFORM_CHANGED));
  }

  return (
    <div className="pb ps">
      <div>
        <h1 className="pb-ttl" style={{ fontSize: 28 }}>Platform</h1>
        <p className="pb-quiet" style={{ margin: "4px 0 0", fontSize: 15 }}>
          Only you see this. New porches work privately until you approve them; only approved porches can post publicly.
        </p>
      </div>
      <h2 className="pb-ttl" style={{ fontSize: 20, margin: "4px 0 0" }}>
        Waiting for approval{porches && porches.length ? ` (${porches.length})` : ""}
      </h2>
      {error ? <p className="text-danger">{error}</p> : null}
      {note ? <p className="pb-quiet" role="status" style={{ margin: 0 }}>{note}</p> : null}
      {porches && porches.length === 0 ? (
        <div className="pb-card" style={{ padding: 16 }}>
          <p style={{ margin: 0, fontWeight: 700 }}>Nothing waiting</p>
          <p className="pb-quiet" style={{ margin: "4px 0 0", fontSize: 14 }}>New porches will show here.</p>
        </div>
      ) : null}
      {(porches ?? []).map((porch) => (
        <div key={porch.id} className="pb-card ofc-form">
          <div>
            <p className="ofc-name">{porch.name}</p>
            <p className="ofc-hint" style={{ whiteSpace: "normal" }}>
              {kindName(porch.kind)}
              {porch.ministryType ? ` · ${porch.ministryType}` : ""}
              {porch.place ? ` · ${porch.place}` : ""}
              {porch.starter ? ` · started by ${porch.starter}` : ""}
            </p>
            {porch.description ? (
              <p style={{ margin: "8px 0 0", fontSize: 15, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>
                <span className="ofc-lbl" style={{ display: "block", margin: "0 0 2px" }}>What it does</span>
                {porch.description}
              </p>
            ) : null}
            {porch.mainName ? (
              <p className="ofc-hint" style={{ whiteSpace: "normal" }}>Asks to be a branch of {porch.mainName} ({porch.mainName}'s Lead admin decides that)</p>
            ) : null}
          </div>
          <div className="ofc-admin">
            <button type="button" className="pb-btn" disabled={busy === porch.id} onClick={() => void decide(porch, true)}>
              Approve
            </button>
            <button type="button" className="pb-btn2" disabled={busy === porch.id} onClick={() => void decide(porch, false)}>
              Decline
            </button>
          </div>
        </div>
      ))}
      {changed.length && featureShown("ministryNotice") ? (
        <div className="pb-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 6 }}>
          <p style={{ margin: 0, fontWeight: 700 }}>Changed to Ministry on 26 November</p>
          <p className="pb-quiet" style={{ margin: 0, fontSize: 14 }}>
            Psalmist and Organisation porches are now ministries of the type "Other", named after their old type. Their admins stay; they have no members.
          </p>
          {changed.map((porch) => (
            <p key={porch.id} style={{ margin: 0, fontSize: 15 }}>
              <strong>{porch.name}</strong> <span className="pb-quiet">· was {porch.was} · now Ministry ({porch.typeName}) · {statusName(porch.status).toLowerCase()}</span>
            </p>
          ))}
        </div>
      ) : null}
      {porches ? <AllPorches round={round} onChange={() => setRound((n) => n + 1)} /> : null}
      {porches ? <BlockedAttempts /> : null}
      {porches ? <FileStorage /> : null}
      {porches ? <PlatformStorage /> : null}
      <Link to="/" search={{ room: "all" } as never} className="pb-link" style={{ alignSelf: "flex-start" }}>
        ← Back
      </Link>
    </div>
  );
}

type PorchRow = Extract<Awaited<ReturnType<typeof platformPorches>>, { ok: true }>["porches"][number];

/** 10 Dec 2026: every porch, its status and its admins. Porches with no admin stand out. */
function AllPorches({ round, onChange }: { round: number; onChange: () => void }) {
  const [list, setList] = useState<PorchRow[] | null>(null);
  useEffect(() => {
    platformPorches()
      .then((result) => setList(result.ok ? result.porches : []))
      .catch(() => setList([]));
  }, [round]);
  if (!list) return null;
  const live = list.filter((p) => p.status !== "declined");
  const noAdmin = live.filter((p) => p.admins === 0).length;
  return (
    <>
      <div className="pb-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
        <div>
          <p style={{ margin: 0, fontWeight: 700 }}>All porches ({live.length})</p>
          <p className="pb-quiet" style={{ margin: "2px 0 0", fontSize: 14 }}>
            {noAdmin ? `${noAdmin} with no admin: give ${noAdmin === 1 ? "it" : "each"} a Lead admin below.` : "Every porch has an admin."}
          </p>
        </div>
        {live.map((porch) => (
          <div key={porch.id} style={{ padding: "8px 0", borderTop: "1px solid var(--pb-line, #e6e2d6)", display: "flex", gap: 8, alignItems: "flex-start", justifyContent: "space-between" }}>
            <div style={{ minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{porch.name}</p>
              <p className="pb-quiet" style={{ margin: "2px 0 0", fontSize: 13 }}>
                {kindName(porch.kind)}
                {porch.country ? ` · ${porch.country}` : ""}
                {porch.kind === "church" ? ` · ${porch.members} ${porch.members === 1 ? "member" : "members"}` : ""}
              </p>
              <p style={{ margin: "2px 0 0", fontSize: 14, color: porch.admins ? undefined : "var(--pb-danger, #b3261e)", fontWeight: porch.admins ? 400 : 700 }}>
                {porch.admins === 0 ? "No admin" : porch.lead ? `Lead admin: ${porch.lead}` : `${porch.admins} admin${porch.admins === 1 ? "" : "s"}, no Lead admin`}
              </p>
            </div>
            <span className={`pb-tag ${porch.status === "approved" ? "is-green" : "is-quiet"}`}>{statusName(porch.status)}</span>
          </div>
        ))}
      </div>
      <AssignLead porches={live} onDone={onChange} />
    </>
  );
}

/** 10 Dec 2026: the owner makes someone a porch's Lead admin, by email or username. */
function AssignLead({ porches, onDone }: { porches: PorchRow[]; onDone: () => void }) {
  const [porchId, setPorchId] = useState(0);
  const [who, setWho] = useState("");
  const [note, setNote] = useState("");
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  async function assign() {
    setBusy(true);
    setNote("");
    const result = await assignLeadAdmin({ data: { porchId, who } }).catch(() => null);
    setBusy(false);
    if (!result?.ok) {
      setBad(true);
      setNote(result?.error ?? "That didn't go through. Check the connection and try again.");
      return;
    }
    setBad(false);
    setNote(`${result.name} is now the Lead admin of ${result.porch}.`);
    setWho("");
    onDone();
  }
  return (
    <div className="pb-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
      <div>
        <p style={{ margin: 0, fontWeight: 700 }}>Assign a Lead admin</p>
        <p className="pb-quiet" style={{ margin: "2px 0 0", fontSize: 14 }}>
          For a porch with no admin, or whose leader has changed. They need a Porchbook account with a confirmed email. Someone in another church can't lead a church until they leave it.
        </p>
      </div>
      <label className="ofc-lbl" htmlFor="assign-porch">Porch</label>
      <select id="assign-porch" className="ofc-input" value={porchId || ""} onChange={(e) => setPorchId(Number(e.target.value) || 0)} style={{ minHeight: 44 }}>
        <option value="">Choose a porch…</option>
        {porches.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.admins === 0 ? " (no admin)" : ""}
          </option>
        ))}
      </select>
      <label className="ofc-lbl" htmlFor="assign-who">Their email or username</label>
      <input id="assign-who" className="ofc-input" value={who} onChange={(e) => setWho(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="name@example.com or @username" style={{ minHeight: 44 }} />
      {note ? (
        <p role="status" style={{ margin: 0, fontSize: 15, color: bad ? "var(--pb-danger, #b3261e)" : undefined }}>
          {note}
        </p>
      ) : null}
      <button type="button" className="pb-btn" style={{ alignSelf: "flex-start" }} disabled={busy || !porchId || who.trim().length < 2} onClick={() => void assign()}>
        {busy ? "Assigning…" : "Make Lead admin"}
      </button>
    </div>
  );
}

/** Platform owner (8 Dec 2026): what people tried and were refused, the last 30 days. No emails. */
function BlockedAttempts() {
  const [list, setList] = useState<Extract<Awaited<ReturnType<typeof blockedAttempts>>, { ok: true }>["attempts"] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    blockedAttempts()
      .then((result) => setList(result.ok ? result.attempts : []))
      .catch(() => setList([]));
  }, []);
  if (!list) return null;
  const when = (at: string) => new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const shownList = open ? list : list.slice(0, 5);
  return (
    <div className="pb-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
      <div>
        <p style={{ margin: 0, fontWeight: 700 }}>Blocked attempts</p>
        <p className="pb-quiet" style={{ margin: "2px 0 0", fontSize: 14 }}>
          Things people tried that Porchbook refused, in the last 30 days. Nothing was changed.
        </p>
      </div>
      {list.length === 0 ? <p className="pb-quiet" style={{ margin: 0, fontSize: 15 }}>None.</p> : null}
      {shownList.map((item) => (
        <div key={item.id} className="pb-lite-row" style={{ display: "block", padding: "8px 0", borderTop: "1px solid var(--pb-line, #e6e2d6)" }}>
          <p style={{ margin: 0, fontSize: 15 }}>
            <strong>{item.who}</strong>
            {item.church ? <span className="pb-quiet"> · {item.church}</span> : null}
          </p>
          <p style={{ margin: "2px 0 0", fontSize: 15 }}>{item.detail}</p>
          <p className="pb-quiet" style={{ margin: "2px 0 0", fontSize: 13 }}>{when(item.at)}</p>
        </div>
      ))}
      {list.length > 5 ? (
        <button type="button" className="pb-btn2" style={{ alignSelf: "flex-start", minHeight: 44 }} onClick={() => setOpen((v) => !v)}>
          {open ? "Show fewer" : `Show all ${list.length}`}
        </button>
      ) : null}
    </div>
  );
}

/** Platform owner: where photos and uploads are kept, and a button to move the old ones to Blob. */
function FileStorage() {
  const [status, setStatus] = useState<Extract<Awaited<ReturnType<typeof fileStorageStatus>>, { ok: true }> | null>(null);
  const [note, setNote] = useState("");
  const [moving, setMoving] = useState(false);
  const load = () =>
    fileStorageStatus()
      .then((result) => (result.ok ? setStatus(result) : undefined))
      .catch(() => undefined);
  useEffect(() => {
    void load();
  }, []);
  if (!status) return null;
  const left = status.places.reduce((n, p) => n + p.inDatabase, 0);
  const inBlob = status.places.reduce((n, p) => n + p.inBlob, 0);

  async function moveAll() {
    setMoving(true);
    setNote("Moving…");
    let total = 0;
    for (let round = 0; round < 400; round += 1) {
      const result = await moveFilesToBlob().catch(() => null);
      if (!result?.ok) {
        setNote(result?.error ?? "That stopped part-way. Press the button again to carry on.");
        break;
      }
      total += result.moved;
      setNote(`Moved ${total}. ${result.left} left…`);
      if (result.left === 0 || result.moved === 0) {
        setNote(result.left === 0 ? `Done: moved ${total}. Everything is in Blob storage now.` : `Moved ${total}. ${result.left} couldn't be moved.`);
        break;
      }
    }
    setMoving(false);
    void load();
  }

  return (
    <div className="pb-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 6 }}>
      <p style={{ margin: 0, fontWeight: 700 }}>Photos and uploads</p>
      <p className="pb-quiet" style={{ margin: 0, fontSize: 14 }}>
        {status.connected
          ? `${inBlob} in Blob storage · ${left} still in the database.`
          : `Blob storage isn't connected here, so files stay in the database (${left}).`}
      </p>
      {status.places
        .filter((p) => p.inDatabase || p.inBlob)
        .map((p) => (
          <p key={p.name} className="pb-quiet" style={{ margin: 0, fontSize: 13 }}>
            {p.name}: {p.inBlob} in Blob · {p.inDatabase} in the database
          </p>
        ))}
      {note ? <p role="status" style={{ margin: 0, fontSize: 14 }}>{note}</p> : null}
      {status.connected && left > 0 ? (
        <button type="button" className="pb-btn" style={{ alignSelf: "flex-start" }} disabled={moving} onClick={() => void moveAll()}>
          {moving ? "Moving…" : `Move ${left} to Blob storage`}
        </button>
      ) : null}
    </div>
  );
}

/** Your account → Your porches: the porches you run, and where each stands. */
export function YourPorches() {
  const [porches, setPorches] = useState<Awaited<ReturnType<typeof myPorches>>>([]);
  useEffect(() => {
    myPorches()
      .then(setPorches)
      .catch(() => undefined);
  }, []);
  if (!porches.length) return null;
  return (
    <section className="pb">
      <h2 className="pb-ttl" style={{ fontSize: 20, margin: "8px 4px 8px" }}>Your porches</h2>
      <div className="pb-card ofc-list" style={{ marginTop: 0 }}>
        {porches.map((porch) => (
          <div key={porch.id} className="ofc-row">
            <span className="ofc-words">
              <span className="ofc-name" style={{ fontSize: 15 }}>{porch.name}</span>
              <span className="ofc-hint" style={{ whiteSpace: "normal" }}>{kindName(porch.kind)} · you're an admin</span>
            </span>
            <span className={`pb-tag ${porch.status === "approved" ? "is-green" : "is-quiet"}`}>{statusName(porch.status)}</span>
            {/* 9 Dec 2026 (UX walkthrough): open each porch you run from here. */}
            {porch.kind === "church" ? (
              <Link to="/manage" className="pb-btn2 ofc-open">Manage</Link>
            ) : (
              <button
                type="button"
                className="pb-btn2 ofc-open"
                onClick={() => void actAs({ data: { porchId: porch.id } }).then((result) => result?.ok && window.location.replace("/manage"))}
              >
                Open
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
