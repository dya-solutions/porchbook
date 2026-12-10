// Brand sweep (8 Dec 2026): how Porchbook's emails look (sign-up code and password-reset code).
// Plain and clean, in the brand (brand/BRAND.md): the tile logo in white on an olive band, cream page,
// a white rounded card, Fredoka for the code and title, Source Sans 3 for the words. Email apps that
// can't load web fonts (Gmail) fall back to their own clean sans-serif; nothing else changes.
// Tables and inline styles only: that is what every email app understands.

export type EmailPurpose = "verify" | "reset";

const OLIVE = "#576C31";
const DEEP = "#3F4F22";
const TINT = "#E6EBD8";
const CREAM = "#F7F5EE";
const INK = "#1F2416";
const QUIET = "#5C6452";
const BORDER = "#E2E5D6";
const TITLE = "Fredoka,'Source Sans 3','Segoe UI',Helvetica,Arial,sans-serif";
const BODY = "'Source Sans 3','Segoe UI',Helvetica,Arial,sans-serif";

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function codeEmailSubject(code: string, purpose: EmailPurpose = "verify") {
  return purpose === "reset" ? `Your Porchbook password code: ${code}` : `Your Porchbook code: ${code}`;
}

export function codeEmailText(name: string, code: string, purpose: EmailPurpose = "verify") {
  const what = purpose === "reset" ? "Use this code to choose a new Porchbook password:" : "Your Porchbook code is";
  return `Hello ${name || "there"},\n\n${what} ${code}\n\nIt works for 15 minutes. If you didn't ask for it, you can ignore this email.\n\nPorchbook`;
}

/** The email, as HTML. `base` is the site address the logo picture is loaded from. */
export function codeEmailHtml({ name, code, purpose = "verify", base = "https://porchbook.app" }: { name: string; code: string; purpose?: EmailPurpose; base?: string }) {
  const who = escapeHtml(name || "there");
  const title = purpose === "reset" ? "Reset your password" : "Confirm your email";
  const lead = purpose === "reset" ? "Use this code to choose a new Porchbook password:" : "Here is your code to confirm your email on Porchbook:";
  const safeCode = escapeHtml(code);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${title}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500&family=Source+Sans+3:wght@400;600&display=swap"></head>
<body style="margin:0;padding:0;background:${CREAM}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${CREAM}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px">
<tr><td align="center" style="background:${OLIVE};border-radius:18px 18px 0 0;padding:22px 16px">
<img src="${base}/email-logo.png" width="200" height="51" alt="Porchbook" style="display:block;width:200px;height:auto;border:0">
</td></tr>
<tr><td style="background:#FFFFFF;border:1px solid ${BORDER};border-top:0;border-radius:0 0 18px 18px;padding:28px 26px 26px;font-family:${BODY};color:${INK};font-size:16px;line-height:1.5">
<h1 style="margin:0 0 14px;font-family:${TITLE};font-weight:500;font-size:24px;line-height:1.25;color:${INK}">${title}</h1>
<p style="margin:0 0 6px">Hello ${who},</p>
<p style="margin:0 0 18px">${lead}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center" style="background:${TINT};border-radius:14px;padding:16px 10px">
<span style="font-family:${TITLE};font-weight:500;font-size:36px;letter-spacing:8px;color:${DEEP}">${safeCode}</span>
</td></tr></table>
<p style="margin:18px 0 0;color:${QUIET};font-size:15px">It works for 15 minutes. If you didn't ask for it, you can ignore this email.</p>
</td></tr>
<tr><td align="center" style="padding:16px 8px 0;font-family:${BODY};font-size:13px;color:${QUIET}">Porchbook · a community of communion with other believers</td></tr>
</table></td></tr></table></body></html>`;
}

/**
 * 10 Dec 2026: a short notice email in the same look (title, a few paragraphs, an optional button).
 * Used for "a new porch is waiting" to the platform owner, and one-off notes to people.
 */
export function noticeEmailHtml({ title, name, paragraphs, button, base = "https://porchbook.app" }: { title: string; name: string; paragraphs: string[]; button?: { label: string; url: string }; base?: string }) {
  const who = escapeHtml(name || "there");
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px">${escapeHtml(p)}</p>`).join("");
  const link = button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:${OLIVE};border-radius:12px;padding:12px 22px"><a href="${escapeHtml(button.url)}" style="font-family:${BODY};font-weight:600;font-size:16px;color:#FFFFFF;text-decoration:none">${escapeHtml(button.label)}</a></td></tr></table>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500&family=Source+Sans+3:wght@400;600&display=swap"></head>
<body style="margin:0;padding:0;background:${CREAM}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${CREAM}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px">
<tr><td align="center" style="background:${OLIVE};border-radius:18px 18px 0 0;padding:22px 16px">
<img src="${base}/email-logo.png" width="200" height="51" alt="Porchbook" style="display:block;width:200px;height:auto;border:0">
</td></tr>
<tr><td style="background:#FFFFFF;border:1px solid ${BORDER};border-top:0;border-radius:0 0 18px 18px;padding:28px 26px 26px;font-family:${BODY};color:${INK};font-size:16px;line-height:1.5">
<h1 style="margin:0 0 14px;font-family:${TITLE};font-weight:500;font-size:24px;line-height:1.25;color:${INK}">${escapeHtml(title)}</h1>
<p style="margin:0 0 14px">Hello ${who},</p>
${body}${link}
</td></tr>
<tr><td align="center" style="padding:16px 8px 0;font-family:${BODY};font-size:13px;color:${QUIET}">Porchbook · a community of communion with other believers</td></tr>
</table></td></tr></table></body></html>`;
}

export function noticeEmailText(name: string, paragraphs: string[], button?: { label: string; url: string }) {
  return [`Hello ${name || "there"},`, ...paragraphs, button ? `${button.label}: ${button.url}` : "", "Porchbook"].filter(Boolean).join("\n\n");
}
