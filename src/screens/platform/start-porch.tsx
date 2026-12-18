// R6 (18 Dec 2026): Start a porch, written fresh (decisions 38, 41, 44, 45). It opens on its own, outside
// the frame, so someone without a church can start one:
//   1. Church or Ministry, the name, and the country; a church can say it's a branch of a main church;
//   2. for a ministry: its type and what it does;
//   3. done: the porch waits for the platform owner's approval (a church gets its invite code at once).
// Signed out, it shows the Welcome screen (Log in / Create account) instead.

import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, Search } from "lucide-react";
import { findMainPorches, startPorch } from "@/lib/porch/porch-join";
import { DESCRIPTION_MAX, DESCRIPTION_MIN, MINISTRY_TYPES, PORCH_KINDS, kindName, type MinistryType, type PorchKind } from "@/lib/porch/porch-kinds";
import { capitalWords } from "@/lib/porch/capitals";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { reloadPorchLook } from "@/frame/look";
import { Welcome } from "@/components/porch/auth-card";
import { act } from "@/ui/act";
import { Chip, Said } from "@/ui/parts";
import { CountryPicker } from "@/ui/country-picker";
import { useFind } from "@/ui/find";

type Draft = {
  kind: PorchKind;
  name: string;
  country: string;
  branch: boolean;
  mainPorchId: number;
  mainName: string;
  ministryType: MinistryType | "";
  ministryOther: string;
  description: string;
};
const EMPTY: Draft = { kind: "church", name: "", country: "", branch: false, mainPorchId: 0, mainName: "", ministryType: "", ministryOther: "", description: "" };

export function StartPorch() {
  const { user, isPending } = useCurrentUserState();
  // The server can't see who is signed in: draw nothing until the page runs on the phone.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || isPending) return null;
  if (!user) return <Welcome />;
  return <StartSteps seed={{ displayName: user.displayName ?? "", email: user.primaryEmail ?? null }} me={user.id} />;
}

