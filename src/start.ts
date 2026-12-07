import { createMiddleware, createStart } from "@tanstack/react-start";

/**
 * Porchbook, "Ready for real members" (item 1): the database lock needs to know who is asking on
 * EVERY request, not only in server functions: also the plain addresses that serve photos, files
 * and the "previously" video. This runs first for each request, finds the signed-in person from
 * the session, and every database query in that request then runs for them (db.ts runAsUser), so
 * the database itself returns only their church's private rows. Signed out: no church rows at all.
 */
const databaseKnowsWhoIsAsking = createMiddleware().server(async ({ next, request }) => {
  // 8 Dec 2026: before anything else, the server refuses unagreed outside addresses.
  await import("@/lib/outside-guard.server");
  // ONLY a `*.server` module here, so nothing of the sign-in system reaches the browser.
  const { withDatabaseUser } = await import("@/lib/db-user.server");
  return withDatabaseUser(request, async () => next());
});

export const startInstance = createStart(() => ({
  requestMiddleware: [databaseKnowsWhoIsAsking],
}));
