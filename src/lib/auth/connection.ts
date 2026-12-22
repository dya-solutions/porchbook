// 13 Dec 2026 (health check): how the app behaves on a weak or dropped connection, and when a sign-in ends.

/** No signal: wait until the phone is back online (at most `ms`). */
export function waitForSignal(ms = 20_000): Promise<void> {
  if (typeof navigator === "undefined" || navigator.onLine !== false) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      window.removeEventListener("online", done);
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(done, ms);
    window.addEventListener("online", done);
  });
}

/** A request that failed because the connection dropped (not because the server said no). */
export function droppedConnection(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /Failed to fetch|NetworkError|Load failed|network connection was lost|ERR_NETWORK|ERR_INTERNET_DISCONNECTED/i.test(text);
}

let checking = false;
/**
 * The server says this person isn't signed in any more (the session expired, or they signed out in
 * another tab). Ask for the session again: the app then shows Log in by itself, kindly, instead of
 * screens that "couldn't load".
 */
export function signInEnded(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  if (!/Unauthorized/i.test(text)) return false;
  if (!checking && typeof window !== "undefined") {
    checking = true;
    void import("./client")
      .then(({ authClient }) => authClient.getSession({ query: { disableCookieCache: true } }))
      .then((result) => {
        // Only when someone was signed in on this phone (signed-out pages ask the server too, and that's fine).
        if (!result?.data?.user && localStorage.getItem("porch-phone-owner")) window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
      })
      // No answer (offline): nothing to decide yet; the next request that's refused asks again.
      .catch(() => false)
      .finally(() => {
        checking = false;
      });
  }
  return true;
}

export const SIGNED_OUT_EVENT = "porch-signed-out";

/** The words for a screen that couldn't load: kind, and it says it will try again by itself. */
export function loadProblem(what: string) {
  return `Couldn't load ${what} just now. Trying again…`;
}
