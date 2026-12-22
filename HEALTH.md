# Porchbook health (22 Dec 2026, after the rebuild)

Written for JT in plain words. This replaces the 13 Dec health check, which led to the rebuild (option B,
REBUILD-PLAN.md). All nine stages, R1 to R9, are now done. This page says what the finished app stands
on, what is solid, what is still a risk, what depends on free plans, and how fast it is.

## 1. What the app is built on now

* **One way to load data.** Every screen asks for its data the same way (`useData`). The shared layer
  remembers each answer under the person signed in, shows what's already on the phone straight away,
  keeps it fresh, tries again when the signal drops, and waits patiently while the server wakes up.
  No screen fetches on its own or keeps its own copy.
* **One clock.** Everything that repeats (unread counts, "who's on the porch", the Rhemaclip timer) runs
  on one shared clock that slows down when the app is in the background. There are no loose timers.
* **One way to keep things on the phone.** Personal things are filed under the person signed in. Phone
  settings (light/dark, brightness, text size, Lite) go through one small helper.
* **One way to handle problems.** A button that fails says so in plain words, with Try again. A screen
  that crashes shows the kind problem screen. Every problem goes into the problem log, so nothing
  fails silently.
* **One set of styles** (`porch.css`) and one set of shared parts (buttons, cards, sheets, faces). The
  three old style files (`styles.css`, `pb.css` and the Tailwind file) and the "old-screen adapter" are gone.
* **The server and the database stayed** as agreed. They were already sound and are checked by the
  two-church test.

## 2. How much original code is left

Of the app's **56,300 lines** of code today:

* **About 13,700 lines (24%) are unchanged from the original app**, down from 31,000 lines (56%) on 13 Dec.
* **None of the screens, the frame, the shared parts or the styles are original.**

What is still original, and why it stays:

| What | Lines | Why it stays |
|---|---|---|
| Server code: messages, feed, groups, events, Serve, devotion pages, books, sign-in checks, phone alerts | about 7,500 | The plan keeps the server. Each part was checked in the stages (church separation, the identity audit) and is covered by the two-church test |
| The old calls (`line-call.ts` and three small files) | about 1,300 | Kept until JT confirms New calls have had no problems (from 26 Dec). Then removed in one step |
| "Engines" with no screen of their own: Bible search, Strong's numbers and the Bible dictionary, the PDF book reader, note formatting, the button and message sounds | about 2,700 | They only work things out (search a text, draw a page, play a sound). They don't load data, keep copies or show anything, so they don't break the rules. They have worked since the start, and rewriting them would only risk Read and notes |
| Sign-in plumbing (the sign-in library's set-up and the phone-side sign-in helper) | about 1,000 | It handles passwords and sessions and is well tested. Rewriting it gains nothing |
| Back steps, "refresh without losing your place", "who's on the porch" | about 400 | Small helpers that every rebuilt screen uses. In R9 their quiet failures were made to report, their phone storage moved to the shared helper, and their unused parts were removed |

## 3. What's solid

* **Church separation.** Two churches on one platform can't see or change each other's posts, chats,
  people, offices, files, Manage or public pages. The two-church test checks about 680 things on every
  update, including people deliberately sending false values.
* **Who you are is decided by the server.** Your account, email, name, picture, admin level, office
  position, church and "acting as" all come from your sign-in on the server, never from what the phone
  sends. (R9 closed the last gap: the phone could still set its own name and picture.)
* **Private files.** Chat photos and office documents open only through short-lived signed links,
  checked against the person signed in. Flyers, public porch pictures and profile faces are public by design.
* **Two people on one phone.** Signing out, or a different person signing in, wipes everything personal
  from the phone before any screen is drawn. Only phone settings stay.
* **The live database is protected.** Scripts on this computer can't change the live database unless JT
  approves (count first, then `--yes`). The only things that write to it automatically are the database
  set-up steps inside Vercel's own build.
* **Weak signal.** Screens show what's already on the phone, wait for the signal, retry by themselves,
  and say "Waking up…" calmly instead of "couldn't load".

## 4. Remaining risks

1. **Calls depend on real phones and outside services.** The automatic tests can make a call between two
   test browsers, but only real phones on real networks prove it. The calls relay (Cloudflare) has a
   monthly limit.
2. **The first open after a quiet spell is slower** (about 2.5 to 4 s) because the free plans let the
   server and database sleep. See section 6.
3. **File storage has a monthly limit** on Vercel's free plan (1 GB stored, 10 GB downloaded a month). If it
   goes over, Vercel switches file storage off for 30 days. Moving files to Cloudflare R2 (next stage) removes
   this risk.
4. **Phones may clear their storage.** Offline books and the offline Bible live in phone storage; a full
   phone can clear them without warning. They download again when needed.
5. **One large server file.** `api.ts` (messages, people, profiles, feed: 1,500 lines) still does many
   jobs. It works and is tested, but changes there need care.
6. **Big churches haven't been tried yet.** The tests use a few dozen people. A church with thousands of
   members may show slow spots (long member lists, busy feeds) that only real use will reveal.

## 5. What depends on free plans

| Service | What it does | Free plan limit | What happens at the limit |
|---|---|---|---|
| Vercel (Hobby) | Runs the app | Generous for our size; the server sleeps when quiet | Slower first open after a quiet spell |
| Neon (free) | The database | Sleeps after 5 quiet minutes; 0.5 GB stored | 1 to 2.5 s to wake; over 0.5 GB, writes stop |
| Vercel Blob (free) | Photos, PDFs, voice notes | 1 GB stored, 10 GB downloaded a month | File storage switched off for 30 days. **Moving to Cloudflare R2 next** |
| Cloudflare calls relay | Helps calls through difficult networks | 1,000 GB a month (Porchbook stops at 800 GB) | Calls that need the relay can't connect until the next month |
| Brevo | Sends emails (codes, password reset) | 300 emails a day | Emails wait until the next day |

JT's paid Railway plan is only for the planned move (MOVE-TO-RAILWAY.md).

## 6. Speed

Measured on the live site (CHANGES.md #61 and R9):

| | Before | Now |
|---|---|---|
| Database wake plus start-up set-up after a quiet spell | 3.1 s | 1.1 s |
| Set-up statements sent at every wake | 515 | 1 (a 5 ms check) |
| A member's first screen after a quiet spell | about 6 to 10 s | about 2.5 to 4 s, with a calm "Waking up…" note |
| The same steps when the server is already awake | 0.3 to 0.4 s | 0.3 s |
| Styles downloaded by the phone | about 200 KB in four files | 132 KB in two files |
| Screens that showed old data and then changed | many | none: each shows what's on the phone, then updates |

Moving to Railway (after R2 storage) would keep the server and database awake: the first open after a quiet
spell would then be about as fast as a warm one.

## 7. How it's checked

* **Two-church test** (about 25 minutes, about 680 checks) on every update: separation, forged values,
  sign-in, sign-out wiping, private files, calls between two test browsers, Back on every screen.
* **Unit tests** (43) for the data layer, the clock, the sign-in gate and the live-database guard.
* **Pictures of every screen** on phone, tablet and desktop in Light and Dark, checked for Back, the menu
  bar, things too small to tap and screens too wide for the phone.
* **The phone checklist** (PHONE-CHECKLIST.md, about 25 checks, 15 minutes) after every update.
* **After every push:** a read-only check of the live site and database.
