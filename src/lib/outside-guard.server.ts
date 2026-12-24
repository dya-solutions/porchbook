/**
 * 8 Dec 2026 (JT): the app may only contact outside services we have agreed.
 *
 * Every request the server makes to another address goes through this check first. Addresses that
 * belong to the original creator, or to services we never agreed, are refused before anything leaves
 * the server. The code that used them is kept (switched off, not deleted). An on-hold feature
 * coming back to one of these needs JT's yes first: then its address comes off this list.
 *
 * The two-church test checks this list (scripts/two-church-test.mjs, "Outside addresses").
 *
 * Agreed outside services (allowed): Neon (database), Vercel (hosting, file storage), Brevo (email),
 * Google Fonts, YouTube, TikTok and Instagram embeds, Bible sites, phaneroo.org (Phaneroo's devotional),
 * the phone makers' push services (alerts), and, from Stage 8 (JT, 8 Dec 2026), Cloudflare Realtime
 * for calls: rtc.live.cloudflare.com (our server makes short-lived relay passwords there) and
 * stun/turn.cloudflare.com (phones use these during a call). From 24 Dec 2026 (JT, the R2 move):
 * Cloudflare R2 file storage, <account>.r2.cloudflarestorage.com (private bucket, signed requests).
 */
export const AGREED_HOSTS = [
  "neon.tech", "vercel.com", "vercel-storage.com", "api.brevo.com", "fonts.googleapis.com", "fonts.gstatic.com",
  "youtube.com", "youtube-nocookie.com", "tiktok.com", "instagram.com", "bible.com", "biblegateway.com", "phaneroo.org",
  "rtc.live.cloudflare.com", "stun.cloudflare.com", "turn.cloudflare.com", "r2.cloudflarestorage.com",
] as const;
/**
 * 12 Dec 2026 (JT): outside sites Porchbook only LINKS to (a person taps the link and the site opens
 * in a new tab). The app never sends anything there itself.
 *   - ilovepdf.com: "File too big? Compress it free at iLovePDF", under the book upload buttons.
 */
export const LINK_ONLY_HOSTS = ["ilovepdf.com"] as const;
export const BLOCKED_HOSTS = [
  // The original creator's
  "onrender.com", // porchbook-calls (calls) and porchbook-audio (radio sound work)
  "formsubmit.co", // used to email blocked attempts to the creator's personal address
  "porch.team", // the creator's Android app
  // The Grok app builder (the platform the original app was made on)
  "grok.me",
  "grok.com",
  "app-builder-testing.com",
  "x.ai", // Grok's AI: Feedback's old "Try this first" helper
  // Services never agreed (all for features on hold)
  "anthropic.com", // AI for the PorchGuy and the radio
  "groq.com", // sermon transcripts for the radio
  "elevenlabs.io", // the devotional's voice
  "texttospeech.googleapis.com", // the devotional's voice
  "sunbird.ai", // machine translation of the devotional
  "firebaseio.com",
  "firebaseapp.com",
  "identitytoolkit.googleapis.com",
  "securetoken.googleapis.com",
  "soundcloud.com", // a radio nugget feed
  "r2.dev", // R2's public address: the bucket stays private, so it's never used
  "spotify.com",
] as const;

/** The blocked name a web address belongs to, or "" when it's allowed. */
export function blockedHost(address: string): string {
  let host = "";
  try {
    host = new URL(address).hostname.toLowerCase();
  } catch {
    return "";
  }
  return BLOCKED_HOSTS.find((name) => host === name || host.endsWith(`.${name}`)) ?? "";
}

type GuardedGlobal = typeof globalThis & { __porchOutsideGuard__?: boolean };

/** Put the check in front of the server's fetch (once). */
export function installOutsideGuard() {
  const g = globalThis as GuardedGlobal;
  if (typeof window !== "undefined" || g.__porchOutsideGuard__) return;
  g.__porchOutsideGuard__ = true;
  const original = g.fetch.bind(g);
  g.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const address = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const hit = blockedHost(address);
    if (hit) {
      console.warn(`[outside-guard] refused a request to ${hit}: not an agreed outside service.`);
      return Promise.reject(new Error(`${hit} is not an agreed outside service, so Porchbook doesn't contact it.`));
    }
    return original(input, init);
  }) as typeof fetch;
}

installOutsideGuard();
