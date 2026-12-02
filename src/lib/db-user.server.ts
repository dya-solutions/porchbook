// Server only (see src/start.ts): who is signed in on this request, for the database lock.
import { auth } from "@/lib/auth/server";
import { runAsUser } from "@/lib/db";

export async function withDatabaseUser<T>(request: Request, next: () => Promise<T>): Promise<T> {
  let userId = "";
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    userId = session?.user?.id ?? "";
  } catch {
    userId = "";
  }
  return runAsUser(userId, next);
}
