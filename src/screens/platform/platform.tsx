// R6 (18 Dec 2026): Platform, the owner's page, written fresh: porches waiting for approval (Approve /
// Decline), every porch with its admins (porches with no admin stand out), Assign a Lead admin,
// Blocked attempts (the last 30 days, no emails), where photos and uploads are kept, and storage.

import { useState } from "react";
import { refreshData } from "@/lib/data/store";
import { useData } from "@/lib/data/use-data";
import { blockedAttempts, decidePorch, waitingPorches } from "@/lib/porch/porch-join";
import { kindName } from "@/lib/porch/porch-kinds";
import { checkR2Sample, copyBlobToR2, fileStorageStatus, moveFilesToBlob, r2CopyStatus, r2UploadTest } from "@/lib/porch/file-move";
import { assignLeadAdmin, platformPorches } from "@/lib/porch/platform";
import { callsChoice, chooseCalls } from "@/lib/calls/choice-api";
import { setEveryonesCalls } from "@/lib/calls/choice";
import { shown } from "@/lib/porch/on-hold";
import { act } from "@/ui/act";
import { CardShapes, Chip, EmptyNote, Loaded, Said } from "@/ui/parts";
import { useMe } from "@/screens/porch/porch-data";
import { PlatformStorage } from "@/screens/manage/storage";
import { BlockedCommenters, CommentReports } from "@/screens/manage/comment-reports";

const statusName = (status: string) => (status === "waiting" ? "Waiting for approval" : status === "approved" ? "Approved" : status === "declined" ? "Declined" : "Paused");

type Waiting = Extract<Awaited<ReturnType<typeof waitingPorches>>, { ok: true }>["porches"][number];
type PorchRow = Extract<Awaited<ReturnType<typeof platformPorches>>, { ok: true }>["porches"][number];

export function PlatformScreen() {
  const me = useMe();
  const waiting = useData(me.id ? `platform:waiting:${me.id}` : null, () => waitingPorches(), { live: 120_000, liveHidden: 0, what: "the porches waiting" });
  const [busy, setBusy] = useState(0);
  const [said, setSaid] = useState({ text: "", bad: false });

  async function decide(porch: Waiting, approve: boolean) {
    setBusy(porch.id);
    setSaid({ text: "", bad: false });
    const result = await act("platform:decide", () => decidePorch({ data: { id: porch.id, approve } }), "That didn't go through. Try again.");
    setBusy(0);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setSaid({ text: `${porch.name} ${approve ? "is approved" : "was declined"}.`, bad: false });
    void refreshData("platform:");
  }

  return (
    <div className="pp-column pf-page">
      <h1 className="pp-h1">Platform</h1>
      <Loaded state={waiting} shapes={<CardShapes count={3} label="Opening the Platform" />}>
        {(data) =>
          !data.ok ? (
            <EmptyNote title="The Platform is for Porchbook's owners">{data.error}</EmptyNote>
          ) : (
            <>
              <p className="pp-lead">Only you see this. New porches work privately until you approve them; only approved porches can post publicly.</p>
              <h2 className="pp-h2">Waiting for approval{data.porches.length ? ` (${data.porches.length})` : ""}</h2>
              <Said text={said.text} bad={said.bad} />
              {data.porches.length ? (
                data.porches.map((porch) => (
                  <div key={porch.id} className="ui-card pp-card">
                    <span className="pp-row-words">
                      <span className="pp-row-name">{porch.name}</span>
                      <span className="pp-row-sub">
                        {kindName(porch.kind)}
                        {porch.ministryType ? ` · ${porch.ministryType}` : ""}
                        {porch.place ? ` · ${porch.place}` : ""}
                        {porch.starter ? ` · started by ${porch.starter}` : ""}
                      </span>
                    </span>
                    {porch.description ? (
                      <p className="pp-words pf-about">
                        <span className="ui-label">What it does</span>
                        {porch.description}
                      </p>
                    ) : null}
                    {porch.mainName ? <p className="pp-hint">Asks to be a branch of {porch.mainName} ({porch.mainName}&apos;s Lead admin decides that)</p> : null}
                    <span className="tr-actions">
                      <button type="button" className="ui-btn" disabled={busy === porch.id} onClick={() => void decide(porch, true)}>
                        Approve
                      </button>
                      <button type="button" className="ui-btn is-quiet" disabled={busy === porch.id} onClick={() => void decide(porch, false)}>
                        Decline
                      </button>
                    </span>
                  </div>
                ))
              ) : (
                <EmptyNote title="Nothing waiting">New porches will show here.</EmptyNote>
              )}
              <AllPorches />
              <h2 className="pp-h2">Public comments</h2>
              <CommentReports scope="platform" filter="new" />
              <BlockedCommenters />
              <BlockedAttempts />
              {shown("calls") ? <CallsSwitch /> : null}
              <FileStorage />
              <CopyToR2 />
              <PlatformStorage />
            </>
          )
        }
      </Loaded>
    </div>
  );
}

