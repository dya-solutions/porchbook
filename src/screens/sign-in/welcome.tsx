// R8 (22 Dec 2026): signed out, written fresh (REBUILD-PLAN.md). Replaces auth-card, welcome-screen and
// forgot-password. The server side of sign-in (passwords, sessions, email codes, limits) is unchanged:
// these screens call the same endpoints with the same rules as before.
//
//   The landing page (decision 44): Create account, or Log in. An invite link's church is named here.
//   Create account: a username, the email and a password (8+); then the 6-digit email code (steps.tsx).
//   Log in: email and password, with Forgot password (a 6-digit code by email, then a new password).
//
// Every answer is said plainly: a wrong password, an email already used, a pause after too many wrong
// passwords, no connection. Nothing is ever lost while typing: going Back keeps what was typed.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronLeft, Eye, EyeOff } from "lucide-react";
import { authClient, GROK_PROVIDERS, signIn } from "@/lib/auth/client";
import { setUsername, usernameFree } from "@/lib/porch/membership";
import { checkInvite } from "@/lib/porch/porch-join";
import { resetPasswordWithCode, sendPasswordCode } from "@/lib/porch/forgot-password";
import { useBackLayer } from "@/lib/porch/back-stack";
import { BrandLogo } from "@/ui/brand-logo";
import { Said } from "@/ui/parts";
import { act } from "@/ui/act";
import { reportProblem } from "@/lib/data/problems";
import { keepJoinCode, keptJoinCode } from "@/screens/sign-in/join-code";

type Mode = "" | "join" | "enter" | "forgot";

/** The whole signed-out page. */
export function Welcome() {
  const [mode, setMode] = useState<Mode>("");
  const [porch, setPorch] = useState<{ name: string; place: string } | null>(null);
  // What was typed stays when someone goes Back, or between Log in and Forgot password.
  const [email, setEmail] = useState("");
  const [done, setDone] = useState("");
  // The phone's Back: from Forgot password to Log in, and from Log in / Create account to this page.
  useBackLayer(mode !== "", () => setMode(""), "sign-in:card");
  useBackLayer(mode === "forgot", () => setMode("enter"), "sign-in:forgot");

  // A code from an invite link: say which church invited them.
  useEffect(() => {
    const kept = keptJoinCode();
    if (!kept) return;
    checkInvite({ data: { code: kept } })
      .then((result) => {
        if (result.ok) setPorch({ name: result.name, place: result.place });
        else keepJoinCode("");
      })
      .catch((failure) => reportProblem("sign-in:invite", failure)); // the page works without the church's name
  }, []);

  if (!mode) {
    return (
      <main className="si-page is-home">
        <div className="si-in">
          <BrandLogo kind="tile" height={44} />
          <div className="si-hello">
            <h1 className="si-big">
              Your church,
              <br />
              <span className="si-big-soft">on one porch.</span>
            </h1>
            <p className="si-tagline">Fellowship with your church family, reach your church offices, and follow the ministries you love.</p>
          </div>
          <div className="si-grow" />
          {porch ? (
            <div className="si-card si-invite">
              <p className="si-words">
                You're invited to join <b>{porch.name}</b>
                {porch.place ? ` · ${porch.place}` : ""}. Create your account (or log in), then send your request.
              </p>
              <button
                type="button"
                className="si-link si-right"
                onClick={() => {
                  keepJoinCode("");
                  setPorch(null);
                }}
              >
                Not now
              </button>
            </div>
          ) : null}
          <div className="si-card">
            <button type="button" className="ui-btn si-wide" onClick={() => setMode("join")}>
              Create account <ArrowRight size={18} aria-hidden="true" />
            </button>
            <button type="button" className="ui-btn is-quiet si-wide" onClick={() => setMode("enter")}>
              Log in
            </button>
          </div>
          <p className="si-small">
            <Link to="/faq" className="si-link">
              Questions?
            </Link>
            {" · "}
            <Link to="/privacy" className="si-link is-plain">
              Privacy
            </Link>
          </p>
        </div>
      </main>
    );
  }

  const invited = porch ? (
    <p className="si-invited">
      Invited to <b>{porch.name}</b>
      {porch.place ? ` · ${porch.place}` : ""}
    </p>
  ) : null;

  return (
    <main className="si-page">
      <div className="si-in">
        <button type="button" className="si-back" onClick={() => setMode(mode === "forgot" ? "enter" : "")}>
          <ChevronLeft size={22} aria-hidden="true" /> {mode === "forgot" ? "Back to Log in" : "Back"}
        </button>
        <BrandLogo kind="tile" height={36} className="si-logo" />
        {mode === "forgot" ? (
          <ForgotPassword
            email={email}
            setEmail={setEmail}
            onDone={(message) => {
              setDone(message);
              setMode("enter");
            }}
          />
        ) : (
          <AccountCard
            key={mode}
            mode={mode}
            email={email}
            setEmail={setEmail}
            note={invited}
            done={mode === "enter" ? done : ""}
            switchTo={(next, message = "") => {
              setDone(message);
              setMode(next);
            }}
          />
        )}
        <p className="si-small">
          <Link to="/privacy" className="si-link is-plain">
            Privacy
          </Link>
        </p>
      </div>
    </main>
  );
}

