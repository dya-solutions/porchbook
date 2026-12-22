import { pendingMigrations } from "../../scripts/migration-plan.mjs";
import { markSetupDone } from "@/lib/setup-state";

/** Which database backend is active. */
export type DbSource = "neon" | "pglite";

// Vercel's Neon integration names the variable after the chosen prefix
// (e.g. DATABASE_DATABASE_URL or DATABASE_POSTGRES_URL). Find whichever exists.
if (typeof process !== "undefined") (() => {
  const env = process.env as Record<string, string | undefined>;
  const val = (k: string) => env[k]?.trim();
  if (val("DATABASE_URL")) return;
  const keys = Object.keys(env).filter((k) => /^postgres(ql)?:\/\//.test(val(k) ?? ""));
  const pick =
    keys.find((k) => /DATABASE_URL$/.test(k)) ??
    keys.find((k) => /POSTGRES_URL$/.test(k)) ??
    keys.find((k) => /_URL$/.test(k)) ??
    keys[0];
  if (pick) env.DATABASE_URL = val(pick);
})();

// An empty/whitespace DATABASE_URL (an easy misconfig in deploy UIs) must mean
// "unset" — otherwise production would silently run on the PGLite fallback.
const rawDatabaseUrl =
  typeof process !== "undefined" ? process.env.DATABASE_URL : undefined;
const databaseUrl =
  rawDatabaseUrl && rawDatabaseUrl.trim() ? rawDatabaseUrl : undefined;

/**
 * Active backend: real **Neon** when `DATABASE_URL` is set (deployed / configured
 * sandbox), otherwise a local embedded **PGLite** (Postgres compiled to WASM) so
 * the app has a working database even with nothing configured — the live preview
 * included. Swap in Neon later by just setting `DATABASE_URL`; no code changes.
 */
export const dbSource: DbSource = databaseUrl ? "neon" : "pglite";

/**
 * Minimal shared SQL surface, satisfied by both Neon and PGLite. Both the
 * tagged-template and `.query()` forms resolve to an array of row objects:
 *
 *   const sql = await getSql();
 *   const rows = await sql`select * from todos where id = ${id}`; // parameterized
 *   const rows2 = await sql.query("select * from todos where id = $1", [id]);
 */
export interface Sql {
  <T = Record<string, unknown>>(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<T[]>;
  query<T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<T[]>;
}

/**
 * Init state lives on globalThis as promises: dev HMR creates new instances of
 * this module, and two instances racing module-level state would open a second
 * pool or run two concurrent PGLite migration passes (whose duplicate
 * `_migrations` insert rejects — and would get memoized, poisoning every later
 * `getSql()`). A failed init clears its slot so the next call retries.
 */
const globalRef = globalThis as typeof globalThis & {
  __pgSqlPromise__?: Promise<Sql>;
  __pgliteInstance__?: Promise<import("@electric-sql/pglite").PGlite>;
  __pgliteMigrateChain__?: Promise<void>;
};

/**
 * Result-type parity: Postgres sends every value as text plus a type OID — the
 * JS value is the DRIVER's parsing choice, and pg and PGLite disagree (pg:
 * int8 -> string, date -> local-midnight Date; PGLite: int8 -> BigInt, which
 * JSON.stringify rejects, date -> UTC Date). Normalize both so preview and
 * production return identical, JSON-safe shapes:
 *   int8/bigint (incl. count(*)) -> number (past 2^53 loses precision — cast
 *                                   `::text` if you ever need huge integers)
 *   date                         -> 'YYYY-MM-DD' string
 *   interval                     -> Postgres interval text
 * numeric already comes back as a string on both (arbitrary precision).
 */
const OID_INT8 = 20;
const OID_DATE = 1082;
const OID_INTERVAL = 1186;
const identity = (v: string) => v;

type Run = <T>(text: string, params: unknown[]) => Promise<T[]>;

/** Wrap a query runner in the tagged-template + `.query()` `Sql` surface. */
function toSql(run0: Run): Sql {
  const run: Run = (text, params) => {
    if (!databaseLockReady) setupStatements += 1;
    return run0(text, params);
  };
  const sql = (async <T = Record<string, unknown>>(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<T[]> => {
    // Rebuild with $1, $2, … placeholders so values stay parameterized.
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run<T>(text, values);
  }) as unknown as Sql;
  sql.query = <T = Record<string, unknown>>(text: string, params: unknown[] = []) =>
    run<T>(text, params);
  return sql;
}

/**
 * Porchbook, "Ready for real members" (item 1): the database lock.
 *
 * Every ordinary query runs as the limited role `porch_app`, inside a tiny transaction that also
 * tells the database WHO is asking (`app.user_id`, the signed-in person). Row-level security
 * policies on every church-private table (porch-foundation.ts: porch_lock) then return only that
 * person's church's rows, even if a line of code forgets to check. Set-up statements (create,
 * alter, …) and the start-up itself run as the database's owner, which the policies don't limit.
 *
 * Who is asking comes from the request: authMiddleware calls runAsUser(userId, …). Code that must
 * work across churches on purpose (the platform owner declining a porch, the test helper) wraps
 * itself in asOwner(…).
 */
type DbAsk = { userId?: string; owner?: boolean };
type Als = { getStore(): DbAsk | undefined; run<R>(store: DbAsk, fn: () => R): R };
const alsRef = globalThis as typeof globalThis & { __porchDbAls__?: Als };
async function als(): Promise<Als> {
  if (!alsRef.__porchDbAls__) {
    const { AsyncLocalStorage } = await import("node:async_hooks");
    alsRef.__porchDbAls__ ??= new AsyncLocalStorage<DbAsk>() as unknown as Als;
  }
  return alsRef.__porchDbAls__;
}
/** Run `fn` with the database knowing who is asking (so it returns only their church's rows). */
export async function runAsUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  return (await als()).run({ userId }, fn);
}
/** Run `fn` as the database's owner: only for work that must cross churches on purpose. */
export async function asOwner<T>(fn: () => Promise<T>): Promise<T> {
  return (await als()).run({ owner: true }, fn);
}
const SETUP_STATEMENT = /^\s*(create|alter|do|drop|comment|grant|revoke)\b/i;
/** The lines that switch a transaction to the limited role for one person (ids are checked first). */
function askAs(): string | null {
  const store = alsRef.__porchDbAls__?.getStore();
  if (store?.owner) return null;
  const id = (store?.userId ?? "").replace(/[^A-Za-z0-9_-]/g, "");
  return `set local role porch_app; select set_config('app.user_id', '${id}', true);`;
}

/** A set-up statement (create/alter/do…) that lost a race with another copy of the app. */
function isSetupRace(text: string, err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  // 9 Dec 2026: during start-up every step is set-up (including "select porch_lock(…)", which
  // switches on a table's church lock), so a lost race is retried there too.
  // 17 Dec 2026: the church-tagging helpers ("select porch_tag(…)") set up triggers too, and are safe to
  // repeat, so "already exists" from a copy starting at the same moment is retried during start-up as well.
  if (!databaseLockReady && (code === "XX000" || code === "40P01" || code === "42710" || code === "42P07" || code === "23505")) return true;
  if (!/^\s*(create|alter|do|drop|comment|grant)\b/i.test(text)) return false;
  // 23505: two copies wrote the same catalog row; 42P07/42710: "already exists";
  // XX000 "tuple concurrently updated"; 40P01 deadlock.
  return code === "23505" || code === "42P07" || code === "42710" || code === "XX000" || code === "40P01";
}

function createNeonSql(): Promise<Sql> {
  // 16 Dec 2026 (JT: no script or test may write to the LIVE database): the app only ever uses a
  // database that isn't on this computer when it runs on Vercel. Anywhere else (a dev server, a test, a
  // picture tool) it refuses to start, so nothing run here can change the live data through the app.
  if (!process.env.VERCEL && !/^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)[:/]/.test(databaseUrl ?? "")) {
    return Promise.reject(new Error("LIVE GUARD: this computer may not run the app against the live database. Leave DATABASE_URL empty (the local test database is used)."));
  }
  globalRef.__pgSqlPromise__ ??= (async () => {
    // Regular Postgres driver: node-postgres (`pg`) — works directly with Neon's
    // pooled endpoint. One pool per process; warm serverless instances reuse it.
    const { Pool, types } = await import("pg");
    types.setTypeParser(OID_INT8, Number);
    types.setTypeParser(OID_DATE, identity);
    types.setTypeParser(OID_INTERVAL, identity);
    const pool = new Pool({ connectionString: databaseUrl });
    await migrateNeon(pool);
    return toSql(async <T>(text: string, params: unknown[]) => {
      // The database lock: ordinary queries run as the limited role, for the person asking.
      const ask = SETUP_STATEMENT.test(text) || !databaseLockReady ? null : askAs();
      if (ask) {
        const client = await pool.connect();
        try {
          await client.query(`begin; ${ask}`);
          const res = await client.query(text, params);
          await client.query("commit");
          return res.rows as T[];
        } catch (err) {
          await client.query("rollback").catch(() => undefined);
          throw err;
        } finally {
          client.release();
        }
      }
      // Online, two copies of the app can start at the same moment and set up the same
      // table or function together; Postgres then refuses one of them. The setup is safe
      // to repeat, so wait a moment and try again instead of failing the visit.
      for (let attempt = 0; ; attempt += 1) {
        try {
          const res = await pool.query(text, params);
          return res.rows as T[];
        } catch (err) {
          if (attempt >= 4 || !isSetupRace(text, err)) throw err;
          await new Promise((resolve) => setTimeout(resolve, 150 + Math.random() * 350 * (attempt + 1)));
        }
      }
    });
  })().catch((err) => {
    globalRef.__pgSqlPromise__ = undefined;
    throw err;
  });
  return globalRef.__pgSqlPromise__;
}

/**
 * Apply migrations/*.sql to Neon on first connection. Self-hosted deploys ship a
 * prebuilt bundle, so the build-time `db:migrate` step may never run. A
 * Postgres advisory lock keeps concurrent cold starts from double-applying.
 */
async function migrateNeon(pool: import("pg").Pool): Promise<void> {
  const migrations = import.meta.glob("/migrations/*.sql", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;
  await pool.query(
    "create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const done = (await pool.query<{ name: string }>("select name from _migrations")).rows.map(
    (r) => r.name,
  );
  const pending = pendingMigrations(Object.keys(migrations), done);
  // Fast path: nothing to do, no lock taken. (Neon's pooled endpoint runs in
  // transaction mode, so only transaction-scoped locks are safe there.)
  if (pending.length === 0) return;
  const client = await pool.connect();
  try {
    for (const { name, path } of pending) {
      try {
        await client.query("begin");
        await client.query("select pg_advisory_xact_lock(727275)");
        const already = await client.query("select 1 from _migrations where name = $1", [name]);
        if (already.rowCount) {
          await client.query("commit");
          continue;
        }
        await client.query(migrations[path]);
        await client.query("insert into _migrations (name) values ($1)", [name]);
        await client.query("commit");
        console.log(`[migrate] applied ${name}`);
      } catch (err) {
        await client.query("rollback").catch(() => undefined);
        console.error(`[migrate] error applying ${name}`);
        throw err;
      }
    }
  } finally {
    client.release();
  }
}

async function createPgliteSql(): Promise<Sql> {
  // Embedded Postgres, imported on demand so it never loads on the Neon path.
  // One instance per process, shared across HMR module instances.
  // Porchbook: it is saved in a folder on this computer (`.local-db`, or the folder named
  // in PORCH_LOCAL_DB), so accounts and posts survive restarts. Delete the folder to start empty.
  globalRef.__pgliteInstance__ ??= (async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    const dataDir = (process.env.PORCH_LOCAL_DB || "").trim() || ".local-db";
    // The two-church test (PORCH_DB_LIKE_NEON=1, a fresh throwaway database) connects as an account
    // shaped like Neon's `neondb_owner`: not all-powerful, but it owns the tables, may create
    // accounts and skips row security. So a permission problem that would break porchbook.app (like
    // the 2 December "permission denied to set role") fails the test first. JT's own local database
    // keeps the all-powerful account, since its tables already belong to it.
    const likeNeon = process.env.PORCH_DB_LIKE_NEON === "1";
    if (likeNeon) {
      const setup = new PGlite({ dataDir });
      await setup.waitReady;
      await setup.exec(`
        do $$ begin
          if not exists (select 1 from pg_roles where rolname = 'porch_owner') then
            create role porch_owner login createrole bypassrls nosuperuser;
          end if;
        end $$;
        alter schema public owner to porch_owner;
      `);
      await setup.close();
    }
    const pg = new PGlite({
      dataDir,
      ...(likeNeon ? { username: "porch_owner" } : {}),
      parsers: {
        [OID_INT8]: Number,
        [OID_DATE]: identity,
        [OID_INTERVAL]: identity,
      },
    });
    await pg.waitReady;
    await pg.exec(
      "create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    return pg;
  })().catch((err) => {
    globalRef.__pgliteInstance__ = undefined;
    throw err;
  });
  const pg = await globalRef.__pgliteInstance__;

  // Apply migrations/ (the single schema source) so preview matches production.
  // SQL is inlined by the bundler via import.meta.glob (no runtime fs); applied
  // files are tracked in _migrations. The glob does not descend, so the opt-in
  // auth schema under migrations/auth/ stays out. Runs once per module instance
  // — so an HMR reload after adding a migration file applies it live — with
  // passes serialized on a global chain so concurrent callers never
  // double-apply.
  const migrate = async (): Promise<void> => {
    const migrations = import.meta.glob("/migrations/*.sql", {
      query: "?raw",
      import: "default",
      eager: true,
    }) as Record<string, string>;
    const doneRows = await pg.query<{ name: string }>(
      "select name from _migrations",
    );
    const done = doneRows.rows.map((r) => r.name);
    for (const { name, path } of pendingMigrations(Object.keys(migrations), done)) {
      // Apply + record atomically (parity with scripts/migrate.mjs) so a failed
      // statement can't leave a file half-applied but untracked.
      await pg.transaction(async (tx) => {
        await tx.exec(migrations[path]);
        await tx.query("insert into _migrations (name) values ($1)", [name]);
      });
    }
  };
  const pass = (globalRef.__pgliteMigrateChain__ ?? Promise.resolve())
    .catch(() => undefined) // an earlier failed pass must not wedge the chain
    .then(migrate);
  globalRef.__pgliteMigrateChain__ = pass;
  await pass;

  return toSql(async <T>(text: string, params: unknown[]) => {
    // The database lock (see askAs): one small transaction per ordinary query.
    const ask = SETUP_STATEMENT.test(text) || !databaseLockReady ? null : askAs();
    if (ask) {
      return pg.transaction(async (tx) => {
        await tx.exec(ask);
        return (await tx.query<T>(text, params)).rows;
      });
    }
    const result = await pg.query<T>(text, params);
    return result.rows;
  });
}

/** The lock switches on once start-up has made the limited role and the policies. */
let databaseLockReady = false;

/**
 * 22 Dec 2026 (JT: "pages take about 10 seconds after a quiet spell"): the database set-up (tables,
 * church tagging and locks, the owner list, every screen's own set-up) runs ONCE PER UPDATE: during
 * Vercel's build (scripts/setup-on-update.mjs), or else on the first wake after an update. It then
 * leaves a stamp with the update's number, and every later wake only reads that stamp (one quick
 * question) instead of sending hundreds of set-up statements to the database.
 */
export { setupDone } from "@/lib/setup-state";
const SETUP_STAMP = "setup-build";
const thisBuild = (): string => (typeof __PORCH_BUILD__ === "string" ? __PORCH_BUILD__ : "dev");
let setupStatements = 0;

let sqlPromise: Promise<Sql> | null = null;

const upFor = () => (typeof process !== "undefined" && process.uptime ? `${Math.round(process.uptime() * 1000)} ms` : "?");

async function createSql(): Promise<Sql> {
  if (typeof window !== "undefined") {
    throw new Error(
      "@/lib/db is server-only — call getSql() from a createServerFn handler " +
        "or a server route loader, never from client code.",
    );
  }
  const woke = Date.now();
  const sql = await (dbSource === "neon" ? createNeonSql() : createPgliteSql());
  const connected = Date.now();
  // Already set up at this update? (One quick question; the table is missing on a brand-new database.)
  const stamp = await sql
    .query<{ value: string }>("select value from platform_flags where name = $1", [SETUP_STAMP])
    .then((rows) => rows[0]?.value ?? "")
    .catch(() => "");
  const checked = Date.now();
  if (stamp === thisBuild()) {
    markSetupDone();
    databaseLockReady = true;
    console.log(`[wake] database ready in ${checked - woke} ms (connect ${connected - woke} ms, stamp check ${checked - connected} ms); set-up already done at this update. Server up ${upFor()}.`);
    return sql;
  }
  // Porchbook: porches, porch admins and platform owners first, then every screen's own set-up.
  // Start-up runs as the owner (it sets up tables, the limited role and the policies).
  setupStatements = 0;
  await asOwner(async () => {
    const { setupPorches } = await import("@/lib/porch/porch-foundation");
    await setupPorches(sql);
    // Server only (the phone's copy of this file never includes the set-up list).
    if (import.meta.env.SSR) {
      const { setupEverything } = await import("@/lib/porch/setup-all.server");
      await setupEverything(sql);
    }
    await sql.query(
      "insert into platform_flags (name, value, set_by, set_at) values ($1, $2, 'update', now()) on conflict (name) do update set value = excluded.value, set_by = excluded.set_by, set_at = now()",
      [SETUP_STAMP, thisBuild()],
    );
  });
  markSetupDone();
  databaseLockReady = true;
  console.log(`[wake] database set up for this update in ${Date.now() - checked} ms (${setupStatements} statements; connect ${connected - woke} ms). Server up ${upFor()}.`);
  return sql;
}

/**
 * Get the shared, **server-only** SQL client. Neon when `DATABASE_URL` is set,
 * otherwise the local PGLite fallback. Memoized — safe to call per request.
 *
 * Schema comes from `migrations/*.sql`, auto-applied before the first query on
 * both backends — define tables there, never inline in server functions.
 */
export function getSql(): Promise<Sql> {
  sqlPromise ??= createSql().catch((err) => {
    sqlPromise = null; // don't memoize failures — let the next call retry
    throw err;
  });
  return sqlPromise;
}

/**
 * The shared PGLite instance (preview only), with `migrations/*.sql` applied.
 * Lets Better Auth persist to the SAME embedded DB as app data in preview (via a
 * Kysely dialect). Throws when `DATABASE_URL` is set (that path uses Neon).
 */
export async function getPglite(): Promise<import("@electric-sql/pglite").PGlite> {
  if (dbSource !== "pglite") {
    throw new Error("getPglite() is only available on the PGLite fallback (no DATABASE_URL)");
  }
  await getSql();
  const pg = await globalRef.__pgliteInstance__;
  if (!pg) throw new Error("PGLite instance failed to initialize");
  return pg;
}

/**
 * Finish DB bootstrap before the server handles traffic.
 *
 * - **PGLite** (preview / no `DATABASE_URL`): open the in-memory DB and apply
 *   `migrations/*.sql`. Idempotent — concurrent callers share one promise.
 * - **Neon**: no-op (pool is created lazily on first query).
 *
 * Vite `configureServer` awaits this at dev startup; production imports of this
 * module kick it off immediately (see bottom of file).
 */
export function ensureDbReady(): Promise<void> {
  // Both backends: getSql() applies pending migrations before resolving.
  return getSql().then(() => undefined);
}

// Server-only eager start: kick PGLite bootstrap as soon as this module loads in
// Node. Client bundles never hit this path (`getSql` throws in the browser).
const globalBoot = globalThis as typeof globalThis & {
  __pgBootstrapPromise__?: Promise<void>;
};
if (typeof window === "undefined" && dbSource === "pglite") {
  globalBoot.__pgBootstrapPromise__ ??= ensureDbReady().catch((err) => {
    globalBoot.__pgBootstrapPromise__ = undefined;
    console.error("[db] PGLite bootstrap failed:", err);
    throw err;
  });
}
