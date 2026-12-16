// R1 (16 Dec 2026, REBUILD-PLAN.md rule 4): the one shared clock. Nothing else in the app sets its own
// repeating timer. Anything that must stay live (unread counts, what's waiting, a retry after a failure)
// asks this clock.
//
// - It runs only while there is something to run, with one ticking timer for everything.
// - While Porchbook is not on screen, repeating jobs slow down (or pause), and they catch up as soon as
//   the phone shows Porchbook again or the connection comes back.
// - A job registered twice under the same name runs once (two screens showing the same count share it).

type Job = {
  run: () => void;
  /** How often while Porchbook is on screen (ms). 0 = once. */
  every: number;
  /** How often while it's in the background (ms); 0 = paused in the background. */
  hidden: number;
  next: number;
  users: number;
};

const jobs = new Map<string, Job>();
let ticker: ReturnType<typeof setInterval> | null = null;
let watching = false;
const TICK = 1000;

const onScreen = () => typeof document === "undefined" || document.visibilityState !== "hidden";
const online = () => typeof navigator === "undefined" || navigator.onLine !== false;

function runSafely(name: string, job: Job) {
  try {
    job.run();
  } catch (error) {
    // A job must never stop the clock. Report it, keep going.
    void import("./problems").then(({ reportProblem }) => reportProblem(`live:${name}`, error));
  }
}

function tick() {
  const now = Date.now();
  const shown = onScreen();
  for (const [name, job] of [...jobs]) {
    if (now < job.next) continue;
    if (!shown && job.every > 0 && job.hidden === 0) continue;
    if (!online() && job.every > 0) continue;
    if (job.every === 0) jobs.delete(name);
    else job.next = now + (shown ? job.every : job.hidden);
    runSafely(name, job);
  }
  if (jobs.size === 0) stopTicker();
}

/** Porchbook is back on screen, or the connection is back: anything overdue runs now. */
function catchUp() {
  if (!onScreen() || !online()) return;
  const now = Date.now();
  for (const job of jobs.values()) if (job.every > 0 && job.next - now > TICK) job.next = Math.min(job.next, now);
  tick();
}

function startTicker() {
  if (ticker === null) ticker = setInterval(tick, TICK);
  if (!watching && typeof window !== "undefined") {
    watching = true;
    document.addEventListener("visibilitychange", catchUp);
    window.addEventListener("online", catchUp);
  }
}

function stopTicker() {
  if (ticker !== null) clearInterval(ticker);
  ticker = null;
}

export type LiveOptions = {
  /** How often while it's in the background (ms). Default: six times slower. 0 = paused in the background. */
  hidden?: number;
  /** Run once straight away too (default false). */
  now?: boolean;
};

/**
 * Run `run` every `every` ms while Porchbook is on screen. Returns a stop function. Registering the same
 * `name` again shares the job (it stops when the last user stops).
 */
export function every(name: string, ms: number, run: () => void, options: LiveOptions = {}): () => void {
  const existing = jobs.get(name);
  if (existing && existing.every > 0) {
    existing.users += 1;
    existing.run = run;
  } else {
    jobs.set(name, { run, every: ms, hidden: options.hidden ?? ms * 6, next: Date.now() + (options.now ? 0 : ms), users: 1 });
    startTicker();
    if (options.now) tick();
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    const job = jobs.get(name);
    if (!job) return;
    job.users -= 1;
    if (job.users <= 0) jobs.delete(name);
  };
}

/** Run `run` once, after `ms` (replaces an earlier one with the same name). Returns a cancel function. */
export function after(name: string, ms: number, run: () => void): () => void {
  jobs.set(name, { run, every: 0, hidden: 0, next: Date.now() + ms, users: 1 });
  startTicker();
  return () => {
    const job = jobs.get(name);
    if (job && job.every === 0 && job.run === run) jobs.delete(name);
  };
}

/** Stop everything (signing out; tests). */
export function stopAll() {
  jobs.clear();
  stopTicker();
}

/** For tests and the problem screen: what's scheduled. */
export function scheduled(): string[] {
  return [...jobs.keys()];
}
