// R1 (16 Dec 2026, REBUILD-PLAN.md rule 3): no swallowed errors. A failure is shown kindly, retried, or
// reported here (usually all three). Reports are kept in memory for the problem screen and sent, a few
// at a time, to the server's problem log (client-problems.ts), where the platform owner can read them.

export type Problem = { where: string; message: string; at: number; count: number };

const recent: Problem[] = [];
const waiting: Problem[] = [];
const MAX_KEEP = 30;
const MAX_SEND_PER_VISIT = 40;
let sent = 0;
let sending = false;

function messageOf(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`.slice(0, 500);
  if (typeof error === "string") return error.slice(0, 500);
  try {
    return JSON.stringify(error).slice(0, 500);
  } catch {
    return String(error).slice(0, 500);
  }
}

/** A dropped connection or an ended sign-in isn't a fault in Porchbook: shown kindly, not reported. */
export function ordinaryTrouble(message: string) {
  return /Failed to fetch|NetworkError|Load failed|network connection was lost|ERR_NETWORK|ERR_INTERNET_DISCONNECTED|Unauthorized|AbortError/i.test(message);
}

/** Report a failure. `where` names the place ("data:inbox", "screen:/read"). */
export function reportProblem(where: string, error: unknown) {
  const message = messageOf(error);
  const same = recent.find((p) => p.where === where && p.message === message);
  if (same) {
    same.count += 1;
    same.at = Date.now();
    return;
  }
  const problem = { where, message, at: Date.now(), count: 1 };
  recent.unshift(problem);
  if (recent.length > MAX_KEEP) recent.pop();
  if (typeof console !== "undefined") console.warn(`[Porchbook] ${where}: ${message}`);
  if (ordinaryTrouble(message) || typeof window === "undefined") return;
  waiting.push(problem);
  void sendWaiting();
}

async function sendWaiting() {
  if (sending || sent >= MAX_SEND_PER_VISIT) return;
  sending = true;
  try {
    const { logClientProblems } = await import("@/lib/porch/client-problems");
    while (waiting.length && sent < MAX_SEND_PER_VISIT) {
      const batch = waiting.splice(0, 5);
      sent += batch.length;
      await logClientProblems({ data: { problems: batch.map(({ where, message }) => ({ where, message, path: window.location.pathname })) } });
    }
  } catch (error) {
    // The log itself couldn't be reached (no signal, signed out): keep it in memory only.
    if (typeof console !== "undefined") console.warn("[Porchbook] couldn't send the problem log", error);
  } finally {
    sending = false;
  }
}

/** The latest problems on this phone (for the problem screen's "details"). */
export function recentProblems(): readonly Problem[] {
  return recent;
}

/** Words a person can understand for a failure. */
export function kindWords(error: unknown, what = "this"): string {
  const message = messageOf(error);
  if (/Failed to fetch|NetworkError|Load failed|network connection|ERR_INTERNET_DISCONNECTED/i.test(message)) return `No connection just now. ${capital(what)} will load when you're back online.`;
  if (/Unauthorized/i.test(message)) return "You've been signed out. Please log in again.";
  if (/Timed out: /.test(message)) return `${capital(what)} is taking longer than usual. Trying again…`;
  return `Couldn't load ${what} just now. Trying again…`;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
