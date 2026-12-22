// R1 (16 Dec 2026): checks for the shared data layer (store.ts, phone.ts, live.ts).
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";

// A pretend phone storage (Node has none).
const box = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => (box.has(k) ? box.get(k)! : null),
  setItem: (k: string, v: string) => void box.set(k, String(v)),
  removeItem: (k: string) => void box.delete(k),
  clear: () => box.clear(),
  key: (i: number) => [...box.keys()][i] ?? null,
  get length() {
    return box.size;
  },
};
// Object.keys(localStorage) must list the keys, as in a browser.
(globalThis as { localStorage: Record<string, unknown> }).localStorage = new Proxy((globalThis as { localStorage: object }).localStorage, {
  ownKeys: () => [...box.keys()],
  getOwnPropertyDescriptor: (target, key) => (typeof key === "string" && box.has(key) ? { enumerable: true, configurable: true, value: box.get(key) } : Reflect.getOwnPropertyDescriptor(target, key)),
}) as unknown as Record<string, unknown>;

const { load, peek, subscribe, refreshData, resetData, retry, setData, setRetryDelaysForTests } = await import("./store.ts");
const { setPhonePerson, phoneGet, phoneSet, forgetOldVersion } = await import("./phone.ts");
const { every, after, stopAll, scheduled } = await import("./live.ts");
const { serverAnswered, resetWaking } = await import("./waking.ts");

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
console.warn = () => undefined; // the reports are expected here

afterEach(() => {
  // The server counts as awake in these tests (the waking-up test below sets this itself).
  serverAnswered();
  resetData();
  stopAll();
  box.clear();
  setPhonePerson("");
});

