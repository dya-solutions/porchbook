// R8 (22 Dec 2026): the account steps after signing in, written fresh (REBUILD-PLAN.md). Replaces
// account-screens. Same steps, same server calls and rules as before:
//   1. Confirm your email (a 6-digit code sent through Brevo; shown on screen only in test mode).
//   2. Not in a church: a friendly home (the public porch, find your church with its invite code or link,
//      the porches you run, start a porch, Help). Then the join request with full name, phone and city
//      (each says why it's asked; N2). The church's admins let you in.
//   3. Waiting: "Your request is with [church]'s admins" (checked again every 20 s on the shared clock).
//   4. Members with details missing are asked for them once per visit ("Not now" skips).

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { signOut } from "@/lib/auth/client";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { actAs, checkInvite, cleanCode, myPorches } from "@/lib/porch/porch-join";
import { cancelJoinRequest, requestToJoin, saveMyDetails, sendEmailCode, verifyEmailCode, type MemberDetails } from "@/lib/porch/membership";
import { churchToJoin } from "@/lib/porch/public-porch";
import { every } from "@/lib/data/live";
import { setting } from "@/lib/data/phone";
import { useData } from "@/lib/data/use-data";
import { BrandLogo } from "@/ui/brand-logo";
import { reloadPorchLook, usePorchLook } from "@/frame/look";
import { keepJoinPorch, keptJoinPorch } from "@/screens/porch/porch-data";
import { DetailsFields } from "@/screens/people/details";
import { useMyDetails } from "@/screens/people/people-data";
import { reportProblem } from "@/lib/data/problems";
import { reloadAccount, type Account } from "@/screens/sign-in/account";
import { keepJoinCode, keptJoinCode } from "@/screens/sign-in/join-code";
import { Said } from "@/ui/parts";
import { act } from "@/ui/act";

