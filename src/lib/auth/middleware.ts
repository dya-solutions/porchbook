import { createMiddleware } from "@tanstack/react-start";

/**
 * Auth middleware for server functions — the standard way to get the caller's
 * verified user id. When deployed the session cookie is same-origin and rides
 * along automatically. In the live preview the client also forwards the bearer
 * token (partitioned cookies) via the `.client` hook below — call sites do not
 * thread it themselves.
 *
 *   import { createServerFn } from "@tanstack/react-start";
 *   import { getSql } from "@/lib/db";
 *   import { authMiddleware } from "@/lib/auth/middleware";
 *
 *   export const listTodos = createServerFn({ method: "GET" })
 *     .middleware([authMiddleware])
 *     .handler(async ({ context }) => {
 *       const sql = await getSql();
 *       return sql`select * from todos where user_id = ${context.userId}`;
 *     });
 *
 * Signed out with auth on (live preview included) -> throws `UnauthorizedError`
 * (see `verify.server.ts`). With auth disabled (`VITE_AUTH_ENABLED=false`, the
 * shipped default) it resolves the shared dev user — but throws instead when a
 * `DATABASE_URL` is also set, so an app without sign-in must not use this at
 * all. On the auth-on path, use it on every server function that touches
 * per-user data and scope every query by `context.userId`.
 */
export const authMiddleware = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    // Live preview (partitioned iframe): the session rides a bearer token, not a
    // cookie, so forward it to the server. Null when deployed (cookie auth), so
    // this is a no-op there.
    const { getBearerToken } = await import("./client");
    const { waitForSignal, droppedConnection, signInEnded } = await import("./connection");
    const send = () => next({ sendContext: { bearerToken: getBearerToken() ?? undefined } });
    // 13 Dec 2026 (health check): with no signal, wait for it (up to 20 s) instead of failing at once.
    await waitForSignal();
    const started = Date.now();
    try {
      return await send();
    } catch (error) {
      // The sign-in ended (expired, or signed out on another tab): the app goes back to Log in.
      if (signInEnded(error)) throw error;
      // A quick network failure means the request never reached the server: try once more when
      // the signal is back. (Slow failures are not retried: the server may already have acted.)
      if (!droppedConnection(error) || Date.now() - started > 4000) throw error;
      await waitForSignal();
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return send();
    }
  })
  .server(async ({ next, context }) => {
    // ONLY import `*.server` modules here. This file is dual client/server
    // (bearer hook on the client). A plain `./isolation` path was renamed to
    // `isolation.server.ts` — keep this import in sync so image `tsc` resolves
    // it, and so Vite does not ship `@tanstack/react-start/server` to the browser.
    const { assertSameSiteRequest } = await import("./isolation.server");
    const { requireUserId } = await import("./verify.server");
    // Reject scripted cross-site/sibling requests before touching per-user data.
    assertSameSiteRequest();
    const userId = await requireUserId(context.bearerToken);
    // Porchbook (the database lock): every query in this request runs for this person, so the
    // database itself returns only their church's private rows.
    const { runAsUser } = await import("@/lib/db");
    return runAsUser(userId, () => next({ context: { userId } }));
  });
