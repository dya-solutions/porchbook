# Porchbook rebuild plan (option B)

Agreed with JT on 16 December 2026, after HEALTH.md. **We keep the server and the database** (they are
in good shape and checked by the two-church test) and **rebuild the phone side area by area on one
clean shared foundation.** No new features until this is finished.

This file says: the rules every rebuilt area follows, the stages in order, how each area switches over
while the live site keeps working, and how to undo a stage.

---

## 1. The rules for every rebuilt area

An area is only "rebuilt" when all of these are true. A stage isn't finished until its area passes them.

1. **No original code left in it.** Every screen, part and style the area uses is written fresh on the
   new foundation. Old files the area used are deleted in the same stage (unless another area that
   isn't rebuilt yet still uses them; then they're listed as "still used by …" and go with that area).
2. **One shared data layer** (`src/lib/data/`). Every screen loads, keeps fresh, retries and stores on
   the phone through it:
   - `useData(key, load, options)`: one answer per question, shared by every screen that asks; shown at
     once from memory or the phone, then freshened; retried by itself after a failure.
   - `refreshData(prefix)` after a change, so every screen showing that data updates.
   - `phone` (phone storage): everything kept on the phone is filed **under the person signed in**,
     and wiped when someone else signs in on that phone.
   - **No screen calls the server in its own `useEffect`, keeps its own cache, or writes to
     localStorage itself.**
3. **No swallowed errors.** No `.catch(() => undefined)`. Every failure is either shown kindly with a
   way forward ("Couldn't load your messages just now. Trying again…" plus **Try again**), retried by
   the data layer, or reported (`reportProblem`), and usually all three. Actions say "Saved"/"Sent" or
   show a clear error with what to do.
4. **No stray timers.** No `setInterval` in screens. Anything that must stay live (unread counts,
   who's online, what's waiting) uses the one shared clock (`src/lib/data/live.ts`): it runs only
   while Porchbook is on screen (slower in the background), catches up when the phone comes back or
   the data returns, and stops when the screen closes.
5. **UX-RULES.md**: Back and Cancel, nothing covers the bars, scrolls to the end, finger-sized, never
   blank (helpful empty screens, grey loading shapes), always answers.
