// "Ready for real members" (item 3): the Forgot password steps, inside the Log in card.
import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { fieldClass, primaryButtonClass } from "@/components/porch/bits";
import { resetPasswordWithCode, sendPasswordCode } from "@/lib/porch/forgot-password";

export function ForgotPassword({ startEmail, onDone }: { startEmail: string; onDone: (note: string, email: string) => void }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState(startEmail);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    setError("");
    setPending(true);
    const result = await sendPasswordCode({ data: { email } }).catch(() => null);
    setPending(false);
    if (!result?.ok) {
      setError(result?.error ?? "That didn't go through. Try again.");
      return;
    }
    setNote(result.testCode ? `${result.message} (Test mode: the code is ${result.testCode}.)` : result.message);
    setStep("code");
  }

  async function reset(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    setPending(true);
    const result = await resetPasswordWithCode({ data: { email, code, password } }).catch(() => null);
    setPending(false);
    if (!result?.ok) {
      setError(result?.error ?? "That didn't go through. Try again.");
      return;
    }
    onDone("Your password is changed. Log in with the new one.", email);
  }

  return (
    <div className="grid gap-3">
      <h2 className="font-display text-2xl text-ink">Forgot password</h2>
      {step === "email" ? (
        <form onSubmit={send} className="grid gap-3">
          <p className="text-sm text-muted">Type the email you signed up with. We'll email you a 6-digit code.</p>
          <label className="grid gap-1 text-sm font-medium text-ink">
            Email
            <input className={fieldClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={200} />
          </label>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <button type="submit" className={primaryButtonClass} disabled={pending}>
            {pending ? "One moment…" : "Email me a code"}
          </button>
        </form>
      ) : (
        <form onSubmit={reset} className="grid gap-3">
          <p className="text-sm text-muted" role="status">{note}</p>
          <label className="grid gap-1 text-sm font-medium text-ink">
            The 6-digit code
            <input
              className={fieldClass}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
            />
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink">
            New password
            <span className="relative block">
              <input
                className={`${fieldClass} pw-field`}
                type={show ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                minLength={8}
                maxLength={128}
              />
              <button
                type="button"
                className="pw-eye"
                aria-label={show ? "Hide password" : "Show password"}
                aria-pressed={show}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setShow((on) => !on)}
              >
                {show ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
              </button>
            </span>
          </label>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <button type="submit" className={primaryButtonClass} disabled={pending || code.length !== 6}>
            {pending ? "One moment…" : "Change my password"}
          </button>
          <button type="button" className="block text-left text-sm font-medium text-pine" disabled={pending} onClick={() => void send()}>
            Send a new code
          </button>
        </form>
      )}
      <button type="button" className="block text-left text-sm font-medium text-pine" onClick={() => onDone("", email)}>
        Back to Log in
      </button>
    </div>
  );
}