/** A password box with a Show / Hide eye. */
export function PasswordField({ id, value, onChange, fresh, label }: { id: string; value: string; onChange: (value: string) => void; fresh: boolean; label: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="si-field">
      <label className="ui-label" htmlFor={id}>
        {label}
      </label>
      <span className="si-pw">
        <input
          id={id}
          className="ui-field"
          type={show ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={fresh ? "new-password" : "current-password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          minLength={8}
          maxLength={128}
        />
        <button
          type="button"
          className="si-eye"
          aria-label={show ? "Hide password" : "Show password"}
          aria-pressed={show}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setShow((on) => !on)}
        >
          {show ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      </span>
      {fresh ? <span className="pp-hint">At least 8 characters.</span> : null}
    </div>
  );
}

/** Plain words for what the sign-in service said. */
export function signInWords(message: string | undefined, status: number | undefined, mode: "join" | "enter"): string {
  const said = message ?? "";
  if (status === 429 || /too many/i.test(said)) return said && !/^too many requests$/i.test(said) ? said : "Too many tries just now. Wait a few minutes and try again.";
  if (/invalid email or password|invalid password|credential/i.test(said) || (mode === "enter" && status === 401)) {
    return "That email and password don't match. Check them and try again, or tap Forgot password.";
  }
  if (/already exists|already in use|already registered/i.test(said)) return "There's already an account with that email. Log in instead, or tap Forgot password there.";
  if (/password.*(short|long)/i.test(said)) return /short/i.test(said) ? "Use at least 8 characters." : "That password is too long.";
  if (/invalid email/i.test(said)) return "Enter a real email address.";
  if (status === 0 || (typeof navigator !== "undefined" && navigator.onLine === false) || /fetch|network/i.test(said)) {
    return "No connection just now. Try again when you're back online.";
  }
  return said || "That didn't work. Try again.";
}

function AccountCard({
  mode,
  email,
  setEmail,
  note,
  done,
  switchTo,
}: {
  mode: "join" | "enter";
  email: string;
  setEmail: (value: string) => void;
  note: ReactNode;
  done: string;
  switchTo: (mode: Mode, message?: string) => void;
}) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const sending = useRef(false);
  const join = mode === "join";

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    // One try at a time: a double tap must not make two accounts or count two wrong passwords.
    if (sending.current) return;
    setError("");
    const cleanEmail = email.trim().toLowerCase();
    const username = name.trim().replace(/^@/, "").toLowerCase();
    if (join && !username) return setError("Choose a username.");
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) return setError("Enter a real email address.");
    if (password.length < 8) return setError("Use at least 8 characters.");
    sending.current = true;
    setPending(true);
    const stop = (words: string) => {
      sending.current = false;
      setPending(false);
      setError(words);
    };
    try {
      // Create account (decision 44): a unique username, the email and a password, then the email code.
      if (join) {
        const free = await act("sign-in:username", () => usernameFree({ data: { username } }), "Couldn't check that username. Try again.");
        if (!free.ok) return stop(free.error);
      }
      const result = join
        ? await authClient.signUp.email({ name: username, email: cleanEmail, password })
        : await authClient.signIn.email({ email: cleanEmail, password });
      if (result.error) return stop(signInWords(result.error.message, result.error.status, mode));
      const session = await authClient.getSession();
      if (!session.data?.user) {
        sending.current = false;
        setPending(false);
        switchTo("enter", "Account created. Log in with that email.");
        return;
      }
      // The username was checked as free just before; if saving it fails now, it's reported and the
      // person can set it in My details (the account itself is made).
      if (join) await setUsername({ data: { username, displayName: username, email: cleanEmail } }).catch((failure) => reportProblem("sign-in:username", failure));
      // Signed in: the app takes over from here (the sign-in check sees the new session).
    } catch (failure) {
      stop(signInWords(failure instanceof Error ? failure.message : String(failure), 0, mode));
    }
  }

  return (
    <section className="si-card si-form-card" aria-labelledby="si-title">
      <h2 id="si-title" className="si-title">
        {join ? "Create your account" : "Log in"}
      </h2>
      {done ? <Said text={done} /> : null}
      {note}
      <p className="si-lead">
        {GROK_PROVIDERS.length > 0
          ? "Sign in with work Google, X, or an email just for this team."
          : join
            ? "Your email, a username and a password. We'll email you a 6-digit code to confirm it's you."
            : "Log in with your email and password."}
      </p>
      {GROK_PROVIDERS.length > 0 ? (
        <>
          {GROK_PROVIDERS.map((provider) => (
            <button key={provider.providerId} type="button" className="ui-btn is-quiet si-wide" onClick={() => signIn(provider.providerId, { callbackURL: "/" })}>
              Continue with {provider.label}
            </button>
          ))}
          <p className="si-or">or email</p>
        </>
      ) : null}
      <form className="si-form" onSubmit={onSubmit} noValidate>
        {join ? (
          <div className="si-field">
            <label className="ui-label" htmlFor="si-username">
              Username
            </label>
            <input
              id="si-username"
              className="ui-field"
              value={name}
              onChange={(event) => setName(event.target.value.replace(/\s/g, "").toLowerCase())}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="e.g. grace.k"
              maxLength={20}
            />
            <span className="pp-hint">Letters, numbers, dots or underscores. Shown on the public porch.</span>
          </div>
        ) : null}
        <div className="si-field">
          <label className="ui-label" htmlFor="si-email">
            Email
          </label>
          <input
            id="si-email"
            className="ui-field"
            type="email"
            inputMode="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete={join ? "email" : "username"}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={200}
          />
        </div>
        <PasswordField id="si-password" label="Password" value={password} onChange={setPassword} fresh={join} />
        <Said text={error} bad />
        <button type="submit" className="ui-btn si-wide" disabled={pending}>
          {pending ? "One moment…" : join ? "Create account" : "Log in"}
        </button>
      </form>
      {!join ? (
        <button type="button" className="si-link" onClick={() => switchTo("forgot")}>
          Forgot password?
        </button>
      ) : null}
      <button
        type="button"
        className="si-link"
        onClick={() => {
          setError("");
          switchTo(join ? "enter" : "join");
        }}
      >
        {join ? "Already have an account? Log in" : "New here? Create an account"}
      </button>
    </section>
  );
}

