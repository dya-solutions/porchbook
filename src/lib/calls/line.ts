// R7 (18 Dec 2026): this phone's place on Porchbook's call line (/api/line-relay), for the new calls.
//
// A phone joins the line only to make or answer a call, and leaves soon after: while nobody is calling,
// no phone asks the line anything, so the database can sleep. While on the line it collects its
// messages: every 0.7 s while a call is being set up, every 4 s during a call (8 s in the background).
//
// These are plain timers on purpose (like the notebook's): the shared clock ticks once a second, which
// would add up to a second to every step of setting up a call. They live only while the line is open.
import { reportProblem } from "@/lib/data/problems";
import type { LineMessage } from "./protocol";

type Reply = { session?: string; messages?: unknown[]; gone?: boolean; error?: string };

const QUICK = 700;
const CALM = 4000;
const CALM_HIDDEN = 8000;

async function post(body: Record<string, unknown>): Promise<Reply | "signed-out" | null> {
  try {
    const response = await fetch("/api/line-relay", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.status === 401) return "signed-out";
    if (!response.ok) return null;
    return (await response.json()) as Reply;
  } catch {
    // No data, or the server is waking up: the caller tries again.
    return null;
  }
}

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

export type LineEvents = {
  message: (message: LineMessage) => void;
  /** The line closed by itself: "replaced" (this account joined on a newer screen) or "lost". */
  closed: (why: "replaced" | "lost") => void;
};

export class Line {
  session = "";
  private outbox: LineMessage[] = [];
  private timer = 0;
  private closed = false;
  private busy = false;
  private again = false;
  private failures = 0;
  private quickUntil = 0;

  constructor(private events: LineEvents) {}

  /** Join the line. Resolves with the "registered" message, or null if the line can't be reached. */
  async open(): Promise<LineMessage | null> {
    // The server (or its database) may be waking up: keep trying for about half a minute.
    for (let tries = 0; tries < 12 && !this.closed; tries += 1) {
      const reply = await post({ op: "register" });
      if (this.closed) return null;
      if (reply === "signed-out") return null;
      if (reply?.session) {
        this.session = reply.session;
        this.quick();
        const messages = this.parse(reply.messages);
        const registered = messages.find((m) => m.type === "registered") ?? null;
        for (const message of messages) if (message.type !== "registered") this.events.message(message);
        this.schedule(0);
        return registered;
      }
      await wait(2500);
    }
    if (!this.closed) reportProblem("calls:line-open", new Error("The call line couldn't be reached"));
    return null;
  }

  get isOpen() {
    return Boolean(this.session) && !this.closed;
  }

  send(message: LineMessage) {
    if (this.closed) return;
    this.outbox.push(message);
    this.quick();
    this.schedule(0);
  }

  /** Collect quickly for a minute (a call is being set up, or something just happened). */
  quick(ms = 60_000) {
    this.quickUntil = Math.max(this.quickUntil, Date.now() + ms);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    window.clearTimeout(this.timer);
    if (this.session) void post({ op: "leave", session: this.session });
  }

  private parse(list: unknown): LineMessage[] {
    if (!Array.isArray(list)) return [];
    const out: LineMessage[] = [];
    for (const item of list) {
      try {
        const message = (typeof item === "string" ? JSON.parse(item) : item) as LineMessage;
        if (message && typeof message.type === "string") out.push(message);
      } catch (error) {
        reportProblem("calls:line-message", error);
      }
    }
    return out;
  }

  private schedule(ms: number) {
    if (this.closed) return;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.pump(), ms);
  }

  private async pump() {
    if (this.closed || !this.session) return;
    if (this.busy) {
      this.again = true;
      return;
    }
    this.busy = true;
    const out = this.outbox.splice(0);
    const reply = await post(out.length ? { op: "send", session: this.session, message: out } : { op: "poll", session: this.session });
    this.busy = false;
    if (this.closed) return;
    if (reply === "signed-out") return this.lost("lost");
    if (!reply) {
      // Weak or no data: keep the messages and try again; give up after about half a minute.
      this.outbox.unshift(...out);
      this.failures += 1;
      if (this.failures > 15) return this.lost("lost");
      this.schedule(2000);
      return;
    }
    this.failures = 0;
    const messages = this.parse(reply.messages);
    for (const message of messages) {
      if (message.type === "replaced") return this.lost("replaced");
      if (message.type !== "presence") this.quick();
      this.events.message(message);
    }
    if (reply.gone) return this.lost("lost");
    if (this.again || this.outbox.length) {
      this.again = false;
      this.schedule(0);
      return;
    }
    const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
    this.schedule(Date.now() < this.quickUntil ? QUICK : hidden ? CALM_HIDDEN : CALM);
  }

  private lost(why: "replaced" | "lost") {
    if (this.closed) return;
    this.closed = true;
    window.clearTimeout(this.timer);
    this.events.closed(why);
  }
}
