// 12 Dec 2026 (JT): storage allowance per church (church-storage.ts).
// ChurchStorage: Manage → Settings → Storage. PlatformStorage: the owner's Platform page.
import { loadProblem } from "@/lib/auth/connection";
import { useEffect, useState } from "react";
import { churchStorage, deleteChurchFile, platformStorage, setChurchAllowance } from "@/lib/porch/church-storage";

const MB = 1024 * 1024;
/** "12.3 MB" (one decimal under 100 MB). */
export function mb(bytes: number) {
  const value = bytes / MB;
  if (value >= 100) return `${Math.round(value)} MB`;
  return `${(Math.ceil(value * 10) / 10).toFixed(1).replace(/\.0$/, "")} MB`;
}

type Church = Extract<Awaited<ReturnType<typeof churchStorage>>, { ok: true }>;

export function ChurchStorage() {
  const [info, setInfo] = useState<Church | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState("");
  const [busy, setBusy] = useState("");
  const load = () =>
    churchStorage()
      .then((result) => (result.ok ? setInfo(result) : setError(result.error)))
      .catch(() => setError(loadProblem("the storage")));
  useEffect(() => {
    void load();
  }, []);

  async function remove(file: Church["files"][number]) {
    const id = `${file.kind}:${file.key}`;
    setAsking("");
    setBusy(id);
    const result = await deleteChurchFile({ data: { kind: file.kind, key: file.key } }).catch(() => null);
    setBusy("");
    if (!result?.ok) return setNote(result?.error ?? "That didn't go through.");
    setNote(`Deleted: ${file.label} (${mb(file.bytes)}).`);
    void load();
  }

  if (error) return <p className="text-danger mg-pad">{error}</p>;
  if (!info) return <p className="pb-quiet mg-pad">Loading…</p>;
  const share = info.allowance ? info.used / info.allowance : 0;
  return (
    <div className="pb-card mg-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={{ margin: 0, fontWeight: 700, fontSize: 17 }}>
        Storage used: {mb(info.used)} of {mb(info.allowance)}
      </p>
      <span className={`st-bar${share >= 0.8 ? " is-warn" : ""}`} aria-hidden="true">
        <span style={{ width: `${Math.min(100, Math.round(share * 100))}%` }} />
      </span>
      <p className="pb-quiet mg-small" style={{ margin: 0 }}>
        Books, prayer music, photos, flyers and office PDFs your church has uploaded. When it&apos;s full, new uploads are refused until you delete something.
        {share >= 0.8 ? " It's nearly full." : ""}
      </p>
      {note ? (
        <p role="status" className="mg-small" style={{ margin: 0 }}>
          {note}
        </p>
      ) : null}
      {info.files.length ? (
        <div>
          <p style={{ margin: "4px 0", fontWeight: 700 }}>Biggest files{info.count > info.files.length ? ` (the ${info.files.length} biggest of ${info.count})` : ""}</p>
          {info.files.map((file) => {
            const id = `${file.kind}:${file.key}`;
            return (
              <div key={id} className="st-file">
                <span>
                  <span style={{ display: "block", fontSize: 15 }}>{file.label}</span>
                  <small className="pb-quiet">{mb(file.bytes)}</small>
                  {asking === id ? (
                    <span role="alert" style={{ display: "block", fontSize: 14, marginTop: 4 }}>
                      Delete this file for everyone? This can&apos;t be undone.{" "}
                      <button type="button" className="pb-btn mbk-key is-danger-fill" onClick={() => void remove(file)}>
                        Yes, delete
                      </button>{" "}
                      <button type="button" className="pb-btn2 mbk-key" onClick={() => setAsking("")}>
                        Keep it
                      </button>
                    </span>
                  ) : null}
                </span>
                {asking === id ? null : (
                  <button type="button" className="pb-btn2 mbk-key is-danger" disabled={busy === id} aria-label={`Delete ${file.label}`} onClick={() => setAsking(id)}>
                    {busy === id ? "Deleting…" : "Delete"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="pb-quiet mg-small" style={{ margin: 0 }}>
          No uploaded files yet.
        </p>
      )}
    </div>
  );
}

type Platform = Extract<Awaited<ReturnType<typeof platformStorage>>, { ok: true }>;

export function PlatformStorage() {
  const [info, setInfo] = useState<Platform | null>(null);
  const [porchId, setPorchId] = useState(0);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const load = () =>
    platformStorage()
      .then((result) => (result.ok ? setInfo(result) : undefined))
      .catch(() => undefined);
  useEffect(() => {
    void load();
  }, []);
  if (!info) return null;
  const share = info.total / info.limit;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const result = await setChurchAllowance({ data: { porchId, mb: Number(amount) } }).catch(() => null);
    if (!result?.ok) return setNote(result?.error ?? "That didn't go through.");
    setNote(`Saved: ${info?.churches.find((c) => c.id === porchId)?.name ?? "the church"} now has ${amount} MB.`);
    setAmount("");
    void load();
  }

  return (
    <div className="pb-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
      <p style={{ margin: 0, fontWeight: 700 }}>Storage</p>
      <p style={{ margin: 0, fontSize: 16 }}>
        {mb(info.total)} of 1 GB (free plan){info.files != null ? ` · ${info.files} files` : ""}
      </p>
      <span className={`st-bar${share >= 0.8 ? " is-warn" : ""}`} aria-hidden="true">
        <span style={{ width: `${Math.min(100, Math.round(share * 100))}%` }} />
      </span>
      {share >= 0.8 ? (
        <p role="alert" style={{ margin: 0, fontWeight: 700, color: "var(--pb-danger, #b3261e)" }}>
          Warning: Blob storage is {Math.round(share * 100)}% full. When it reaches 1 GB, uploads stop working for every church.
        </p>
      ) : null}
      {!info.connected ? <p className="pb-quiet" style={{ margin: 0, fontSize: 13 }}>Blob storage isn&apos;t connected here: this counts the churches&apos; own files.</p> : null}
      {info.churches.map((church) => (
        <p key={church.id} className="pb-quiet" style={{ margin: 0, fontSize: 14 }}>
          {church.name}: {mb(church.used)} of {mb(church.allowance)}
        </p>
      ))}
      <form onSubmit={(event) => void save(event)} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-end" }}>
        <label className="ofc-lbl" style={{ flex: "1 1 180px" }}>
          Church
          <select className="ofc-input" value={porchId} onChange={(event) => setPorchId(Number(event.target.value))}>
            <option value={0}>Choose a church</option>
            {info.churches.map((church) => (
              <option key={church.id} value={church.id}>
                {church.name}
              </option>
            ))}
          </select>
        </label>
        <label className="ofc-lbl" style={{ flex: "0 1 140px" }}>
          Allowance (MB)
          <input className="ofc-input" inputMode="numeric" value={amount} placeholder="150" onChange={(event) => setAmount(event.target.value.replace(/\D/g, "").slice(0, 4))} />
        </label>
        <button type="submit" className="pb-btn" disabled={!porchId || !amount}>
          Set allowance
        </button>
      </form>
      {note ? (
        <p role="status" style={{ margin: 0, fontSize: 14 }}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