serverAnswered();
describe("shared data layer", () => {
  it("is patient while the server wakes up: no problem words for a slow first start", async () => {
    resetWaking(); // nothing has answered yet this visit
    setRetryDelaysForTests([60_000]);
    const stop = subscribe("wake1", () => undefined);
    let asked = 0;
    await load("wake1", async () => {
      asked += 1;
      throw new Error("Server is waking");
    }, { what: "the porch" });
    assert.equal(peek("wake1").status, "loading", "still loading, not a problem");
    assert.equal(peek("wake1").problem, null);
    assert.ok(scheduled().includes("retry:wake1"), "it tries again by itself");
    stop();
  });

  it("asks once when two screens ask the same question at the same time", async () => {
    let asked = 0;
    const loader = async () => {
      asked += 1;
      await wait(10);
      return 42;
    };
    const [a, b] = await Promise.all([load("q1", loader), load("q1", loader)]);
    assert.equal(asked, 1);
    assert.equal(a, 42);
    assert.equal(b, 42);
    assert.equal(peek("q1").status, "ready");
  });

  it("gives a fresh answer from memory, and asks again when told to", async () => {
    let asked = 0;
    const loader = async () => ++asked;
    await load("q2", loader);
    assert.equal(await load("q2", loader), 1);
    assert.equal(asked, 1);
    assert.equal(await load("q2", loader, { force: true }), 2);
  });

  it("turns a failure into kind words, never a thrown error", async () => {
    setRetryDelaysForTests([60_000]);
    const stop = subscribe("q3", () => undefined);
    const result = await load("q3", async () => {
      throw new Error("boom");
    }, { what: "your messages" });
    assert.equal(result, undefined);
    assert.equal(peek("q3").status, "problem");
    assert.match(peek("q3").problem ?? "", /Couldn't load your messages just now/);
    assert.ok(scheduled().includes("retry:q3"), "a retry is scheduled");
    stop();
  });

  it("keeps data on screen when a freshen fails", async () => {
    setRetryDelaysForTests([60_000]);
    let fail = false;
    const loader = async () => {
      if (fail) throw new Error("Failed to fetch");
      return "hello";
    };
    await load("q4", loader);
    fail = true;
    await load("q4", loader, { force: true });
    assert.equal(peek("q4").data, "hello");
    assert.equal(peek("q4").status, "ready");
    assert.match(peek("q4").problem ?? "", /No connection/);
  });

  it("Try again asks again and clears the problem", async () => {
    setRetryDelaysForTests([60_000]);
    let fail = true;
    await load("q5", async () => {
      if (fail) throw new Error("boom");
      return "ok";
    });
    fail = false;
    await retry("q5");
    assert.equal(peek("q5").status, "ready");
    assert.equal(peek("q5").problem, null);
  });

  it("retries by itself while someone is looking", async () => {
    setRetryDelaysForTests([1]);
    let calls = 0;
    const stop = subscribe("q6", () => undefined);
    await load("q6", async () => {
      calls += 1;
      if (calls === 1) throw new Error("boom");
      return "back";
    });
    await wait(2300); // the clock ticks once a second
    assert.equal(peek("q6").data, "back");
    stop();
  });

  it("a request that never answers becomes a problem with kind words, then is retried", async () => {
    setRetryDelaysForTests([1], 50);
    let calls = 0;
    const stop = subscribe("q-hang", () => undefined);
    await load("q-hang", () => {
      calls += 1;
      return calls === 1 ? new Promise<string>(() => undefined) : Promise.resolve("back");
    }, { what: "the Bible" });
    assert.equal(peek("q-hang").status, "problem");
    assert.match(peek("q-hang").problem ?? "", /The Bible is taking longer than usual/);
    await wait(2300);
    assert.equal(peek("q-hang").data, "back");
    setRetryDelaysForTests([2_000, 5_000, 15_000, 30_000, 60_000], 20_000);
    stop();
  });

  it("refreshData freshens what's on screen", async () => {
    let n = 0;
    const stop = subscribe("feed:a", () => undefined);
    await load("feed:a", async () => ++n);
    await refreshData("feed:");
    assert.equal(peek("feed:a").data, 2);
    stop();
  });

  it("setData changes an answer at once and tells the screens", async () => {
    let told = 0;
    const stop = subscribe("q7", () => (told += 1));
    setData<number[]>("q7", (old) => [...(old ?? []), 1]);
    assert.deepEqual(peek("q7").data, [1]);
    assert.ok(told >= 1);
    stop();
  });

  it("throws away an answer that arrives after the person changed", async () => {
    const pending = load("q8", async () => {
      await wait(20);
      return "Ann's";
    });
    resetData();
    await pending;
    assert.equal(peek("q8").data, undefined);
  });
});

describe("phone storage", () => {
  it("files things under the person signed in, and never reads them for someone else", () => {
    box.set("porch-phone-owner", "ann");
    setPhonePerson("ann");
    phoneSet("draft", "Ann's draft");
    assert.equal(phoneGet("draft"), "Ann's draft");
    box.set("porch-phone-owner", "ben");
    setPhonePerson("ben");
    assert.equal(phoneGet("draft"), undefined);
    setPhonePerson("");
    assert.equal(phoneSet("draft", "nobody"), false);
  });

  it("keeps nothing once the phone's owner has changed (signed out, or someone else)", () => {
    box.set("porch-phone-owner", "ann");
    setPhonePerson("ann");
    box.delete("porch-phone-owner"); // signed out: the account guard released the phone
    assert.equal(phoneSet("late answer", "Ann's"), false);
    assert.ok(![...box.keys()].some((k) => k.startsWith("porch-data:")));
  });

  it("shows a kept answer at once on the next visit", async () => {
    box.set("porch-phone-owner", "ann");
    setPhonePerson("ann");
    await load("kept", async () => "from server", { phone: true });
    resetData();
    let release!: () => void;
    const slow = new Promise<void>((r) => (release = r));
    const pending = load("kept", async () => {
      await slow;
      return "fresh";
    }, { phone: true });
    assert.equal(peek("kept").data, "from server");
    release();
    await pending;
    assert.equal(peek("kept").data, "fresh");
  });
});

describe("the shared clock", () => {
  it("runs a job shared by two screens once per beat, and stops when both have gone", async () => {
    let runs = 0;
    const stopA = every("count", 1000, () => (runs += 1));
    const stopB = every("count", 1000, () => (runs += 1));
    await wait(1150);
    assert.equal(runs, 1);
    stopA();
    assert.ok(scheduled().includes("count"));
    stopB();
    assert.ok(!scheduled().includes("count"));
  });

  it("runs a one-off job once", async () => {
    let runs = 0;
    after("once", 1, () => (runs += 1));
    await wait(2200);
    assert.equal(runs, 1);
    assert.ok(!scheduled().includes("once"));
  });

  it("after an update, nothing an older version kept shows (such as an old Platform tab)", () => {
    const phone = localStorage as unknown as Storage;
    phone.setItem("porch-build-seen", "old-build");
    phone.setItem("porch-look-v1", JSON.stringify({ owner: true }));
    phone.setItem("porch-data:u1:look", JSON.stringify({ owner: true }));
    phone.setItem("porch-mode-v1", "dark");
    phone.setItem("pb-notebook-v2:u1", "{}");
    const gone = forgetOldVersion(phone, "new-build");
    assert.deepEqual(gone.sort(), ["porch-data:u1:look", "porch-look-v1"]);
    assert.equal(phone.getItem("porch-look-v1"), null);
    assert.equal(phone.getItem("porch-mode-v1"), "dark");
    assert.equal(phone.getItem("pb-notebook-v2:u1"), "{}");
    assert.equal(phone.getItem("porch-build-seen"), "new-build");
    phone.setItem("porch-data:u1:look", "{}");
    assert.deepEqual(forgetOldVersion(phone, "new-build"), [], "the same version again forgets nothing");
  });
});