function StartSteps({ seed, me }: { seed: { displayName: string; email: string | null }; me: string }) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [done, setDone] = useState<{ name: string; kind: PorchKind; code: string | null } | null>(null);
  const [query, setQuery] = useState("");
  const creating = useRef(false);
  const search = useFind(`main-porches:${me}`, draft.branch && !draft.mainPorchId ? query : "", (words) => findMainPorches({ data: { query: words } }), "the churches");
  const found = search.query ? (search.data ?? []) : [];

  const set = (change: Partial<Draft>) => setDraft((now) => ({ ...now, ...change }));
  const ministry = draft.kind === "ministry";
  const steps = ministry ? 3 : 2;
  const shownStep = step === 3 ? steps : step;

  async function create() {
    // Only one start at a time: a double tap must not send the same porch twice.
    if (creating.current) return;
    creating.current = true;
    setBusy(true);
    setSaid("");
    const result = await act("start:porch", () => startPorch({ data: { ...draft, ...seed } }), "That didn't go through. Try again.");
    creating.current = false;
    setBusy(false);
    if (!result.ok) return setSaid(result.error);
    reloadPorchLook();
    setDone({ name: result.name, kind: result.kind, code: result.code });
    setStep(3);
  }
  function next() {
    setSaid("");
    if (draft.name.trim().length < 3) return setSaid("Give the porch its name.");
    if (!draft.country) return setSaid("Choose the country from the list.");
    if (draft.branch && !draft.mainPorchId) return setSaid('Find the main church\'s porch, or switch off "This is a branch".');
    if (ministry) setStep(2);
    else void create();
  }
  function finishMinistry() {
    setSaid("");
    if (!draft.ministryType) return setSaid("Choose what type of ministry it is.");
    if (draft.ministryType === "other" && draft.ministryOther.trim().length < 2) return setSaid("Name the type of ministry.");
    if (draft.description.trim().length < DESCRIPTION_MIN) return setSaid("Describe what the ministry does, in a sentence or two.");
    void create();
  }

  return (
    <main className="pf-alone">
      <div className="pp-column pf-start">
        <header className="of-head">
          {step === 3 ? null : step === 2 ? (
            <button type="button" className="ui-iconbtn" aria-label="Back" onClick={() => setStep(1)}>
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
          ) : (
            <Link to="/" search={{ room: "all" } as never} className="ui-iconbtn" aria-label="Back">
              <ChevronLeft size={22} aria-hidden="true" />
            </Link>
          )}
          <span className="pp-hint">
            Step {shownStep} of {steps}
          </span>
        </header>

        {step === 1 ? (
          <>
            <h1 className="pp-h1">Start a porch</h1>
            <p className="pp-lead">A church porch is a home for your members. A ministry porch is run by its admins, and people follow it.</p>
            <div className="pp-field">
              <span className="ui-label">What kind of porch?</span>
              <span className="tr-chips" role="radiogroup" aria-label="What kind of porch?">
                {PORCH_KINDS.map((kind) => (
                  <Chip key={kind.key} on={draft.kind === kind.key} onClick={() => set({ kind: kind.key, branch: kind.key === "church" ? draft.branch : false })}>
                    {kind.name}
                  </Chip>
                ))}
              </span>
              <span className="pp-hint">{ministry ? "A ministry has a team of admins and followers, no members. You'll be its first admin, and you stay in your own church." : "A church has members. You'll be its first member and admin. A person belongs to one church."}</span>
            </div>
            <label className="pp-field">
              <span className="ui-label">Name</span>
              <input
                className="ui-field"
                value={draft.name}
                maxLength={80}
                autoCapitalize="words"
                onChange={(event) => set({ name: event.target.value })}
                onBlur={(event) => set({ name: capitalWords(event.target.value.trim()) })}
                placeholder={ministry ? "e.g. Voices of Grace" : "e.g. Grace Community Church"}
              />
            </label>
            <CountryPicker value={draft.country} onChange={(country) => set({ country })} />
            {!ministry ? (
              <div className="ui-card pp-card">
                <span className="pp-switch-row">
                  <span className="pp-menu-words">
                    <span className="pp-setting-name">This is a branch</span>
                    <span className="pp-menu-hint">Link to your main church&apos;s porch</span>
                  </span>
                  <button type="button" role="switch" aria-checked={draft.branch} aria-label="This is a branch" className="pp-switch" onClick={() => set({ branch: !draft.branch, mainPorchId: 0, mainName: "" })} />
                </span>
                {draft.branch ? (
                  draft.mainPorchId ? (
                    <p className="pp-words">
                      Main porch: <b>{draft.mainName}</b>{" "}
                      <button type="button" className="pp-link" onClick={() => set({ mainPorchId: 0, mainName: "" })}>
                        Change
                      </button>
                    </p>
                  ) : (
                    <>
                      <label className="pp-search">
                        <Search size={20} aria-hidden="true" />
                        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find the main porch" aria-label="Find the main porch" />
                      </label>
                      {found.length ? (
                        <div className="ui-card pp-menu">
                          {found.map((porch) => (
                            <button key={porch.id} type="button" className="pp-menu-row" onClick={() => set({ mainPorchId: porch.id, mainName: porch.name })}>
                              <span className="pp-menu-words">
                                <span className="pp-menu-name">{porch.name}</span>
                                <span className="pp-menu-hint">{porch.place}</span>
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : null}
                      {search.problem ? <Said text={search.problem} bad /> : null}
                      {search.query && search.data && !found.length ? <p className="pp-hint">No approved church porch by that name yet.</p> : null}
                    </>
                  )
                ) : null}
              </div>
            ) : null}
            <Said text={said} bad />
            <button type="button" className="ui-btn" disabled={busy} onClick={next}>
              {busy ? "Starting…" : "Continue"}
            </button>
            <p className="pp-hint pf-centre">Every porch is checked before it can post publicly.</p>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <h1 className="pp-h1">About {draft.name.trim() || "the ministry"}</h1>
            <p className="pp-lead">This is shown when the porch is checked for approval, and later to people who find it.</p>
            <div className="pp-field">
              <span className="ui-label">What type of ministry?</span>
              <span className="tr-chips" role="radiogroup" aria-label="What type of ministry?">
                {MINISTRY_TYPES.map((type) => (
                  <Chip key={type.key} on={draft.ministryType === type.key} onClick={() => set({ ministryType: type.key })}>
                    {type.name}
                  </Chip>
                ))}
              </span>
            </div>
            {draft.ministryType === "other" ? (
              <label className="pp-field">
                <span className="ui-label">Name the type of ministry</span>
                <input className="ui-field" value={draft.ministryOther} maxLength={40} onChange={(event) => set({ ministryOther: event.target.value })} placeholder="e.g. Prayer, Outreach, Youth" />
              </label>
            ) : null}
            <label className="pp-field">
              <span className="ui-label">What does the ministry do?</span>
              <textarea className="ui-field of-area" value={draft.description} maxLength={DESCRIPTION_MAX} onChange={(event) => set({ description: event.target.value })} placeholder="A sentence or two, e.g. We lead worship nights and teach young singers in Mbarara." />
              <span className="pp-hint pf-count">
                {draft.description.trim().length}/{DESCRIPTION_MAX}
              </span>
            </label>
            <Said text={said} bad />
            <button type="button" className="ui-btn" disabled={busy} onClick={finishMinistry}>
              {busy ? "Starting…" : "Start the ministry"}
            </button>
          </>
        ) : null}

        {step === 3 && done ? (
          <>
            <h1 className="pp-h1">{done.name}</h1>
            <p className="pp-lead">
              {done.kind === "church"
                ? "Your church porch is waiting for approval. It works privately now; it can post publicly once it's approved."
                : `Your ${kindName(done.kind).toLowerCase()} porch is waiting for approval. Once it's approved, you'll post for it on the public porch.`}
            </p>
            {done.code ? (
              <div className="ui-card pp-card">
                <span className="ui-label">Your church&apos;s invite code</span>
                <p className="mg-code">{done.code}</p>
                <p className="pp-hint">Share it with your members. You&apos;ll find it, and its invite link, under Invite.</p>
              </div>
            ) : (
              <p className="pp-hint">You&apos;ll find it on your own page, under the porches you run.</p>
            )}
            <button type="button" className="ui-btn" onClick={() => window.location.replace("/?room=all")}>
              {done.kind === "church" ? "Open your porch" : "Continue"}
            </button>
          </>
        ) : null}
      </div>
    </main>
  );
}