6. **BRAND.md and design-reference/**: olive frame, the church's accent for its own touches only,
   Fredoka titles, Source Sans 3 text, the agreed screen designs.
7. **Phone, tablet and desktop**: 360 px, 430 px, 768 px and 1440 px. Reading screens in a centred
   column on big screens; lists with a detail side by side.
8. **Light and Dark**, and large text (text wraps; no fixed heights around text).
9. **New clean styles only** (`src/porch.css` and the area's own section in it). The area's rules are
   removed from the old `styles.css` / `pb.css` in the same stage.
10. **Tested**: the two-church test passes (privacy and church separation first), plus new checks for
    the area; `npm test`, build and type check pass; the area's part of PHONE-CHECKLIST.md is checked
    on a real phone by JT.

---

## 2. The stages, in order

The order JT suggested, with two changes (explained after the list).

| Stage | Area | Replaces (old code that goes) | Done when |
| --- | --- | --- | --- |
| **R1** | **Foundation**: the shared data layer, the frame around every screen (top bar, menu bar, screen area, update note), error handling (kind problem screen, Try again, reporting), the new clean styles | `frame.tsx` (the old frame), the old bars in `pb-shell.tsx`, the frame's own timers and fetches (unread, Manage count, Platform count, "still a member?", new-version check, the "Trying again…" page-scanning timer), `shared-call.ts`, the frame's styles in `styles.css` / `pb.css` | Every screen opens inside the new frame; the frame uses only the data layer, the shared clock and `porch.css`; a screen that crashes or can't load shows the kind problem screen with Try again; two-church test passes; PHONE-CHECKLIST "Frame" items OK |
| **R2** | **Porch feed and posts, and the public porch** | `routes/index.tsx` feed parts, post box, reactions, replies, single post, notifications bell, public porch, find porches / porch pages, their styles | Feed, posting, reacting, replying, the public side and notifications are new; old feed files deleted; feed isolation checks pass; checklist "Porch" items OK |
| **R3** | **Chat, groups and messages** | `routes/messages*`, conversation screen, group conversation and Group info, chat alerts card, inbox events | Chat list, conversations, groups and typing box new; the chat checks (typing box above keyboard, privacy) pass; **private files open only for the right people** (below); checklist "Chat" OK |
| **R4** | **Read**: Bible reader, today's devotional, church books, My notebook | `routes/read*`, `bible-reader`, `library-book`, `pdf-scroll`, notebook, devotion cache (moves onto `phone` storage) | Works without data as today; old reader files deleted; checklist "Read" OK |
| **R5** | **People, profiles, Your account, Tour and its doors, Events, Groups, Serve, Pray, Feedback** | `routes/people*`, profile, account card, `routes/next.tsx` (Tour), events, groups list, serve, pray, feedback sheets | All new; checklist "People", "Tour" OK |
| **R6** | **Offices, Manage and Platform** pieces still on old code | `components/porch/manage.tsx`, office pages still on old parts, platform pages | All new; office/Manage/Platform isolation checks pass; checklist "Offices", "Manage" OK |
| **R7** | **Calls** | `call-card`, `call-asks`, `line-call` (phone side), Calls page, call buttons | Call screens new on the data layer and shared clock (the server side, `line-server`, stays); call checks pass; checklist "Calls" OK |
| **R8** | **Sign-in and the account steps** (log in, create account, forgot password, confirm email, join a church, waiting, missing details, Continue as a ministry) | `AuthCard`, `forgot-password`, `account-screens`, `welcome-screen`, `act-as` | Rebuilt carefully with extra checks: wrong password, locked out, codes, sign-out wipes the phone, two accounts on one phone; checklist "Sign-in" OK |
| **R9** | **Final sweep** | Anything left: old `styles.css` and `pb.css` deleted, last old helpers, the old-screen adapter in the frame | A search finds no original code; HEALTH.md rewritten; full PHONE-CHECKLIST.md passes |

**R3 also: private files (JT, 16 Dec 2026).** Private chat photos, and any other private file (office
PDFs, note pictures), must open only for people allowed to see them. Use signed links that expire after
a short time, and on every open check the link against the signed-in person (is this person in that
conversation, office or notebook?). A long random address on its own is not enough. Flyers, public porch
pictures and profile faces can stay public. The two-church test proves it: another church's member,
someone signed out, and an expired link are each refused.
Done in R3 (17 Dec 2026) for chat photos, church post photos and office documents. Note pictures got the
sign-in and owner check in R3; **their links become signed and short-lived in R4**, when the notebook
(which draws its own picture links today) is rebuilt.

**Why two changes from the suggested order:**

- **Calls moved from R5 to R7** (after People and Offices). Calls only show where the `VITE_CALLS_ON`
  setting is on, and call buttons live on profiles, in groups and in Chat. Rebuilding those screens
  first means the call parts are built once, onto finished screens, instead of twice. People and
  the Tour are used every day; calls are used least.
- **People/Tour (R5) before Offices/Manage/Platform (R6)**: members use People and the Tour every
  day; Manage and Platform are used by a few admins, and their server side was already rebuilt in
  December (office-desk), so they carry the least risk.
- **Sign-in stays late (R8)**, as suggested: it handles passwords, it works today, and it's well
  covered by tests. By R8 the foundation has been proven by six areas.

---

## 3. How each area switches over safely

1. **Build beside, then switch.** The new area is written in new files (for example
   `src/screens/porch/…`) while the old screens keep running. Only when the new area passes its
   tests does the route point at the new screen. The live site never shows half an area.
2. **The old-screen adapter.** Until an area is rebuilt, the new frame wraps its old screen in the
   old style classes (`pb pb-legacy`), so old screens look and work exactly as before inside the new
   frame. Each stage removes the adapter for its own routes; R9 removes it completely.
3. **Delete in the same stage.** When an area switches, its old files and styles are deleted in the
   same commit (`knip` and the dead-styles tool in `../cleanup` find leftovers), so nothing old
   lingers "just in case". Git keeps everything for undo.
4. **Saved data is never touched.** The database stays as it is. New screens read the same server
   actions (or new ones added beside the old). Data is only removed with JT's approval.
5. **Every stage ends with the full routine**: two-church test (must pass), `npm test`, build, type
   check, commit, push, an undo tag, the after-push check, CHANGES.md and FEATURE-AUDIT.md, then
   JT checks PHONE-CHECKLIST.md on a phone before the next stage starts.

## 4. How to undo a stage

- Every stage has its own undo tag (`undo-16dec-r1`, …). To go back to before a stage, the site is
  returned to the tag before it: `git revert` of that stage's commits (keeps history), then push.
  Vercel publishes the earlier version in a couple of minutes.
- In an emergency, Vercel's dashboard can also "Promote" the previous deployment instantly, before
  the code is reverted.
- Because the server and database don't change shape in a rebuild stage (only `add column if not
  exists` when something new is needed), going back never needs a database change.

---

## 5. Progress

| Stage | Status | Undo tag |
| --- | --- | --- |
| R1 Foundation | Done 16 Dec 2026 (see CHANGES.md #51) | `undo-16dec-r1` |
| R2 Porch | Done 16 Dec 2026 (see CHANGES.md #55) | `undo-16dec-r2` |
| R3 Chat | Done 17 Dec 2026 (see CHANGES.md #56) | `undo-17dec-r3` |
| R4 Read | Done 17 Dec 2026 (see CHANGES.md #57) | `undo-17dec-r4` |
| R5 People and Tour | Done 18 Dec 2026 (see CHANGES.md #58) | `undo-18dec-r5` |
| R6 Offices, Manage, Platform | Done 18 Dec 2026 (see CHANGES.md #59) | `undo-18dec-r6` |
| R7 Calls | Done (beside the usual calls until proven) | `undo-18dec-r7` |
| R8 Sign-in | Done (22 Dec 2026) | `undo-22dec-r8` |
| R9 Final sweep | Done (23 Dec 2026) | CHANGES.md #63: no original screen, frame or style code; HEALTH.md rewritten; checklist cut to 25 |
| New: comments on the public porch | Done (23 Dec 2026), built to the same rules | `undo-23dec-comments` (CHANGES.md #64) |
| Comments everywhere, compact porch page, ministry bell, usernames, Cloudflare R2 (switch ready, not yet on) | Done (24 Dec 2026) | `undo-24dec-r2` (CHANGES.md #65) |
| Fix: R2's address was still on the outside-service blocked list | Done (25 Dec 2026) | `undo-25dec-r2-guard` (CHANGES.md #66) |
| Clearer R2 connection errors (reason, and R2_ACCOUNT_ID's shape, never its value) | Done (30 Dec 2026) | `undo-30dec-r2-errors` (CHANGES.md #67) |
| Porch Market (one church's services, for sale, looking for and jobs; reports to a chosen office) | Done (30 Dec 2026) | `undo-30dec-market` (CHANGES.md #68) |
| The usual (Stage 8) calls removed; only the new calls are left | Done (30 Dec 2026) | `undo-30dec-old-calls` (CHANGES.md #69) |
| Platform dashboard, a Lead admin's church numbers, daily activity counting; calls ring in every open place | Done (31 Dec 2026) | `undo-31dec-dashboard` (CHANGES.md #70) |
| Connections: contacting Porchbook members in other churches (church members 18+, requests, Chat → Connections, calls after both write, block and report to the owner) | Done (31 Dec 2026) | `undo-31dec-connections` (CHANGES.md #71) |