/* ---------- The page around each step ---------- */
function StepPage({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  const [leaving, setLeaving] = useState(false);
  return (
    <main className="si-page">
      <div className={`si-in${wide ? " is-wide" : ""}`}>
        <BrandLogo kind="tile" height={36} className="si-logo" />
        <h1 className="si-title is-page">{title}</h1>
        {children}
        <p className="si-small">
          <Link to="/faq" className="si-link">
            Questions?
          </Link>
          {" · "}
          <button
            type="button"
            className="si-link is-plain"
            disabled={leaving}
            onClick={() => {
              setLeaving(true);
              void signOut("/");
            }}
          >
            {leaving ? "Signing out…" : "Sign out"}
          </button>
        </p>
      </div>
    </main>
  );
}

/* ---------- 1. Confirm your email ---------- */
export function VerifyEmail({ email }: { email: string }) {
  const [code, setCode] = useState("");
  const [testCode, setTestCode] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const sentNote = `We sent a 6-digit code to ${email}. It works for 15 minutes. Check your spam folder too, or tap Send a new code.`;

  async function send(auto = false) {
    setError("");
    // 9 Dec 2026: opening this screen again (or refreshing) doesn't send another code if one went
    // out in the last 10 minutes; several codes in a row pause sending for an hour.
    const sentKey = `pb-code-sent:${email}`;
    if (auto) {
      const last = Number(setting.get(sentKey) || 0);
      if (Date.now() - last < 10 * 60 * 1000) return setNote(sentNote);
    }
    setSending(true);
    const result = await act("sign-in:email-code", () => sendEmailCode(), "Couldn't send the code. Try again.");
    setSending(false);
    if (!result.ok) {
      // Opening this screen twice quickly isn't the person's mistake: a code is already on its way.
      if (auto && /just sent/i.test(result.error)) return setNote(sentNote);
      return setError(result.error);
    }
    if (result.already) return reloadAccount();
    setting.set(sentKey, String(Date.now()));
    setTestCode(result.testCode);
    setNote(result.testCode ? "" : sentNote);
  }
  useEffect(() => {
    void send(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const result = await act("sign-in:email-confirm", () => verifyEmailCode({ data: { code } }), "That didn't work. Try again.");
    if (!result.ok) {
      setBusy(false);
      return setError(result.error);
    }
    reloadAccount();
  }

  return (
    <StepPage title="Confirm your email">
      <p className="si-lead">{note || `We're sending a 6-digit code to ${email}.`}</p>
      {testCode ? (
        <p className="si-test">
          Test mode on this computer (no email service set up yet): your code is <b>{testCode}</b>
        </p>
      ) : null}
      <form className="si-card si-form-card" onSubmit={confirm} noValidate>
        <div className="si-field">
          <label className="ui-label" htmlFor="si-email-code">
            The code from the email
          </label>
          <input
            id="si-email-code"
            className="ui-field si-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="000000"
          />
        </div>
        <Said text={error} bad />
        <button type="submit" className="ui-btn si-wide" disabled={busy || code.length !== 6}>
          {busy ? "Checking…" : "Confirm"}
        </button>
      </form>
      <button type="button" className="si-link si-centre" disabled={sending} onClick={() => void send()}>
        {sending ? "Sending…" : "Send a new code"}
      </button>
    </StepPage>
  );
}

/* ---------- 2. Not in a church: invite code, then the join request ---------- */
type Church = { code: string; porchId?: number; name: string; place: string; country: string };

export function JoinChurch({ account: me }: { account: Account }) {
  const user = useCurrentUser();
  const [code, setCode] = useState("");
  const [church, setChurch] = useState<Church | null>(null);
  const [details, setDetails] = useState<MemberDetails>({ fullName: me.fullName && me.fullName !== me.username ? me.fullName : "", phone: "", city: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Someone not in a church yet may still run porches (a ministry porch, or a church still waiting
  // they started) or be the platform owner: show those here, so this screen is never a dead end.
  const look = usePorchLook();
  const started = useData(user ? `account-started:${user.id}` : null, () => myPorches(), { fresh: 60_000, what: "the porches you run" });
  const churchesStarted = (started.data ?? []).filter((porch) => porch.kind === "church");

  // A code from an invite link (or typed before making the account) is used straight away.
  useEffect(() => {
    const kept = keptJoinCode();
    if (kept) {
      void check(kept, true);
      return;
    }
    // N5: "Ask to join" on a church found in Find porches opens its join form here.
    const asked = keptJoinPorch();
    if (asked) {
      void churchToJoin({ data: { porchId: asked } })
        .then((result) => {
          if (result.ok) setChurch({ code: "", porchId: result.id, name: result.name, place: result.place, country: result.country });
          else keepJoinPorch(0);
        })
        .catch((failure) => reportProblem("sign-in:ask-to-join", failure)); // the code box still works
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function check(value: string, quiet = false) {
    setError("");
    setBusy(true);
    const result = await act("sign-in:invite", () => checkInvite({ data: { code: value } }), "Couldn't check that code.");
    setBusy(false);
    if (!result.ok) {
      if (!quiet) setError(result.error);
      keepJoinCode("");
      return;
    }
    keepJoinCode(result.code);
    setCode(result.code);
    setChurch({ code: result.code, name: result.name, place: result.place, country: result.country });
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!church || busy) return;
    setBusy(true);
    setError("");
    const result = await act(
      "sign-in:join",
      () => requestToJoin({ data: { code: church.code, porchId: church.porchId ?? 0, ...details, displayName: user?.displayName ?? "", email: user?.primaryEmail ?? null } }),
      "That didn't go through. Try again.",
    );
    setBusy(false);
    if (!result.ok) return setError(result.error);
    keepJoinCode("");
    keepJoinPorch(0);
    reloadAccount();
  }

  if (church) {
    return (
      <StepPage title={`Ask to join ${church.name}`} wide>
        <p className="si-invited">
          {church.name}
          {church.place ? ` · ${church.place}` : ""}
        </p>
        <p className="si-lead">
          {church.name} asks for these three details. Only you and {church.name}&apos;s admins can see them. They&apos;re never shown to another church or on the public porch.
        </p>
        <form className="si-card si-form-card" onSubmit={send}>
          <DetailsFields details={details} onChange={setDetails} country={church.country} />
          <Said text={error} bad />
          <button type="submit" className="ui-btn si-wide" disabled={busy}>
            {busy ? "Sending…" : "Send my request"}
          </button>
        </form>
        <button
          type="button"
          className="si-link si-centre"
          onClick={() => {
            keepJoinCode("");
            keepJoinPorch(0);
            setChurch(null);
            setCode("");
          }}
        >
          Choose another church
        </button>
      </StepPage>
    );
  }

  return (
    <StepPage title={me.username ? `Welcome, @${me.username}` : "Welcome to Porchbook"}>
      <p className="si-lead">Follow churches and ministries on the public porch, join your church&apos;s private porch, or start a porch of your own.</p>
      {me.lastDeclined ? (
        <p className="si-note">Your request to join {me.lastDeclined} wasn&apos;t accepted. You can ask your church about it, or try another church.</p>
      ) : null}
      <div className="si-card">
        <h2 className="si-card-title">The public porch</h2>
        <p className="si-lead">Posts from the churches and ministries you follow. React with Love, Like, Touching or Deep.</p>
        <Link to="/" search={{ room: "all", view: "public" } as never} className="ui-btn si-wide">
          Open the public porch
        </Link>
        <Link to="/find" className="ui-btn is-quiet si-wide">
          Find porches
        </Link>
      </div>
      <form
        className="si-card"
        onSubmit={(event) => {
          event.preventDefault();
          const typed = code.trim();
          if (typed) void check(cleanCode(typed.includes("/join/") ? (typed.split("/join/")[1] ?? "") : typed));
        }}
      >
        <h2 className="si-card-title">Join your church</h2>
        <p className="si-lead">
          Type the invite code, or paste the invite link, your church gave you. Or find it by name in{" "}
          <Link to="/find" className="si-link">
            Find porches
          </Link>{" "}
          and tap Ask to join. Its admins look at your request and let you in.
        </p>
        <label className="sr-only" htmlFor="si-join-code">
          Invite code or link
        </label>
        <input
          id="si-join-code"
          className="ui-field"
          value={code}
          placeholder="e.g. K7QM-4XPA"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setCode(event.target.value)}
        />
        <Said text={error} bad />
        <button type="submit" className="ui-btn si-wide" disabled={busy || !code.trim()}>
          {busy ? "Checking…" : "Find my church"}
        </button>
      </form>
      {me.ministries.length || churchesStarted.length ? (
        <div className="si-card">
          <h2 className="si-card-title">Porches you run</h2>
          {me.ministries.map((ministry) => (
            <div key={ministry.id} className="si-run">
              <p className="si-words">
                <b>{ministry.name}</b>{" "}
                <span className="si-quiet">
                  · Ministry ({ministry.typeName}) · {statusWords(ministry.status)}
                </span>
              </p>
              <button type="button" className="ui-btn is-quiet si-wide" onClick={() => void actAs({ data: { porchId: ministry.id } }).then(() => window.location.replace("/?room=all"))}>
                Continue as {ministry.name}
              </button>
            </div>
          ))}
          {churchesStarted.map((porch) => (
            <p key={porch.id} className="si-words">
              <b>{porch.name}</b> <span className="si-quiet">· Church · {statusWords(porch.status)}</span>
            </p>
          ))}
        </div>
      ) : null}
      <div className="si-card">
        <h2 className="si-card-title">Start a porch</h2>
        <p className="si-lead">For a church (with members) or a ministry (run by its admins, with followers). Porchbook checks every new porch before it can post publicly.</p>
        <Link to="/start" className="ui-btn is-quiet si-wide">
          Start a porch
        </Link>
      </div>
      {look?.owner ? (
        <Link to={"/platform" as never} className="ui-btn is-quiet si-wide">
          Platform
        </Link>
      ) : null}
      <div className="si-card">
        <h2 className="si-card-title">Questions?</h2>
        <p className="si-lead">How joining works, what a ministry porch is, and who can see your details.</p>
        <Link to="/faq" className="ui-btn is-quiet si-wide">
          Help and FAQ
        </Link>
      </div>
    </StepPage>
  );
}

function statusWords(status: string) {
  return status === "waiting" ? "waiting for approval" : status === "approved" ? "approved" : status === "declined" ? "not approved" : status;
}

/* ---------- 3. Waiting for the church's admins ---------- */
export function WaitingToJoin({ account: me }: { account: Account }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Check again now and then (the shared clock), so the porch opens as soon as an admin lets them in.
  useEffect(
    () =>
      every("sign-in:waiting", 20_000, () => {
        reloadAccount();
        reloadPorchLook();
      }),
    [],
  );
  async function takeBack() {
    setBusy(true);
    setError("");
    const result = await act("sign-in:take-back", () => cancelJoinRequest(), "That didn't go through. Try again.");
    setBusy(false);
    if (!result.ok) return setError(result.error);
    reloadAccount();
  }
  return (
    <StepPage title="Your request is on its way">
      <div className="si-card">
        <h2 className="si-card-title">{me.waiting?.porchName}</h2>
        <p className="si-lead">
          Your request is with the church&apos;s admins. When they let you in, your church&apos;s porch opens here, and we&apos;ll send you an alert if alerts are on.
        </p>
      </div>
      <Link to="/" search={{ room: "all", view: "public" } as never} className="ui-btn is-quiet si-wide">
        Look at the public porch meanwhile
      </Link>
      <Said text={error} bad />
      <button type="button" className="si-link si-centre" disabled={busy} onClick={() => void takeBack()}>
        {busy ? "One moment…" : "Take back my request"}
      </button>
    </StepPage>
  );
}

/* ---------- 4. Members: missing details, asked once per visit ---------- */
let skippedThisVisit = false;
export function detailsSkipped() {
  return skippedThisVisit;
}

export function MissingDetails({ account: me, onDone }: { account: Account; onDone: () => void }) {
  const user = useCurrentUser();
  const [details, setDetails] = useState<MemberDetails>({ fullName: user?.displayName ?? "", phone: "", city: "" });
  const [country, setCountry] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const mine = useMyDetails(user?.id ?? "");
  const [filled, setFilled] = useState(false);
  useEffect(() => {
    if (filled || !mine.data) return;
    setFilled(true);
    setDetails(mine.data.details);
    setCountry(mine.data.country);
  }, [mine.data, filled]);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const result = await act("sign-in:details", () => saveMyDetails({ data: details }), "That didn't save. Try again.");
    setBusy(false);
    if (!result.ok) return setError(result.error);
    reloadAccount();
    onDone();
  }
  return (
    <StepPage title="A few details for your church" wide>
      <p className="si-lead">
        {me.porchName} keeps these details for each member: full name, phone and city. Only you and {me.porchName}&apos;s admins can see them. You can change them any time in Your account →
        My details.
      </p>
      <form className="si-card si-form-card" onSubmit={save}>
        <DetailsFields details={details} onChange={setDetails} country={country} />
        <Said text={error} bad />
        <button type="submit" className="ui-btn si-wide" disabled={busy}>
          {busy ? "Saving…" : "Save my details"}
        </button>
      </form>
      <button
        type="button"
        className="si-link si-centre"
        onClick={() => {
          skippedThisVisit = true;
          onDone();
        }}
      >
        Not now
      </button>
    </StepPage>
  );
}
