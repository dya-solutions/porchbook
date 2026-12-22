// 22 Dec 2026: "the database is already set up for this update" (set by db.ts after its stamp check or
// the once-per-update set-up). In its own tiny file so screens' modules can ask without pulling the
// database code into the phone's copy of the app.
let done = false;

/** True when the database was already set up for this update: the screens' own set-up is skipped. */
export function setupDone(): boolean {
  return done;
}

/** db.ts only. */
export function markSetupDone() {
  done = true;
}
