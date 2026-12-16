# Porchbook foundations health check (13 Dec 2026)

> **16 Dec 2026:** JT chose option B. The rebuild is under way, area by area: see **REBUILD-PLAN.md**. R1 (the foundation: one shared data layer, one shared clock, the new frame, kind error handling with a problem log, new clean styles) is done. This file is rewritten at the end (R9).

Written for JT in plain words. It covers what the app is built on underneath: how it loads data and keeps it
fresh, what it keeps on the phone, the offline helper, loading and error messages, weak connections and
sign-ins that run out.

## 1. What was wrong, and what was fixed

### Account switching on one phone (the urgent one)

**What carried over from one person to the next on the same phone:**

| Kept on the phone | Personal? | Before | Now |
|---|---|---|---|
| A shared memory inside the app (the "Platform tab" count and a few other small lists) | Yes | Filed without saying whose it was, so after switching, John Travis saw John Traver's Platform tab | Filed under each person; nothing shows unless it's yours |
| About 60 saved items in the browser's storage (cached feed, events, devotion, join code, unsent notes, last screen, etc.) | Yes | Stayed after sign-out; the next person's screens briefly used them | Wiped on sign-out and on any account switch. Only phone settings stay (light/dark, colours, text size, reading look) |
| Notes written offline (My notebook) | Yes | Already filed per account | Still filed per account; never shown to anyone else; they stay safely on the phone for their owner |
| "Unsent notes" waiting for a signal | Yes | Shared box | Wiped on switch (it is sent first when the owner is online) |
| The offline helper's store (pages, app files, Bible) | Partly | Kept a copy of every page opened | Keeps only app files, the Bible and one blank start page. Anything else is wiped on switch |
| Offline books (PDFs saved for reading without signal) | Yes (church books) | Stayed | Wiped on switch |
| Short-term session memory ("who is signed in", alerts flag) | Yes | Stayed in the tab | Cleared |
| Phone alerts (push) | Yes | Kept going to the phone under the old person | Switched off on sign-out; the new person turns them on for themselves |
| The call line | Yes | Could stay claimed by the old person | Released on sign-out and claimed fresh by the new person |

**How it works now:** the phone remembers whose it is ("phone owner"). On sign-out, and also whenever a
*different* person signs in (even without signing out first), everything personal is wiped **before any
screen is drawn** for the new person, and the app starts again fresh. The new person never sees anything of
the previous one, not even for a second.

**The server refuses too:** every Platform action (counts, porches waiting, blocked attempts, approving or
refusing a church, acting as someone, storage, moving files, setting a church's storage) checks on the server
that you are a platform owner. The test signs in as a non-owner and tries all 11 of them: every one is
refused.

### Weak and dropped connections, and "couldn't load"

* **Before:** any request that hit a dropped signal failed at once, and screens said "Couldn't load your
  messages." with no way out except leaving the screen.
* **Now:**
  * With no signal, the app waits for the signal (up to 20 seconds) instead of failing.
  * If the connection drops in the middle of asking for something, it quietly tries once more when the signal
    is back. (It only does this when the request clearly never reached the server, so nothing is ever done
    twice.)
  * A screen that still can't load says so kindly ("Couldn't load your messages just now. Trying again…")
    and **tries again by itself** every few seconds, up to 4 times, and again when the signal returns.

### Sign-ins that run out

* **Before:** if your sign-in expired (or you signed out on another tab), screens just said they couldn't
  load.
* **Now:** the app notices, checks with the server, and takes you back to the welcome screen to sign in again.

### Speed (from the clean-up)

Several things that ran on every page and did nothing useful any more were removed: a "complaints" check on
every page, two radio checks on every "who's online" heartbeat, the old admin-tools checks in the account
menu, the porch-photo and header-photo lookups, the devotional voice warm-up, and the Android "peep hole".
The styles were also being downloaded **twice** on the first visit (once on their own and once more bundled
with the scripts); now once.

## 2. How much of the app is still the original code

Counting line by line, of the app's code that is still in use today (about **56,000 lines** after the
clean-up):

* **About 31,000 lines (56%) are still exactly as the original app had them.**
* **About 25,000 lines (44%) were written or rewritten in our stages.**

Almost entirely ours (good shape): the Offices, Manage, Platform, calls screens, the account guard, the
Read shelf, sign-in protection, porch separation (two churches), the new design layer.

