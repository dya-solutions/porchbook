import { useEffect, useState } from "react";
import { authClient, authEnabled } from "./client";
import { claimPhone, phoneOwner } from "@/lib/porch/account-guard";
import { after } from "@/lib/data/live";
import { askingServer, serverAnswered, stillPatient, wakingSlowly } from "@/lib/data/waking";

/** Normalized user shape used across the app, auth on or off. */
export type AppUser = {
  id: string;
  displayName: string | null;
  primaryEmail: string | null;
  profileImageUrl: string | null;
  /** True when this is the sandbox/dev fallback (auth not configured). */
  isDevFallback: boolean;
};

/**
 * Stable fallback user, used ONLY when auth is disabled
 * (`VITE_AUTH_ENABLED=false`, the shipped default). With auth on, the sandbox
 * live preview does real sign-in via the baked preview client. Its id is
 * `"dev-user"` — the SAME id `verify.server.ts` returns server-side — so per-user
 * rows written in that mode belong to one consistent owner.
 */
export const DEV_USER: AppUser = {
  id: "dev-user",
  displayName: "Dev User",
  primaryEmail: "dev@example.com",
  profileImageUrl: null,
  isDevFallback: true,
};

/** `useCurrentUserState()` result: the user plus the session-loading flag. */
export type CurrentUserState = {
  /** The user — `null` BOTH while the session loads and when signed out. */
  user: AppUser | null;
  /** True while the session is still resolving — don't treat `user: null` as signed out yet. */
  isPending: boolean;
};

/**
 * Current user + loading state. Same behavior in live preview and when deployed:
 *   - Auth enabled -> the real signed-in user; `user` is `null` while
 *                            the session resolves (`isPending: true`) and when
 *                            signed out (`isPending: false`). Session comes from
 *                            Better Auth `useSession()` → `/api/auth/get-session`
 *                            (cookie when deployed; bearer in live preview).
 *   - Auth disabled (`VITE_AUTH_ENABLED=false`) -> `DEV_USER`, never pending.
 *
 * Protect a route by waiting out `isPending` before acting on `user` —
 * redirecting on `user: null` alone bounces signed-in visitors to sign-in on
 * every hard reload:
 *
 *   import { RedirectToSignIn } from "@/lib/auth/gates";
 *   const { user, isPending } = useCurrentUserState();
 *   if (isPending) return null;              // still resolving — don't redirect yet
 *   if (!user) return <RedirectToSignIn />;  // definitely signed out
 *
 * `authEnabled` is a module-level constant fixed at load, so the guarded hook
 * call keeps a stable hook order across every render of a given component.
 */
const WHO = "porch-who";
let firstPending = 0;

function pendingTooLong() {
  if (!firstPending) firstPending = Date.now();
  return Date.now() - firstPending > 1200;
}

function rememberedUser(): AppUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(WHO);
    if (!raw) return null;
    const row = JSON.parse(raw) as Partial<AppUser>;
    if (!row.id) return null;
    return {
      id: row.id,
      displayName: row.displayName ?? null,
      primaryEmail: row.primaryEmail ?? null,
      profileImageUrl: row.profileImageUrl ?? null,
      isDevFallback: false,
    };
  } catch {
    return null;
  }
}

// 12 Dec 2026: who was signed in on this phone, kept so the app (My notebook) still opens with no
// data. Used only while the phone is offline; signing out (which needs data) clears it.
const LAST = "porch-who-last";
function offlineUser(): AppUser | null {
  if (typeof window === "undefined" || navigator.onLine !== false) return null;
  try {
    const row = JSON.parse(localStorage.getItem(LAST) ?? "null") as Partial<AppUser> | null;
    return row?.id ? { id: row.id, displayName: row.displayName ?? null, primaryEmail: row.primaryEmail ?? null, profileImageUrl: row.profileImageUrl ?? null, isDevFallback: false } : null;
  } catch {
    return null;
  }
}

/** 22 Dec 2026: who was signed in on this phone last time, shown while the server wakes up. */
function lastUser(): AppUser | null {
  if (typeof window === "undefined") return null;
  try {
    const row = JSON.parse(localStorage.getItem(LAST) ?? "null") as Partial<AppUser> | null;
    return row?.id ? { id: row.id, displayName: row.displayName ?? null, primaryEmail: row.primaryEmail ?? null, profileImageUrl: row.profileImageUrl ?? null, isDevFallback: false } : null;
  } catch {
    return null;
  }
}

