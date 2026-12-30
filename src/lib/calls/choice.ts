// Calls on this phone (R7's calls: engine.ts and screens/calls/).
//
// 30 Dec 2026 (JT): the usual calls from Stage 8 (lib/porch/line-call.ts, its call screen and the
// Platform "Calls" switch) are removed after the new calls ran with no problems since 22 Dec. These
// few names stay so the frame, the call button and the Calls page keep one place to ask.
import { claimCalls, ringFromAlert, ringNow, startCall, useCalls } from "./engine";

/** The person signed in (the frame says who). */
export function claimForCalls(userId: string, _name: string) {
  claimCalls(userId);
}

/** Call someone. */
export function callPerson(userId: string, name: string, video: boolean) {
  void startCall(userId, name, video);
}

/** Someone is ringing this person: show the call. */
export function someoneRinging(fromAlert = false) {
  if (fromAlert) ringFromAlert();
  else ringNow();
}

/** Is a call going on this phone? */
export function useInCall(): boolean {
  return Boolean(useCalls().call);
}