Still mostly original, and the shakiest:

| Part | Original | Why it's shaky |
|---|---|---|
| The main data file (`api.ts`, 1,500 lines: messages, people, profiles, feed) | 90% | One huge file doing many jobs; each screen loads its own data its own way; no shared "keep up to date" layer |
| The Porch feed screen (`feed-view.tsx`, 1,500 lines) | 84% | Very long, many timers and hand-made caches |
| Calls (`line-call.ts`, 1,300 lines) | 77% | Complex, timing-sensitive, hard to test automatically; the calls server is outside this app |
| The frame around every screen (`frame.tsx`) | 55% | Everything hangs off it; it was the source of the "shows for a second" problems |
| Main styles (`styles.css`) | 95% | Old styling still underneath the new design; edits in one place can change another |
| Groups, Events, Transport, My 20s, Rhema, Bible reader, PDF books | 90–100% | Work today, but written in the original style (each screen fetching on its own, errors swallowed) |
| Sign-in plumbing (`auth/server.ts`, gate files) | 94–100% | Works and is well tested, but it is old code that handles passwords |

Signs of the original style still around: about **270 places that silently swallow an error** (the app
carries on as if nothing went wrong), **27 timers** checking things every few seconds, and **45 places that
save data on the phone**, each in its own way.

## 3. Top remaining risks

1. **No single data layer.** Each screen loads and caches its own data. That is why problems like "old
   person's data shows for a second" happen, and why fixes have to be made screen by screen.
2. **Errors that are swallowed.** Many failures are hidden instead of shown or retried. Some "nothing happens
   when I tap" reports will come from these.
3. **Calls.** The calls code is big and timing-sensitive, and the calls server is separate. Real-phone
   checking is the only proper test.
4. **Old styling underneath the new design.** It's smaller now (the main styles file went from 366 KB to
   144 KB), but changes still sometimes have side effects.
5. **The frame.** Every screen depends on it; it's still half original.
6. **Phone storage limits.** Offline books and the Bible use phone storage; on full phones the browser may
   clear it without warning.

## 4. My honest opinion: keep repairing, or rebuild?

**Recommendation: rebuild the screens on a clean foundation, one area at a time, keeping the server,
database and design as they are.** Don't throw everything away at once.

Why:

* The **database, the server-side checks and the two-church separation are solid** and well tested (the
  two-church test checks over 550 things). They don't need rebuilding.
* The **problems JT keeps hitting are all on the phone side**: screens loading in their own ways, hand-made
  caches, swallowed errors, timers. Repairing them one by one works but keeps finding new ones, because the
  root cause (no shared data layer) stays.
* **We now know exactly what Porchbook is** (BUILD-BRIEF.md, OFFICES.md, UX-RULES.md), so the design is a
  finished blueprint. That is the right moment to rebuild.

**Rough sizes:**

| Option | What it means | Rough size |
|---|---|---|
| A. Keep repairing | Fix each problem as it is found, screen by screen | Small per fix, but never-ending; about 20–30 more fix rounds like this one to reach "steady" |
| B. Rebuild the phone side area by area (recommended) | One shared data layer (load, keep fresh, retry, per-person storage), then rebuild each area on it: Porch feed, Messages, Read, Offices, Manage, Calls, People, Events | About 25,000–30,000 lines, 8–12 stages of the size we've been doing. The app keeps working the whole time: each area switches over when its new version passes the tests |
| C. Rebuild everything from zero | New app, new server code, move the data across | About 45,000–55,000 lines, the longest and riskiest; not needed, because the server side is sound |

## 5. Numbers from this clean-up

| | Before | After |
|---|---|---|
| Lines of code | 100,936 | 58,228 (−42%) |
| Code files | 427 | 274 |
| The frame around every screen (download) | 555 KB | 309 KB |
| The start-up download | 390 KB | 296 KB |
| Main styles | 366 KB | 132 KB (and no longer downloaded twice) |
| Server bundle | 14.3 MB | 11.7 MB |
| Files the app serves (pictures, videos, Bible) | 31.2 MB | 16.6 MB |
| Libraries | 65 + 17 | 24 + 16 |

The full list of what was removed is in CHANGES.md #50; what the on-hold features did is in ON-HOLD.md.