/** Who this phone last showed (from before the phone-owner guard). */
function lastShown(): string {
  try {
    return (JSON.parse(localStorage.getItem(LAST) ?? "null") as { id?: string } | null)?.id ?? "";
  } catch {
    return "";
  }
}

function heldBySomeoneElse(userId: string): boolean {
  if (typeof window === "undefined") return false;
  const previous = phoneOwner() || lastShown();
  return Boolean(previous) && previous !== userId;
}

function remember(user: AppUser | null) {
  try {
    if (!user) localStorage.removeItem(LAST);
    else localStorage.setItem(LAST, JSON.stringify({ id: user.id, displayName: user.displayName, primaryEmail: null, profileImageUrl: user.profileImageUrl }));
  } catch {
    /* storage refused */
  }
  try {
    if (!user) sessionStorage.removeItem(WHO);
    else
      sessionStorage.setItem(
        WHO,
        JSON.stringify({
          id: user.id,
          displayName: user.displayName,
          primaryEmail: user.primaryEmail,
          profileImageUrl: user.profileImageUrl,
        }),
      );
  } catch {
    /* a private window can refuse the note */
  }
}

export function useCurrentUserState(): CurrentUserState {
  if (!authEnabled) return { user: DEV_USER, isPending: false };
  // eslint-disable-next-line react-hooks/rules-of-hooks -- authEnabled is constant for the app's lifetime
  const { data, isPending, error: failed, refetch } = authClient.useSession();
  // Only "no answer" or a server fault counts as waiting. "Not signed in" (401/403) is a real answer.
  const status = (failed as { status?: number } | null)?.status ?? 0;
  const error = failed && (status === 0 || status >= 500) ? failed : null;
  const live = data?.user;
  // 22 Dec 2026: while the sign-in check is slow (the server waking up after a quiet spell), the person
  // who was signed in on this phone stays signed in on screen, instead of seeing the Welcome page.
  const [held, setHeld] = useState<AppUser | null>(() => rememberedUser() ?? lastUser());
  const [, setTick] = useState(0);
  const user = live
    ? {
        id: live.id,
        displayName: live.name ?? null,
        primaryEmail: live.email ?? null,
        profileImageUrl: live.image ?? null,
        isDevFallback: false,
      }
    : null;
  useEffect(() => {
    askingServer();
    const timer = window.setTimeout(() => setTick(1), 1200);
    return () => window.clearTimeout(timer);
  }, []);
  // The sign-in check failed (not "signed out": no answer). Ask again by itself: every 2.5 s while the
  // server may still be waking, then every 15 s. Nobody is signed out because a request was slow.
  useEffect(() => {
    if (!error || live || navigator.onLine === false) return;
    const patient = stillPatient();
    if (patient) wakingSlowly();
    return after("auth:session-again", patient ? 2_500 : 15_000, () => void refetch());
  }, [error, live, refetch]);
  useEffect(() => {
    if (user || (!isPending && !error)) serverAnswered();
    if (user) {
      // 13 Dec 2026: a phone that held someone else's things wipes them and starts afresh first, so
      // nothing of the previous person can show (account-guard.ts).
      const id = user.id;
      void claimPhone(id, lastShown()).then((fresh) => {
        if (fresh) window.location.replace("/");
        else remember(user);
      });
      return;
    }
    if (!isPending) {
      // No data: that isn't signing out.
      if (navigator.onLine === false || error) return;
      remember(null);
      setHeld(null);
      return;
    }
    setHeld(rememberedUser());
    // (Not re-run when a check fails: a sign-in check cancelled by signing out must not claim the phone again.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.displayName, user?.primaryEmail, user?.profileImageUrl, isPending]);
  if (user) {
    firstPending = 0;
    // The phone still holds someone else's things: show the loading screen until they're wiped.
    if (heldBySomeoneElse(user.id)) return { user: null, isPending: true };
    return { user, isPending: false };
  }
  const noAnswerYet = isPending || Boolean(error);
  if (noAnswerYet && held) return { user: held, isPending: false };
  if (noAnswerYet && (!pendingTooLong() || (error && stillPatient()))) return { user: null, isPending: true };
  const away = offlineUser();
  if (away) return { user: away, isPending: false };
  return { user: null, isPending: false };
}

/**
 * Convenience view of `useCurrentUserState().user` for display (e.g.
 * `user?.displayName ?? "Guest"`). NOTE: `null` means *loading OR signed out* —
 * for redirects/guards use `useCurrentUserState()` and check `isPending`.
 */
export function useCurrentUser(): AppUser | null {
  return useCurrentUserState().user;
}
