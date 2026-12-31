// Stage 5c: sending a verification code by email through Brevo (free plan: 300 emails a day).
// The Brevo key is never in the code or in git:
// - online (Vercel): the settings BREVO_API_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME;
// - on this computer: porch-local.json  { "brevo": { "apiKey": "…", "senderEmail": "…", "senderName": "Porchbook" } }
// With no key on this computer, Porchbook is in "test mode": nothing is sent and the code is shown
// on screen instead. Online, test mode can never happen: no key means no code is sent at all.
// Brand sweep (8 Dec 2026): the email itself (logo, olive, brand fonts) is drawn in email-look.ts.
import { codeEmailHtml, codeEmailSubject, codeEmailText, noticeEmailHtml, noticeEmailText, type EmailPurpose } from "@/lib/porch/email-look";

type BrevoSetup = { apiKey: string; senderEmail: string; senderName: string };

/** Online means a deployed app (Vercel, or any production build): never test mode there. */
export function isOnline() {
  return Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";
}

async function readBrevo(): Promise<BrevoSetup | null> {
  const fromEnv = process.env.BREVO_API_KEY?.trim();
  if (fromEnv) {
    const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim() ?? "";
    if (!senderEmail) return null;
    return { apiKey: fromEnv, senderEmail, senderName: process.env.BREVO_SENDER_NAME?.trim() || "Porchbook" };
  }
  if (isOnline()) return null;
  try {
    const { readFile } = await import("node:fs/promises");
    const raw = JSON.parse(await readFile("porch-local.json", "utf8")) as { brevo?: Partial<BrevoSetup> };
    const brevo = raw.brevo;
    if (!brevo?.apiKey || !brevo.senderEmail) return null;
    return { apiKey: brevo.apiKey, senderEmail: brevo.senderEmail, senderName: brevo.senderName || "Porchbook" };
  } catch {
    return null;
  }
}


/** Send a 6-digit verification code. Returns "sent", "test" (shown on screen) or an error. */
export async function sendCodeEmail(to: string, name: string, code: string, purpose: EmailPurpose = "verify"): Promise<{ ok: true; how: "sent" | "test" } | { ok: false; error: string }> {
  if (!isOnline() && process.env.PORCH_TEST_MODE === "1") return { ok: true, how: "test" };
  const brevo = await readBrevo();
  if (!brevo) {
    if (isOnline()) return { ok: false, error: "Email isn't set up yet. Try again later." };
    return { ok: true, how: "test" };
  }
  const text = codeEmailText(name, code, purpose);
  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": brevo.apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { email: brevo.senderEmail, name: brevo.senderName },
        to: [{ email: to, name: name || to }],
        subject: codeEmailSubject(code, purpose),
        textContent: text,
        // The logo picture comes from porchbook.app (emails can't show SVG).
        htmlContent: codeEmailHtml({ name, code, purpose, base: "https://porchbook.app" }),
      }),
    });
    if (!response.ok) return { ok: false, error: "The email didn't go. Try again in a minute." };
    // 31 Dec 2026: counted for the Platform's free-limit card (Brevo's free plan: 300 a day).
    const { countEmail } = await import("@/lib/porch/activity.server");
    await countEmail();
    return { ok: true, how: "sent" };
  } catch {
    return { ok: false, error: "The email didn't go. Check the connection and try again." };
  }
}

/**
 * 10 Dec 2026: send a short notice (no code). In test mode (this computer, no key) nothing is sent
 * and "test" comes back. Never throws.
 */
export async function sendNoticeEmail(
  to: string,
  name: string,
  subject: string,
  title: string,
  paragraphs: string[],
  button?: { label: string; url: string },
): Promise<{ ok: true; how: "sent" | "test" } | { ok: false; error: string }> {
  if (!isOnline() && process.env.PORCH_TEST_MODE === "1") return { ok: true, how: "test" };
  const brevo = await readBrevo();
  if (!brevo) return isOnline() ? { ok: false, error: "Email isn't set up." } : { ok: true, how: "test" };
  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": brevo.apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { email: brevo.senderEmail, name: brevo.senderName },
        to: [{ email: to, name: name || to }],
        subject,
        textContent: noticeEmailText(name, paragraphs, button),
        htmlContent: noticeEmailHtml({ title, name, paragraphs, button, base: "https://porchbook.app" }),
      }),
    });
    if (!response.ok) return { ok: false, error: "The email didn't go." };
    const { countEmail } = await import("@/lib/porch/activity.server");
    await countEmail();
    return { ok: true, how: "sent" };
  } catch {
    return { ok: false, error: "The email didn't go." };
  }
}