/** "Ready for real members" (item 3): Forgot password: a 6-digit code by email, then a new password. */
function ForgotPassword({ email, setEmail, onDone }: { email: string; setEmail: (value: string) => void; onDone: (message: string) => void }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    if (pending) return;
    setError("");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Enter the email you signed up with.");
    setPending(true);
    const result = await act("sign-in:forgot-code", () => sendPasswordCode({ data: { email } }), "That didn't go through. Try again.");
    setPending(false);
    if (!result.ok) return setError(result.error);
    setNote(result.testCode ? `${result.message} (Test mode: the code is ${result.testCode}.)` : result.message);
    setCode("");
    setStep("code");
  }

  async function reset(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setError("");
    if (password.length < 8) return setError("Use at least 8 characters.");
    setPending(true);
    const result = await act("sign-in:forgot-reset", () => resetPasswordWithCode({ data: { email, code, password } }), "That didn't go through. Try again.");
    setPending(false);
    if (!result.ok) return setError(result.error);
    onDone("Your password is changed. Log in with the new one.");
  }

  return (
    <section className="si-card si-form-card" aria-labelledby="si-forgot">
      <h2 id="si-forgot" className="si-title">
        Forgot password
      </h2>
      {step === "email" ? (
        <form className="si-form" onSubmit={send} noValidate>
          <p className="si-lead">Type the email you signed up with. We'll email you a 6-digit code.</p>
          <div className="si-field">
            <label className="ui-label" htmlFor="si-forgot-email">
              Email
            </label>
            <input
              id="si-forgot-email"
              className="ui-field"
              type="email"
              inputMode="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={200}
            />
          </div>
          <Said text={error} bad />
          <button type="submit" className="ui-btn si-wide" disabled={pending}>
            {pending ? "One moment…" : "Email me a code"}
          </button>
        </form>
      ) : (
        <form className="si-form" onSubmit={reset} noValidate>
          <Said text={note} />
          <div className="si-field">
            <label className="ui-label" htmlFor="si-forgot-code">
              The 6-digit code
            </label>
            <input
              id="si-forgot-code"
              className="ui-field si-code"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
            />
          </div>
          <PasswordField id="si-forgot-password" label="New password" value={password} onChange={setPassword} fresh />
          <Said text={error} bad />
          <button type="submit" className="ui-btn si-wide" disabled={pending || code.length !== 6}>
            {pending ? "One moment…" : "Change my password"}
          </button>
          <button type="button" className="si-link" disabled={pending} onClick={() => void send()}>
            Send a new code
          </button>
        </form>
      )}
    </section>
  );
}
