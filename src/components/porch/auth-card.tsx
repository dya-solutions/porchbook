// Sign-in and Create account (moved unchanged out of the old frame in R1, 16 Dec 2026).
// To be rebuilt in R8 (REBUILD-PLAN.md): it handles passwords, so it changes only with extra checks.
import { Link } from "@tanstack/react-router";
import { useState, type FormEvent, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useBackLayer } from "@/lib/porch/back-stack";
import { WelcomeScreen } from "@/components/porch/welcome-screen";
import { setUsername, usernameFree } from "@/lib/porch/membership";
import { fieldClass, primaryButtonClass } from "@/components/porch/bits";
import { ForgotPassword } from "@/components/porch/forgot-password";
import { authClient, GROK_PROVIDERS, signIn } from "@/lib/auth/client";

export function Welcome() {
  // Stage 5a: the Welcome screen from design-reference/Main.dc.html (join with an invite code,
  // start a porch, or sign in). The earlier phone-on-the-block welcome (WelcomePhone) is kept, unused.
  return <WelcomeScreen account={(mode, note) => <AuthCard key={mode} startMode={mode} note={note} />} />;
}



export function AuthCard({ startMode = "join", note }: { startMode?: "join" | "enter"; note?: ReactNode }) {
  const [mode, setMode] = useState<"join" | "enter">(startMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [forgot, setForgot] = useState(false);
  useBackLayer(forgot, () => setForgot(false), "login:forgot");
  const [done, setDone] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const cleanEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setError("Enter a real email address.");
      return;
    }
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    // Create account (decision 44): email, a unique username and a password, then the email code.
    const username = name.trim().replace(/^@/, "").toLowerCase();
    setPending(true);
    if (mode === "join") {
      const free = await usernameFree({ data: { username } }).catch(() => null);
      if (!free?.ok) {
        setPending(false);
        setError(free?.error ?? "Couldn't check that username. Try again.");
        return;
      }
    }
    const result =
      mode === "join"
        ? await authClient.signUp.email({
            name: username,
            email: cleanEmail,
            password,
          })
        : await authClient.signIn.email({
            email: cleanEmail,
            password,
          });
    if (result.error) {
      setPending(false);
      setError(result.error.message || "That didn't work. Try again.");
      return;
    }
    const session = await authClient.getSession();
    if (!session.data?.user) {
      setPending(false);
      setMode("enter");
      setError("Account created. Sign in with that email.");
      return;
    }
    if (mode === "join") {
      await setUsername({ data: { username, displayName: username, email: cleanEmail } }).catch(() => undefined);
    }
  }

  if (forgot) {
    return (
      <div className="rounded-3xl glass-edge bg-card p-5 shadow-sm sm:p-6">
        {/* 10 Dec 2026 (UX rules): a clear way back to Log in. */}
        <button type="button" className="mb-2 flex min-h-11 items-center gap-1 font-semibold text-pine" onClick={() => setForgot(false)}>
          <span aria-hidden="true">‹</span> Back to Log in
        </button>
        <ForgotPassword
          startEmail={email}
          onDone={(message, typed) => {
            setForgot(false);
            setEmail(typed);
            setPassword("");
            setError("");
            setDone(message);
          }}
        />
      </div>
    );
  }

  return (
    <div className="rounded-3xl glass-edge bg-card p-5 shadow-sm sm:p-6">
      <h2 className="font-display text-2xl text-ink">{mode === "join" ? "Create your account" : "Log in"}</h2>
      {done && mode === "enter" ? <p className="mt-1 text-sm font-semibold text-pine" role="status">{done}</p> : null}
      {note}
      <p className="mt-1 text-sm text-muted">
        {GROK_PROVIDERS.length > 0
          ? "Sign in with work Google, X, or an email just for this team."
          : mode === "join"
            ? "Your email, a username and a password. We'll email you a 6-digit code to confirm it's you."
            : "Log in with your email and password."}
      </p>
      {GROK_PROVIDERS.length > 0 && (
      <>
      <div className="mt-5 grid gap-2">
        {GROK_PROVIDERS.map((provider) => (
          <button
            key={provider.providerId}
            type="button"
            onClick={() => signIn(provider.providerId, { callbackURL: "/" })}
            className="min-h-11 rounded-lg glass-edge bg-paper px-4 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-line"
          >
            Continue with {provider.label}
          </button>
        ))}
      </div>
      <div className="my-5 flex items-center gap-3 text-xs font-medium tracking-wide text-faint uppercase">
        <span className="h-px flex-1 bg-line" />
        or email
        <span className="h-px flex-1 bg-line" />
      </div>
      </>
      )}
      {GROK_PROVIDERS.length === 0 && <div className="mt-5" />}
      <form onSubmit={onSubmit} className="grid gap-3">
        {mode === "join" ? (
          <label className="grid gap-1 text-sm font-medium text-ink">
            Username
            <input
              className={fieldClass}
              value={name}
              onChange={(event) => setName(event.target.value.replace(/\s/g, "").toLowerCase())}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="e.g. grace.k"
              maxLength={20}
            />
            <span className="text-xs font-normal text-muted">Letters, numbers, dots or underscores. Shown on the public porch.</span>
          </label>
        ) : null}
        <label className="grid gap-1 text-sm font-medium text-ink">
          Email
          <input
            className={fieldClass}
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            maxLength={200}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium text-ink">
          Password
          <span className="relative block">
            <input
              className={`${fieldClass} pw-field`}
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === "join" ? "new-password" : "current-password"}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              minLength={8}
              maxLength={128}
            />
            <button
              type="button"
              className="pw-eye"
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setShowPassword((on) => !on)}
            >
              {showPassword ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
            </button>
          </span>
        </label>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <button type="submit" className={primaryButtonClass} disabled={pending}>
          {pending ? "One moment…" : mode === "join" ? "Create account" : "Log in"}
        </button>
      </form>
      {mode === "enter" ? (
        <button type="button" className="mt-3 block text-sm font-medium text-pine" onClick={() => setForgot(true)}>
          Forgot password?
        </button>
      ) : null}
      <button
        type="button"
        className="mt-4 block text-sm font-medium text-pine"
        onClick={() => {
          setMode(mode === "join" ? "enter" : "join");
          setError("");
        }}
      >
        {mode === "join" ? "Already have an account? Log in" : "New here? Create an account"}
      </button>
      <Link to="/privacy" className="mt-1 flex min-h-11 items-center text-sm font-medium text-muted">
        Privacy
      </Link>
    </div>
  );
}
