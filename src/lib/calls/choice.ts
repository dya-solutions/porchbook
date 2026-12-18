// R7 (18 Dec 2026): which calls this phone uses.
//
// - "current": the calls in use since Stage 8 (lib/porch/line-call.ts and its call screen). The live site
//   keeps these until the new calls are proven on real phones.
// - "new": R7's rebuilt calls (engine.ts and screens/calls/).
//
// Everyone follows the Platform page's switch (a platform owner sets it; "current" until then). One
// phone can try the new calls on its own: open /calls?try=new on it (and /calls?try=current to go
// back). Both kinds speak the same language on the same call line, so a phone on the new calls and a
// phone on the current calls can call each other. A call that has started always finishes on the
// calls it started on.
import { useSyncExternalStore } from "react";
import { setting } from "@/lib/data/phone";
import { askLine, claimLine, openLine, ringHere, useLine } from "@/lib/porch/line-call";
import { answeringFromNotification } from "@/components/porch/call-screen";
import { claimCalls, ringFromAlert, ringNow, startCall, useCalls } from "./engine";

export type CallsEngine = "current" | "new";

const PHONE_KEY = "porch-calls-try";
let everyone: CallsEngine = "current";
const watchers = new Set<() => void>();
const tell = () => watchers.forEach((fn) => fn());

/** This phone's own choice (only when someone chose on this phone), else null. */
export function phoneChoice(): CallsEngine | null {
  const value = setting.get(PHONE_KEY);
  return value === "new" || value === "current" ? value : null;
}

/** Try the new calls on this phone only ("new"), or follow everyone again (null). */
export function choosePhoneCalls(choice: CallsEngine | null) {
  setting.set(PHONE_KEY, choice ?? "");
  tell();
}

/** What the Platform page chose for everyone (the frame learns it with the message check). */
export function setEveryonesCalls(choice: CallsEngine) {
  if (choice === everyone) return;
  everyone = choice;
  tell();
}

export function activeCalls(): CallsEngine {
  return phoneChoice() ?? everyone;
}

export function useActiveCalls(): CallsEngine {
  return useSyncExternalStore(
    (fn) => {
      watchers.add(fn);
      return () => {
        watchers.delete(fn);
      };
    },
    activeCalls,
    () => "current" as CallsEngine,
  );
}

let person = { id: "", name: "" };

/** The person signed in (the frame says who). */
export function claimForCalls(userId: string, name: string) {
  person = { id: userId, name };
  claimCalls(userId);
  if (activeCalls() === "current") claimLine(userId, name);
}

/** Call someone, on this phone's calls. */
export function callPerson(userId: string, name: string, video: boolean) {
  if (activeCalls() === "new") {
    void startCall(userId, name, video);
    return;
  }
  if (person.id) claimLine(person.id, person.name);
  askLine(userId, video, name);
}

/** Someone is ringing this person: join the line where the ring waits. */
export function someoneRinging(fromAlert = false) {
  if (activeCalls() === "new") {
    if (fromAlert) ringFromAlert();
    else ringNow();
    return;
  }
  if (person.id) claimLine(person.id, person.name);
  if (fromAlert) {
    answeringFromNotification();
    openLine(person.id);
  } else ringHere();
}

/** Is a call going on this phone (on either kind of calls)? */
export function useInCall(): boolean {
  const current = useLine();
  const fresh = useCalls();
  return Boolean(current.call || current.dialing || fresh.call);
}
