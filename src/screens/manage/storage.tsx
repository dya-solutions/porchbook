// R6 (18 Dec 2026): storage, written fresh. ChurchStorage (Manage → Settings → Storage): how much of
// the church's allowance is used and its biggest files, each deletable (asks first). PlatformStorage
// (the owner's Platform page): the whole store, each church's use, and setting a church's allowance.

import { useState, type FormEvent } from "react";
import { refreshData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { churchStorage, deleteChurchFile, platformStorage, setChurchAllowance } from "@/lib/porch/church-storage";
import { act } from "@/ui/act";
import { CardShapes, EmptyNote, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";

const MB = 1024 * 1024;
/** "12.3 MB" (one decimal under 100 MB). */
export function mb(bytes: number) {
  const value = bytes / MB;
  if (value >= 100) return `${Math.round(value)} MB`;
  return `${(Math.ceil(value * 10) / 10).toFixed(1).replace(/\.0$/, "")} MB`;
}

function Bar({ share }: { share: number }) {
  return (
    <span className={`mg-bar${share >= 0.8 ? " is-warn" : ""}`} aria-hidden="true">
      <i style={{ width: `${Math.min(100, Math.round(share * 100))}%` }} />
    </span>
  );
}

type Church = Extract<Awaited<ReturnType<typeof churchStorage>>, { ok: true }>;

export function ChurchStorage() {
  const me = useMe();
  const storage = useData(me.id ? `manage:storage:${me.id}` : null, () => churchStorage(), { what: "the storage" });
  const [asking, setAsking] = useState("");
  const [busy, setBusy] = useState("");
  const [said, setSaid] = useState({ text: "", bad: false });

  async function remove(file: Church["files"][number]) {
    const id = `${file.kind}:${file.key}`;
    setAsking("");
    setBusy(id);
    setSaid({ text: "", bad: false });
    const result = await act("manage:delete-file", () => deleteChurchFile({ data: { kind: file.kind, key: file.key } }), "That didn't delete. Try again.");
    setBusy("");
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setSaid({ text: `Deleted: ${file.label} (${mb(file.bytes)}).`, bad: false });
    void refreshData("manage:storage");
  }

  return (
    <Loaded state={storage} shapes={<CardShapes count={2} label="Opening the storage" />}>
      {(info) => {
        if (!info.ok) return <EmptyNote title="Storage can't open">{info.error}</EmptyNote>;
        const share = info.allowance ? info.used / info.allowance : 0;
        return (
          <div className="ui-card pp-card">
            <p className="pp-row-name">
              Storage used: {mb(info.used)} of {mb(info.allowance)}
            </p>
            <Bar share={share} />
            <p className="pp-hint">
              Books, prayer music, photos, flyers and office documents your church has uploaded. When it&apos;s full, new uploads are refused until you delete something.
              {share >= 0.8 ? " It's nearly full." : ""}
            </p>
            <Said text={said.text} bad={said.bad} />
            {info.files.length ? (
              <>
                <span className="ui-label">Biggest files{info.count > info.files.length ? ` (the ${info.files.length} biggest of ${info.count})` : ""}</span>
                <ul className="pp-list">
                  {info.files.map((file) => {
                    const id = `${file.kind}:${file.key}`;
                    return (
                      <li key={id} className="pp-row mg-file">
                        <span className="pp-row-words">
                          <span className="pp-row-name">{file.label}</span>
                          <span className="pp-row-sub">{mb(file.bytes)}</span>
                          {asking === id ? (
                            <span className="of-confirm" role="alert">
                              Delete this file for everyone? This can&apos;t be undone.
                              <span className="tr-actions">
                                <button type="button" className="ui-btn is-danger" onClick={() => void remove(file)}>
                                  Yes, delete
                                </button>
                                <button type="button" className="ui-btn is-quiet" onClick={() => setAsking("")}>
                                  Keep it
                                </button>
                              </span>
                            </span>
                          ) : null}
                        </span>
                        {asking === id ? null : (
                          <button type="button" className="ui-btn is-quiet pp-small" disabled={busy === id} aria-label={`Delete ${file.label}`} onClick={() => setAsking(id)}>
                            {busy === id ? "Deleting…" : "Delete"}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <p className="pp-hint">No uploaded files yet.</p>
            )}
          </div>
        );
      }}
    </Loaded>
  );
}

export function PlatformStorage() {
  const me = useMe();
  const storage = useData(me.id ? `platform:storage:${me.id}` : null, () => platformStorage(), { what: "the storage" });
  const [porchId, setPorchId] = useState(0);
  const [amount, setAmount] = useState("");
  const [said, setSaid] = useState({ text: "", bad: false });
  return (
    <Loaded state={storage} shapes={<CardShapes count={1} label="Opening the storage" />}>
      {(info) => {
        if (!info.ok) return null;
        const share = info.total / info.limit;
        // 24 Dec 2026: Cloudflare R2 (10 GB free, no download limit) or Vercel Blob (1 GB free).
        const r2 = info.store === "r2";
        const limitWords = r2 ? "10 GB (Cloudflare R2 free plan)" : "1 GB (Vercel Blob free plan)";
        async function save(event: FormEvent) {
          event.preventDefault();
          setSaid({ text: "", bad: false });
          const result = await act("platform:allowance", () => setChurchAllowance({ data: { porchId, mb: Number(amount) } }), "That didn't save. Try again.");
          if (!result.ok) return setSaid({ text: result.error, bad: true });
          setSaid({ text: `Saved: ${info.ok ? info.churches.find((c) => c.id === porchId)?.name ?? "the church" : "the church"} now has ${amount} MB.`, bad: false });
          setAmount("");
          void refreshData("platform:storage");
        }
        return (
          <div className="ui-card pp-card">
            <p className="pp-row-name">Storage</p>
            <p className="pp-words">
              {mb(info.total)} of {limitWords}
              {info.files != null ? ` · ${info.files} files` : ""}
            </p>
            <Bar share={share} />
            {share >= 0.8 ? (
              <p className="ui-said is-bad" role="alert">
                {r2
                  ? `Warning: R2 storage is ${Math.round(share * 100)}% of the free 10 GB. Past it, Cloudflare charges about $0.015 a GB a month; nothing stops.`
                  : `Warning: Blob storage is ${Math.round(share * 100)}% full. When it reaches 1 GB, uploads stop working for every church.`}
              </p>
            ) : null}
            {!info.connected ? <p className="pp-hint">File storage isn&apos;t connected here: this counts the churches&apos; own files.</p> : null}
            <ul className="pp-list">
              {info.churches.map((church) => (
                <li key={church.id} className="pp-row">
                  <span className="pp-row-words">
                    <span className="pp-row-name">{church.name}</span>
                    <span className="pp-row-sub">
                      {mb(church.used)} of {mb(church.allowance)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <form className="mg-allowance" onSubmit={(event) => void save(event)}>
              <label className="pp-field">
                <span className="ui-label">Church</span>
                <select className="ui-field" value={porchId} onChange={(event) => setPorchId(Number(event.target.value))}>
                  <option value={0}>Choose a church</option>
                  {info.churches.map((church) => (
                    <option key={church.id} value={church.id}>
                      {church.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="pp-field">
                <span className="ui-label">Allowance (MB)</span>
                <input className="ui-field" inputMode="numeric" value={amount} placeholder="150" onChange={(event) => setAmount(event.target.value.replace(/\D/g, "").slice(0, 4))} />
              </label>
              <button type="submit" className="ui-btn" disabled={!porchId || !amount}>
                Set allowance
              </button>
            </form>
            <Said text={said.text} bad={said.bad} />
          </div>
        );
      }}
    </Loaded>
  );
}
