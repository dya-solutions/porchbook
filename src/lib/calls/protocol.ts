// R7 (18 Dec 2026): what two phones say to each other during a call, and how they check that nobody
// sits in the middle. The new calls speak exactly the same language as the calls in use since Stage 8
// (line-call.ts), so a phone on the new calls and a phone on the current calls can call each other.
//
// The safety check: the caller's ring carries a "commit" (the SHA-256 of its connection certificate's
// fingerprint). When the caller's connection details arrive, the person called checks that their
// fingerprint matches that commit; the caller checks the answer against the fingerprint sent with
// "accept". Both screens then show the same four pictures, made from both fingerprints.

/** The 64 pictures the safety pictures are drawn from (the same list, in the same order, on every phone). */
export const PICTURES = [
  "😀", "😎", "🤖", "👻", "🐶", "🐱", "🦊", "🐼", "🐸", "🐵", "🦁", "🐯", "🐨", "🐙", "🦋", "🐢",
  "🌵", "🌲", "🌻", "🍀", "🍎", "🍌", "🍉", "🍇", "🍓", "🍒", "🍍", "🥑", "🌽", "🥕", "🍕", "🍔",
  "🍩", "🍪", "🎂", "☕", "⚽", "🏀", "🎸", "🎧", "🎲", "🚗", "🚀", "✈️", "🚲", "⛵", "🏠", "⏰",
  "💡", "🔑", "🔒", "📷", "📚", "✏️", "🎁", "🎈", "⭐", "🌙", "☀️", "🌈", "❄️", "🔥", "💧", "⚡",
];

/** Messages one phone passes to the other through Porchbook's call line (line-server.server.ts). */
export type LineMessage = {
  type: string;
  from?: string;
  fromName?: string;
  callId?: string;
  video?: boolean;
  commit?: string;
  fp?: string;
  sdp?: string;
  candidate?: RTCIceCandidateInit;
  on?: boolean;
  [key: string]: unknown;
};

export const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

export function newCallId(): string {
  return crypto.randomUUID ? crypto.randomUUID() : toHex(crypto.getRandomValues(new Uint8Array(16)));
}

export type Certificate = RTCCertificate & { getFingerprints: () => { algorithm: string; value: string }[] };

/** A fresh certificate for one call (a new one every call). */
export async function newCertificate(): Promise<Certificate> {
  return (await RTCPeerConnection.generateCertificate({ name: "ECDSA", namedCurve: "P-256" } as Algorithm)) as Certificate;
}

/** The certificate's SHA-256 fingerprint, in capitals ("AB:CD:…"). */
export function printOf(cert: Certificate): string {
  return cert.getFingerprints().find((f) => f.algorithm === "sha-256")?.value?.toUpperCase() ?? "";
}

/** The fingerprint written in connection details (SDP), in capitals. */
export function printInDetails(sdp: string): string {
  return sdp.match(/a=fingerprint:sha-256 ([0-9A-Fa-f:]+)/)?.[1]?.toUpperCase() ?? "";
}

/** The commit a caller's ring carries. */
export async function commitFor(print: string): Promise<string> {
  return toHex(await sha256(print));
}

/** The four safety pictures both screens show (caller's fingerprint first). */
export async function safetyPictures(callerPrint: string, calleePrint: string): Promise<string> {
  const hash = await sha256(`${callerPrint}|${calleePrint}`);
  return [0, 1, 2, 3].map((i) => PICTURES[hash[i] % PICTURES.length]).join(" ");
}

/** A Porchbook account id (what a call is addressed to). */
export function isAccountId(id: string): boolean {
  return /^[A-Za-z0-9_-]{8,}$/.test(id);
}