/** Every porch, its status and its admins. Porches with no admin stand out. */
function AllPorches() {
  const me = useMe();
  const porches = useData(me.id ? `platform:porches:${me.id}` : null, () => platformPorches(), { what: "every porch" });
  return (
    <Loaded state={porches} shapes={<CardShapes count={2} label="Opening every porch" />}>
      {(data) => {
        if (!data.ok) return null;
        const live = data.porches.filter((p) => p.status !== "declined");
        const noAdmin = live.filter((p) => p.admins === 0).length;
        return (
          <>
            <div className="ui-card pp-card">
              <span className="pp-row-words">
                <span className="pp-row-name">All porches ({live.length})</span>
                <span className="pp-row-sub">{noAdmin ? `${noAdmin} with no admin: give ${noAdmin === 1 ? "it" : "each"} a Lead admin below.` : "Every porch has an admin."}</span>
              </span>
              <ul className="pp-list">
                {live.map((porch) => (
                  <li key={porch.id} className="pp-row pf-porch">
                    <span className="pp-row-words">
                      <span className="pp-row-name">{porch.name}</span>
                      <span className="pp-row-sub">
                        {kindName(porch.kind)}
                        {porch.country ? ` · ${porch.country}` : ""}
                        {porch.kind === "church" ? ` · ${porch.members} ${porch.members === 1 ? "member" : "members"}` : ""}
                      </span>
                      <span className={porch.admins ? "pp-row-sub" : "pf-no-admin"}>{porch.admins === 0 ? "No admin" : porch.lead ? `Lead admin: ${porch.lead}` : `${porch.admins} admin${porch.admins === 1 ? "" : "s"}, no Lead admin`}</span>
                    </span>
                    <span className={`of-tag${porch.status === "approved" ? " is-done" : ""}`}>{statusName(porch.status)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <AssignLead porches={live} />
          </>
        );
      }}
    </Loaded>
  );
}

/** The owner makes someone a porch's Lead admin, by email or username. */
function AssignLead({ porches }: { porches: PorchRow[] }) {
  const [porchId, setPorchId] = useState(0);
  const [who, setWho] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });
  async function assign() {
    setBusy(true);
    setSaid({ text: "", bad: false });
    const result = await act("platform:assign-lead", () => assignLeadAdmin({ data: { porchId, who } }), "That didn't go through. Check the connection and try again.");
    setBusy(false);
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setSaid({ text: `${result.name} is now the Lead admin of ${result.porch}.`, bad: false });
    setWho("");
    void refreshData("platform:");
  }
  return (
    <div className="ui-card pp-card pp-form">
      <span className="pp-row-words">
        <span className="pp-row-name">Assign a Lead admin</span>
        <span className="pp-row-sub">For a porch with no admin, or whose leader has changed. They need a Porchbook account with a confirmed email. Someone in another church can&apos;t lead a church until they leave it.</span>
      </span>
      <label className="pp-field">
        <span className="ui-label">Porch</span>
        <select className="ui-field" value={porchId || ""} onChange={(e) => setPorchId(Number(e.target.value) || 0)}>
          <option value="">Choose a porch…</option>
          {porches.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.admins === 0 ? " (no admin)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="pp-field">
        <span className="ui-label">Their email or username</span>
        <input className="ui-field" value={who} onChange={(e) => setWho(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="name@example.com or @username" />
      </label>
      <Said text={said.text} bad={said.bad} />
      <button type="button" className="ui-btn of-start" disabled={busy || !porchId || who.trim().length < 2} onClick={() => void assign()}>
        {busy ? "Assigning…" : "Make Lead admin"}
      </button>
    </div>
  );
}

/** What people tried and were refused, the last 30 days. No emails. */
function BlockedAttempts() {
  const me = useMe();
  const attempts = useData(me.id ? `platform:blocked:${me.id}` : null, () => blockedAttempts(), { what: "the blocked attempts" });
  const [open, setOpen] = useState(false);
  const when = (at: string) => new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <Loaded state={attempts} shapes={<CardShapes count={1} label="Opening the blocked attempts" />}>
      {(data) => {
        const list = data.ok ? data.attempts : [];
        const shown = open ? list : list.slice(0, 5);
        return (
          <div className="ui-card pp-card">
            <span className="pp-row-words">
              <span className="pp-row-name">Blocked attempts</span>
              <span className="pp-row-sub">Things people tried that Porchbook refused, in the last 30 days. Nothing was changed.</span>
            </span>
            {list.length ? (
              <ul className="pp-list">
                {shown.map((item) => (
                  <li key={item.id} className="pp-row">
                    <span className="pp-row-words">
                      <span className="pp-row-name">
                        {item.who}
                        {item.church ? <span className="pp-you"> · {item.church}</span> : null}
                      </span>
                      <span className="pp-words">{item.detail}</span>
                      <span className="pp-row-sub">{when(item.at)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="pp-hint">None.</p>
            )}
            {list.length > 5 ? (
              <button type="button" className="ui-btn is-quiet of-start" onClick={() => setOpen((v) => !v)}>
                {open ? "Show fewer" : `Show all ${list.length}`}
              </button>
            ) : null}
          </div>
        );
      }}
    </Loaded>
  );
}

/**
 * R7: which calls everyone uses. "Usual calls" until the new calls are proven on real phones; if a real
 * call fails on the new calls, switch back here (every open Porchbook follows within about a minute).
 */
function CallsSwitch() {
  const me = useMe();
  const choice = useData(me.id ? `platform:calls:${me.id}` : null, () => callsChoice(), { what: "which calls are in use" });
  const [said, setSaid] = useState({ text: "", bad: false });
  async function pick(engine: "current" | "new") {
    setSaid({ text: "", bad: false });
    const result = await act("platform:calls", () => chooseCalls({ data: { engine } }), "Couldn't change the calls just now. Try again.");
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setEveryonesCalls(result.engine);
    setSaid({ text: result.engine === "new" ? "Everyone uses the new calls now." : "Everyone uses the usual calls now.", bad: false });
    void refreshData("platform:calls");
  }
  return (
    <Loaded state={choice} shapes={<CardShapes count={1} label="Opening which calls are in use" />}>
      {(data) =>
        !data.ok ? null : (
          <div className="ui-card pp-card">
            <span className="pp-row-name">Calls</span>
            <p className="pp-words">
              The usual calls are the ones in use since December. The new calls are R7&apos;s rebuild, being tested. Both can call each other. If a real call fails on the new calls, choose Usual calls here.
            </p>
            <span className="tr-chips" role="group" aria-label="Calls for everyone">
              <Chip on={data.engine === "current"} onClick={() => void pick("current")}>
                Usual calls
              </Chip>
              <Chip on={data.engine === "new"} onClick={() => void pick("new")}>
                New calls
              </Chip>
            </span>
            <p className="pp-hint">To try the new calls on one phone only, open porchbook&apos;s address with /calls?try=new on that phone (and /calls?try=everyone to follow this switch again).</p>
            <Said text={said.text} bad={said.bad} />
          </div>
        )
      }
    </Loaded>
  );
}

const mbOf = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/**
 * 24 Dec 2026 (JT): Blob and Cloudflare R2 side by side, and the copy from Blob to R2 (after a yes).
 * Which store is in use is one Vercel setting (PORCH_FILES=r2); nothing here deletes from Blob.
 */
function CopyToR2() {
  const me = useMe();
  const status = useData(me.id ? `platform:r2:${me.id}` : null, () => r2CopyStatus(), { what: "Blob and R2" });
  const [step, setStep] = useState<"" | "ask" | "copying" | "checking">("");
  const [said, setSaid] = useState({ text: "", bad: false });

  async function copyAll() {
    setStep("copying");
    setSaid({ text: "Copying…", bad: false });
    let total = 0;
    const failed: string[] = [];
    for (let round = 0; round < 500; round += 1) {
      const result = await act("platform:copy-r2", () => copyBlobToR2(), "That stopped part-way. Press Copy again to carry on (copied files are skipped).");
      if (!result.ok) {
        setSaid({ text: result.error, bad: true });
        break;
      }
      total += result.copied;
      failed.push(...result.failed);
      setSaid({ text: `Copied ${total}. ${result.left} left…`, bad: false });
      if (result.left === 0 || result.copied === 0) {
        setSaid(
          failed.length || result.left
            ? { text: `Copied ${total}. ${result.left} couldn't be copied (they stay in Blob, nothing is lost). Press Copy again later.`, bad: true }
            : { text: `Done: copied ${total}. Blob still has every file.`, bad: false },
        );
        break;
      }
    }
    setStep("");
    void refreshData("platform:r2");
  }

  async function testUpload() {
    setStep("checking");
    setSaid({ text: "Sending a small test file from this browser to R2…", bad: false });
    const start = await act("platform:r2-test", () => r2UploadTest({ data: { step: "start" } }), "The test didn't start. Try again.");
    const target = start.ok && "target" in start ? start.target : undefined;
    if (!start.ok || !target || !("path" in start) || !start.path) {
      setStep("");
      return setSaid({ text: start.ok ? "The test didn't start. Try again." : start.error, bad: true });
    }
    const sent = await fetch(target.url, { method: "PUT", headers: target.headers, body: "Porchbook upload test" }).then((response) => response.status).catch(() => 0);
    const done = await act("platform:r2-test", () => r2UploadTest({ data: { step: "done", path: start.path } }), "The test didn't finish. Try again.");
    setStep("");
    if (sent >= 200 && sent < 300 && done.ok) return setSaid({ text: "Upload test passed: a phone can send files straight to R2. (The test file was removed.)", bad: false });
    setSaid({
      text: sent === 0 ? "The browser couldn't send to R2: the bucket's CORS rule is missing or wrong (R2-SETUP.md step 4)." : `R2 refused the test file (${sent}). Check the access key's permission (R2-SETUP.md step 3).`,
      bad: true,
    });
  }

  async function checkSample() {
    setStep("checking");
    const result = await act("platform:check-r2", () => checkR2Sample(), "The check didn't run. Try again.");
    setStep("");
    if (!result.ok) return setSaid({ text: result.error, bad: true });
    setSaid(
      result.different.length
        ? { text: `${result.same} of ${result.checked} match. Different or missing in R2: ${result.different.join(", ")}`, bad: true }
        : { text: `Checked ${result.checked} files byte for byte: all the same in Blob and R2.`, bad: false },
    );
  }

  return (
    <Loaded state={status} shapes={<CardShapes count={1} label="Counting the files in Blob and R2" />}>
      {(data) => {
        if (!data.ok) return <p className="ui-said is-bad">{data.error}</p>;
        const using = data.mode === "r2" ? "Cloudflare R2" : data.mode === "blob" ? "Vercel Blob" : "no file storage (a test computer)";
        return (
          <div className="ui-card pp-card">
            <span className="pp-row-name">Cloudflare R2</span>
            <p className="pp-words">Files are kept in {using} now.</p>
            {data.wantsR2 && data.mode !== "r2" ? <p className="ui-said is-bad">PORCH_FILES is r2, but an R2 setting is missing, so Porchbook stays on Blob.</p> : null}
            {!data.ready ? (
              <p className="pp-hint">{data.r2 ? "Blob isn't connected here, so there's nothing to copy." : "R2 isn't connected yet. Add the four R2 settings in Vercel (R2-SETUP.md), then update."}</p>
            ) : (
              <>
                <p className="pp-hint">
                  Blob: {data.blobFiles} files, {mbOf(data.blobBytes)} · R2: {data.r2Files} files, {mbOf(data.r2Bytes)}
                </p>
                <p className="pp-hint">{data.toCopy ? `Still to copy to R2: ${data.toCopy} files, ${mbOf(data.toCopyBytes)}.` : "Every Blob file is in R2."}</p>
                {step === "ask" ? (
                  <div className="po-confirm">
                    <p>
                      Copy {data.toCopy} files ({mbOf(data.toCopyBytes)}) from Blob to R2? Each keeps its place, so nothing in the database changes. Nothing is deleted from Blob.
                    </p>
                    <div className="ui-row-start">
                      <button type="button" className="ui-btn" onClick={() => void copyAll()}>
                        Yes, copy
                      </button>
                      <button type="button" className="ui-btn is-quiet" onClick={() => setStep("")}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="ui-row-start">
                    {data.toCopy ? (
                      <button type="button" className="ui-btn" disabled={step !== ""} onClick={() => setStep("ask")}>
                        {step === "copying" ? "Copying…" : `Copy ${data.toCopy} files to R2`}
                      </button>
                    ) : null}
                    {data.r2Files ? (
                      <button type="button" className="ui-btn is-quiet" disabled={step !== ""} onClick={() => void checkSample()}>
                        {step === "checking" ? "Checking…" : "Check 5 files"}
                      </button>
                    ) : null}
                    <button type="button" className="ui-btn is-quiet" disabled={step !== ""} onClick={() => void testUpload()}>
                      Test an upload
                    </button>
                    <button type="button" className="ui-btn is-quiet" disabled={step !== ""} onClick={() => void refreshData("platform:r2")}>
                      Count again
                    </button>
                  </div>
                )}
              </>
            )}
            <Said text={said.text} bad={said.bad} />
          </div>
        );
      }}
    </Loaded>
  );
}

/** Where photos and uploads are kept, and a button to move the old ones to Blob storage. */
function FileStorage() {
  const me = useMe();
  const status = useData(me.id ? `platform:files:${me.id}` : null, () => fileStorageStatus(), { what: "where files are kept" });
  const [moving, setMoving] = useState(false);
  const [said, setSaid] = useState({ text: "", bad: false });

  async function moveAll() {
    setMoving(true);
    setSaid({ text: "Moving…", bad: false });
    let total = 0;
    for (let round = 0; round < 400; round += 1) {
      const result = await act("platform:move-files", () => moveFilesToBlob(), "That stopped part-way. Press the button again to carry on.");
      if (!result.ok) {
        setSaid({ text: result.error, bad: true });
        break;
      }
      total += result.moved;
      setSaid({ text: `Moved ${total}. ${result.left} left…`, bad: false });
      if (result.left === 0 || result.moved === 0) {
        setSaid({ text: result.left === 0 ? `Done: moved ${total}. Everything is in Blob storage now.` : `Moved ${total}. ${result.left} couldn't be moved.`, bad: result.left !== 0 });
        break;
      }
    }
    setMoving(false);
    void refreshData("platform:files");
  }

  return (
    <Loaded state={status} shapes={<CardShapes count={1} label="Opening where files are kept" />}>
      {(data) => {
        if (!data.ok) return null;
        const left = data.places.reduce((n, p) => n + p.inDatabase, 0);
        const inBlob = data.places.reduce((n, p) => n + p.inBlob, 0);
        return (
          <div className="ui-card pp-card">
            <span className="pp-row-name">Photos and uploads</span>
            <p className="pp-words">{data.connected ? `${inBlob} in Blob storage · ${left} still in the database.` : `Blob storage isn't connected here, so files stay in the database (${left}).`}</p>
            {data.places
              .filter((p) => p.inDatabase || p.inBlob)
              .map((p) => (
                <p key={p.name} className="pp-hint">
                  {p.name}: {p.inBlob} in Blob · {p.inDatabase} in the database
                </p>
              ))}
            <Said text={said.text} bad={said.bad} />
            {data.connected && left > 0 ? (
              <button type="button" className="ui-btn of-start" disabled={moving} onClick={() => void moveAll()}>
                {moving ? "Moving…" : `Move ${left} to Blob storage`}
              </button>
            ) : null}
          </div>
        );
      }}
    </Loaded>
  );
}
