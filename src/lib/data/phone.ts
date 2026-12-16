// R1 (16 Dec 2026, REBUILD-PLAN.md rule 2): the one way to keep things on the phone.
//
// Personal things are filed under the person signed in ("porch-data:<their id>:<name>"), so one person's
// things are never read for another, even before the account guard (account-guard.ts) has wiped the
// phone. Phone settings that aren't personal (Light or Dark, text sizes) use `setting`, not this.

const PREFIX = "porch-data:";
let person = "";

/** Who is signed in on this phone now ("" = nobody). Set by the frame once the person is known. */
export function setPhonePerson(userId: string) {
  person = userId;
}

export function phonePerson() {
  return person;
}

function store(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

const keyFor = (name: string, who = person) => `${PREFIX}${who}:${name}`;

/**
 * The account guard (account-guard.ts) records whose things the phone holds. Nothing is read or kept
 * unless that is the person signed in here: after signing out (or another person signing in) an answer
 * still on its way can never be saved for the wrong person.
 */
function owned(box: Storage) {
  try {
    return Boolean(person) && box.getItem("porch-phone-owner") === person;
  } catch {
    return false;
  }
}

/** Read something kept for the person signed in (undefined when nothing is kept, or nobody is signed in). */
export function phoneGet<T>(name: string): T | undefined {
  const box = store();
  if (!box || !owned(box)) return undefined;
  const raw = box.getItem(keyFor(name));
  if (raw === null) return undefined;
  try {
    return (JSON.parse(raw) as { v: T }).v;
  } catch {
    box.removeItem(keyFor(name));
    return undefined;
  }
}

/** Keep something for the person signed in. Returns false when the phone refused (full, or private mode). */
export function phoneSet<T>(name: string, value: T): boolean {
  const box = store();
  if (!box || !owned(box)) return false;
  try {
    box.setItem(keyFor(name), JSON.stringify({ v: value }));
    return true;
  } catch {
    // The phone is full: make room by forgetting this person's oldest kept answers, then try once more.
    for (const key of Object.keys(box)) if (key.startsWith(keyFor("data/"))) box.removeItem(key);
    try {
      box.setItem(keyFor(name), JSON.stringify({ v: value }));
      return true;
    } catch {
      return false;
    }
  }
}

export function phoneForget(name: string) {
  store()?.removeItem(keyFor(name));
}

/** A phone setting that isn't personal (stays when the person changes). Never for personal things. */
export const setting = {
  get(name: string): string | null {
    try {
      return store()?.getItem(name) ?? null;
    } catch {
      return null;
    }
  },
  set(name: string, value: string) {
    try {
      store()?.setItem(name, value);
    } catch {
      /* the setting lasts for this visit */
    }
  },
};
