// R2 (16 Dec 2026, REBUILD-PLAN.md rule 3): every action a person takes (post, react, follow, save)
// goes through `act`, so it always answers: the server's own words when it says no, kind words when the
// connection drops, and a report when something really went wrong. Nothing is swallowed.

import { ordinaryTrouble, reportProblem } from "@/lib/data/problems";

export type Refused = { ok: false; error: string };

/** What a failed action says to the person. */
export function failWords(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/Unauthorized/i.test(message)) return "You've been signed out. Please log in again.";
  if (ordinaryTrouble(message) || (typeof navigator !== "undefined" && navigator.onLine === false)) {
    return "No connection just now. Try again when you're back online.";
  }
  return fallback;
}

/**
 * Run a server action. Returns its answer, or `{ ok: false, error }` with words to show.
 * `where` names it for the problem log ("porch:react"); `fallback` is what to say if it fails.
 */
export async function act<T extends { ok: boolean }>(where: string, run: () => Promise<T>, fallback: string): Promise<T | Refused> {
  try {
    const result = await run();
    if (!result.ok) {
      const said = (result as { error?: unknown }).error;
      return { ok: false, error: typeof said === "string" && said ? said : fallback };
    }
    return result;
  } catch (error) {
    reportProblem(where, error);
    return { ok: false, error: failWords(error, fallback) };
  }
}
