# Porchbook changes

A plain-English list of everything changed, to go through with the creator.
Each entry says what changed, why, and which rules changed. Since 19 November 2026 the agreed direction is **BUILD-BRIEF.md**, which wins over `public/porchbook-state.md` (the creator's original rulebook) and over `PLAN-MULTI-CHURCH.md`.

## Setup (no app changes)

- Installed the app's building blocks (`npm install`) so it runs on a Windows computer.
- Added a small start-up file *outside* the app folder (`../.claude/launch.json`) so Claude can start the app on http://localhost:8080.
- Created a local-only test account. Its details are in `../TEST-ACCOUNT.md`. On this computer the app keeps its data in memory, so the account (and any posts) disappear whenever the app is restarted and must be created again.
- Started a git history (on this computer only, nothing uploaded). The first save, "Undo point: Porchbook as received", is the app exactly as it arrived, so anything can be put back.

## App changes

### 1. The start command now works on Windows
- **What:** `scripts/with-app-env.mjs` (the script behind `npm run dev`) now starts tools like `vite` through the Windows command shell. Nothing changes on Linux, Mac or the live site.
- **Why:** on Windows, `npm run dev` stopped straight away with "spawn vite ENOENT".
- **Rules changed:** none.
- **Checked:** `npm run dev` starts the app on http://localhost:8080. The script's own tests give the same result as before the change (3 tests fail both before and after, because they expect Grok's Linux sandbox).

### 2. Stage 1 (19 Nov 2026): plan rewritten, on-hold features hidden
- **What:**
  - **PLAN-MULTI-CHURCH.md** was rewritten to match BUILD-BRIEF.md: porch types, public porch, branches, offices with actions and request status, one-to-one calls only, 6 themes and the 8 stages. It also says what is done and what isn't, and lists open questions.
  - The features on hold in BUILD-BRIEF.md section 4 are **hidden, not deleted**. One new file, `src/lib/porch/on-hold.ts`, holds an on/off switch for each. Changing `true` to `false` there brings a feature back.
- **What disappeared from the screens:**
  - **Radio:** the Radio door on the tour, the "Enjoy Porchbook Radio" slide in the post box, the radio card on computers, the on-air bar, radio news and the nugget link. The radio can no longer be switched on from anywhere, and the control room page sends people to the porch.
  - **PorchGuy:** the PorchGuy button in the header. His page sends people to the porch. "Videos on the porch guy's screen" is hidden in Events, and the Events intro no longer mentions him.
  - **PorchWay** (the driving game, `/city`) sends people to the porch.
  - **Group calls:** the Call door on the tour. One-to-one calls, started from a person, are untouched.
  - **Clinic:** the Clinic door. **Feedback** is back on the tour in its place.
  - **Devotional voice:** the "Listen" button on the devotional, and the founder's AI-credit warning strip.
  - **Machine translation (Sunbird):** the devotional no longer asks Sunbird. Phaneroo's own Runyankore and Luganda copies still show, and so does a copy typed in by the founder.
- **What stays for now:** the Offices door stays on the tour until Offices gets its own tab (Stage 4), so members can still reach their offices.
- **Why:** BUILD-BRIEF.md section 4 (on hold, and anything that costs money to run).
- **Rules changed:** porchbook-state.md lists a Radio-free tour with a Feedback door; that is now true again. It also describes the PorchGuy header button and radio in the composer slides, which are now hidden. BUILD-BRIEF.md (approved by JT) wins.
- **Files changed:** `on-hold.ts` (new), `frame.tsx`, `pc-side.tsx`, `post-slides.tsx`, `events-home.tsx`, `next.tsx` (tour), `read.tsx`, `tour-mode.ts`, `fm-player.ts`, `devotion-runyankore.ts`, and the `porchguy`, `city` and `control-room` pages.
- **Checked:**
  - The type check passes.
  - The style checker shows no errors; all its warnings were there before.
  - "After" pictures are in `../after/` to compare with `../before/`.
  - The two-church test doesn't exist yet. It's built in Stage 2.

### 3. Stage 2 (19 Nov 2026): the foundation
- **Decisions recorded.** JT's answers of 19 November are now section 8 of BUILD-BRIEF.md ("Decisions, 19 November") and are in PLAN-MULTI-CHURCH.md.
- **The local database keeps its data.** Before, everything lived in memory and disappeared whenever the app restarted. Now it is saved in a folder called `.local-db` inside the app folder, on this computer only and never saved in git. Delete that folder to start again with an empty database. (`src/lib/db.ts`)
- **Porches exist.** New tables, created when the app starts:
  - `porches`, with the four types: church, ministry, gospel artist, organisation;
  - `porch_settings` (theme, time zone, country code);
  - `porch_admins`;
  - `platform_owners`;
  - a "which church" column on each person's profile.

  **Phaneroo Ministries Mbarara is porch 1** (a church, approved and verified), and every existing account is put in it. Until invite codes arrive in Stage 5, new accounts also join Phaneroo. (`src/lib/porch/porch-foundation.ts`)
- **Porch admins and a platform owner replace the single founder.**
  - The 67 places that asked "is this person the founder?" now ask "is this person an admin of the church porch they belong to?" Two of them (radio storage keys and shared Bible versions) ask "is this person the platform owner?" instead.
  - Being admin of a porch you don't belong to gives no powers, and the platform owner is not automatically a porch admin.
  - Today's founder became Phaneroo's first admin, once.
  - The words on screen still say "founder" in a few places; they change with the new design in Stage 4.
- **"The first account ever becomes founder" is removed.** Signing up first no longer gives anyone power.
- **Who is admin and owner on this computer:** a small file, `porch-local.json` (this computer only, never in git), lists the emails of platform owners and Phaneroo admins. It currently names the test account for both. Put your own email there to make yourself platform owner.
- **The two-church test** (`scripts/two-church-test.mjs`) starts its own separate copy of the app on port 8090 with a throw-away database, so your data is never touched. It checks the foundation and tries to see, open and message across two porches.
  - Result now: **14 passed, 0 failed, 5 "not private yet"** (feed, people and chat). Those 5 are the leaks Stage 3 closes, one area at a time; they also prove the test really catches leaks.
  - It uses a helper (`src/routes/api/porch-test.ts`) that only works inside the test's own copy. In the normal app it answers "not found".
  - The test copy gets its own Vite cache folder (`vite.config.ts`).
- **Why:** BUILD-BRIEF.md Stage 2.
- **Rules changed:** none on screen. Behind the scenes, the founder rule is replaced as the brief says.
- **Checked:**
  - The type check and style check pass.
  - The two-church test passes for this stage.
  - The test account signs in after a restart without signing up again, and is still Phaneroo's admin.
  - "After" pictures are in `../after-stage2/` and were compared with `../after-stage1/` and `../before/` (see the comparison pages).
- **Not done on purpose:** hiding the MSG and AMPC Bibles is the first item of Stage 3, and hiding the old photo settings is part of Stage 4.

### 4. Stage 3a (19 Nov 2026): church tags on the feed, chat, people, "on the porch now" and calls
- **MSG and AMPC Bibles hidden for everyone** (decision 5). They could only appear as uploaded "demo Bibles", which used to be founder-only and are now platform-owner-only, and in a "Read in…" link list that isn't used anywhere. Both now leave them out, and opening one is refused. Switch: `permissionBibles` in `src/lib/porch/on-hold.ts`. The files in `bibles-private/` were not used by the app and are untouched.
- **How the church tag works.** Each post, reply, reaction, conversation, message, group and group-chat note now carries the church porch it belongs to.
  - The **database stamps it automatically** whenever one is saved, so no saving path can forget it.
  - Everything that already existed was tagged as Phaneroo's.
  - Shared database checks ("my porch", "same porch", "post in my porch", "reply in my porch") are used by the app code. They live in `src/lib/porch/porch-foundation.ts`.
- **Feed** (`api.ts`, `api/porch-posts.ts`):
  - Only your own church porch's posts show, including pinned posts, "my posts", single posts opened from the bell, a person's page, and the posts list the Android app reads.
  - Reacting, replying, keeping and reacting to replies are **refused** for posts outside your porch.
  - A question can only be addressed to someone in your porch.
- **Chat** (`api.ts`, `chat.ts`):
  - Your chat list and unread count only include conversations in your porch.
  - Opening a conversation with, or messaging, someone in another porch is **refused** ("You can only message people in your porch.").
  - Reacting to, starring, pinning, editing or deleting a message outside your porch is refused.
  - "Message everyone" reaches only your own porch.
- **Group chats** (`groups.ts`):
  - Groups belong to their leader's porch. Lists, browsing, opening, writing, joining, following, adding people, leaders and group accounts all stay inside your porch.
  - The database also refuses to put anyone into a group from another porch.
- **People and profiles** (`api.ts`, `roll.ts`): the people list, a person's page, the people count and the admin's roll only show your own porch.
- **On the porch now** (`presence.ts`): only people in your own porch.
- **One-to-one calls** (`groups.ts`, `call-ask.ts`, `line-ring.ts`):
  - Starting a call, ringing, asking to call and ringing someone's phone are **refused** across porches ("You can only call people in your porch.").
  - The rest of the calling code is unchanged.
  - The hidden "open porch call" (one call shared by everyone, on hold) is now also refused by the server, not just hidden.
- **The two-church test** now checks all of the above: **46 passed, 0 failed, 0 not private yet.** For each area, Ben in Porch B is refused (not just hidden from) when he tries to open, react to, reply to, keep, message, join or call anything in Porch A, and nothing of his reaches Porch A. Matching checks prove that Abe, in the same porch as Ann, can still do all of these.
- **Why:** BUILD-BRIEF.md Stage 3 (first half, as JT asked).
- **Rules changed:** none on screen.
- **Checked:**
  - Type check passes.
  - Style check: no new problems. The one error it reports is in old code and was there before.
  - Your existing post still shows in Phaneroo's feed, and the test account is still admin.
  - "After" pictures are in `../after-stage3a/` and were compared with `../after-stage2/` (see the comparison page).

### 5. Stage 3b (19 Nov 2026): church tags on everything else
- **New rule (decision 8).** Any on-hold feature must get church tags and pass the two-church test before it is switched back on. This is in BUILD-BRIEF.md and next to every switch in `src/lib/porch/on-hold.ts`.
- **Four reusable database helpers** (`porch-foundation.ts`):
  - **Stamp from a person:** rows take the church of the person who saved them.
  - **Stamp from a parent:** rows take their parent's church, e.g. a hotel takes its event's.
  - **One per church:** "only one for the whole app" settings become "one per church". Saving one without naming the church fails loudly instead of quietly writing over Phaneroo's.
  - **Must name its church:** for rows with no person to take it from, such as events.

  Everything that already existed became Phaneroo's.
- **Offices** (`offices.ts`, `office-book.ts`, `hoo-reports.ts`, `api/office-pdf.ts`):
  - Each church has its own set of offices. All start with Phaneroo's 8 names; each church will name its own in Stage 4.
  - Each church has its own heads, office conversations, closed doors, calendar, office books, files, PDFs and H.O.O reports, report pages and Family writer.
  - The pickers for an office head or report writer only list the church's own members.
  - Two old database links that assumed one set of offices were removed.
- **Tour doors:**
  - **Events** (`events.ts`): events, hotels, rooms, answers, travel, the guest board and the guest list.
  - **Serve** (`serve.ts`): the volunteer download.
  - **Transport** (`transport.ts`, `transport-board.ts`): each church has its own current transport event (Phaneroo keeps "31st Night of Prayer"), stage names, transport team, buses, stops and rides. Stage news only reaches that church's riders.
  - **My 20** (`my20.ts`, `mission-sms.ts`): the admin's "everyone's lists" download and, importantly, **"delete everyone's lists", which used to wipe every church's lists**. The Missions text messages only use the church's own My 20 numbers.
  - **Pray:** prayer music.
  - **Feedback** (`trouble.ts`): the complaints list and answering them.
- **Read** (`read.ts`, `bible-sites.ts`, `devotion-runyankore.ts`, `api/read-pdf.ts`):
  - Each church has its own shelf: books, PDFs, its own Bible and Devotional entries, and Bible reading sites.
  - Typed-in or approved Runyankore and Luganda devotional copies are per church, so another church's admin can never overwrite Phaneroo's.
  - The devotional itself still comes from phaneroo.org for everyone. It becomes a church setting in Stage 4.
  - Personal notebooks stay with the person, as decided.
- **Notifications** (`notes.ts`, `push.server.ts`):
  - The bell shows only the church's own notes.
  - "Message everyone" alerts reach only the sender's church (the messages already did since Stage 3a). It used to alert every phone on Porchbook.
- **Wording, sounds and settings** (16 files): these are now one per church, so one church can never overwrite another's:
  - Edit words
  - button sounds, message sound
  - book covers and their butterflies
  - item sizes
  - the manual card and bell switches
  - porch photo, header photo, hide, door, wall, carpet, ceiling, cloth, shelf picture
  - Rhemaclip, the "previously" clip (its uploaded video is now one file per church; Phaneroo keeps its existing file), prayer music

  An admin removing someone's photo now only works within their own church.
- **On hold, so not separated (decision 8):** the radio, nuggets, PorchGuy, Clinic, devotional voice and machine translation. Their few spots that would otherwise break or reach another church now read Phaneroo's only, with a note.
- **The two-church test** now covers every area above. **112 passed, 0 failed, 0 "not private yet".**
  - For each area, Ben (Porch B) is refused or sees nothing of Porch A.
  - Matching checks prove Abe can still do it all inside Porch A.
  - A separate block proves that Porch B's admin changing words, sounds and settings (words, message and button sounds, porch photo, covers, item sizes, manual card, Rhemaclip, prayer music, Bible sites) does **not** change Porch A's.
- **Why:** BUILD-BRIEF.md Stage 3, second half.
- **Rules changed:** none on screen.
- **Checked:**
  - Type check passes.
  - After a restart, the test account's real data still works: admin tools, posts, shelf, 8 offices, events, words, transport event, bell and covers. No database errors at start-up.
  - "After" pictures are in `../after-stage3b/` and were compared with `../after-stage3a/` (see the comparison page).

### 6. Stage 4a (19 Nov 2026): themes, the new bars, My porch and Who is on the porch
- **Six themes, one set of colours** (`src/lib/porch/themes.ts`, `src/pb.css`).
  - The six themes from BUILD-BRIEF.md are one table. Every new screen reads its colours from it, and the shades in between (borders, raised surfaces, the bottom bar) are mixed from those colours.
  - Each porch's theme is saved in its porch settings. Phaneroo uses **Porch Evening**.
  - A porch admin can change the theme. The settings screen with the theme picker comes in Stage 4c.
  - The phone remembers the last theme, so the right colours show before anything loads.
- **Dawn / Dusk / Night is a gentle dimmer on every theme** (decision 4). The dimmer now stops at 40% (it used to reach 90%, nearly black), and it covers the whole screen, bars included. A "Light: Dawn / Dusk / Night" row, as in the Tour design, sits on the Tour page for phones and computers. It replaces the old ☀ in the old bottom bar.
- **The old porch photograph and textures are hidden** (decision 2). Every page has the plain theme background. The admin's photo and texture settings are hidden behind a new switch, `oldLooks` in `on-hold.ts`, together with the old Themes menu (decision 3).
- **New top bar** (Porch.dc.html):
  - the porch's initials and name, and which screen you're on;
  - the bell, with the design's outline bell;
  - your own picture, which **opens your profile**.

  The old header (Home/Tour/Read switch, Lite key, account menu) is gone.
- **New bottom bar:** Porch, Tour, Offices, Read, Chat, with the unread count on Chat. Offices opens the existing offices page for now.
- **Nothing from the old menus was lost.** Your own profile now has a **"Your account"** card with:
  - Who is on the porch
  - Alerts
  - Invite someone
  - Feedback
  - Refresh Porchbook
  - Keep Porchbook running (in the Android app)
  - Admin tools (for admins)
  - Sign out
  - How you appear (online, do not disturb, hidden)
  - Porchbook Lite

  "Something new on Porchbook · tap Refresh" now shows just above the bottom bar.
- **My porch** (`routes/index.tsx`, `feed-view.tsx`):
  - The "My porch / Public porch" switch. The Public porch shows "coming soon" until Stage 6.
  - The **"on the porch now"** strip: faces, how many are here, and Visible or Hidden. It opens Who is on the porch.
  - **"Share with your porch…"**, which opens the post box when tapped (approved earlier). The post box keeps everything: rooms, Photo, Rhemaclip, Ask someone, Post.
  - Room chips: All, Inspire, Inform, Inquire, plus Mine.
  - Post cards as in the design: face, name, room and time on one line, the text, and the Love / Like / Touching / Deep pills with counts. Reply, Lock, Pin, Edit, Remove, call and message are all still there.
  - The old slides inside the post box are gone. Radio is on hold; the devotional, Chat and Write are one tap away in the bottom bar and the post box.
- **Who is on the porch** (new page `/presence`, Presence.dc.html): the "Show me on the porch" switch and the list, with message and call buttons. The old rule stays: while you're hidden, you don't see who else is here.
- **"Founder" becomes "admin"** in 102 on-screen wordings across 53 files, e.g. "Only an admin can…". Code names were not changed.
- **Also:**
  - "Property of …" under the older screens now names the viewer's own porch.
  - The old "the first account becomes founder" note in the code now reads "admin".
- **Rules changed (BUILD-BRIEF.md wins over porchbook-state.md):**
  - The porch photograph, glass posts on the photo, the 3D Home/Tour/Read switch and the old header are replaced by the design.
  - The bottom bar is now Porch, Tour, Offices, Read, Chat. It used to be Feed, Chat, Invite, Refresh.
  - The dark letter edges and the leaf-green post box are replaced by the theme colours.
  - The two items approved on 18 Nov are done (see below).
- **Not yet in the new look:** Tour, Offices, Read, Chat, profiles and the older pages keep their old look inside the new bars until Stages 4b and 4c. On Morning Light (the light theme), those older pages still look dark for now.
- **Checked:**
  - Type check passes.
  - Two-church test: 112 passed, 0 failed, 0 not private yet.
  - Design vs app comparison and theme pictures are in `../compare-design.html` (Porch Evening, Morning Light, Royal Night). Phaneroo was set back to Porch Evening afterwards.
  - "After" pictures are in `../after-stage4a/`.
- **Fixed during this stage:** a crash ("Rendered more hooks…") I had caused in the frame while sign-in finishes. It was caught by the theme pictures and fixed before saving.
- **Known, not new:** a "hydration" warning in the browser log. The server draws an empty placeholder before it knows who you are, and the browser redraws. This was already there; the page works. It can be tidied later.

### 7. Stage 4b (20 Nov 2026): Stage 9 written down, three fixes, the Tour and the Offices

**Part 1: Stage 9 (Porch stations) is now in BUILD-BRIEF.md and PLAN-MULTI-CHURCH.md.** Text only, nothing built: 9a a free playlist station on R2, 9b paid live broadcasting with a monthly allowance, and the rules.

**Part 2: three fixes**
- **"User's complaints" and "Edit words" are gone from "On the porch now"** (`trouble.tsx`). Admins open both from **Your account** on their own profile.
- **Post cards: "Reply" stays visible; Pin, Edit, Lock replies and Remove are in a "⋯" menu** on your own posts (`feed-view.tsx`). Remove still asks once more ("Delete for good").
- **New members are asked once, the first time they arrive: "Let the porch see you're here?"** (`porch-online.tsx`).
  - It is asked per person, not per phone, until they answer.
  - "Not now" is saved as their choice to stay hidden, so being hidden is always their own choice.
  - They can change it any time in Your account → How you appear.

**Part 3: Stage 4b**
- **Offices is its own tab** (Offices.dc.html, `office-screens.tsx`): each office has an icon, its name and a short description.
  - Phaneroo keeps its 8 offices, their names and heads. Their short descriptions come from the design.
  - The old "Prayer Requests" office from the first database setup had been merged into the Pastor's "Thank God with me" long ago and was only hidden. It is now marked removed. Nothing was deleted.
- **Each church makes its own offices.** On the Offices tab an admin taps **Manage offices** to:
  - create an office (name, short description, head, and what it offers);
  - change an office (rename it, change its description, head or what it offers);
  - remove an office. Members stop seeing it; its old messages are kept in the database.

  Only church porches have offices (decision 1). A new church starts with **no** offices: Phaneroo's are not copied in.
- **What an office can offer** (an admin ticks these for each office):
  - Thank God with me
  - Contact the office ("Contact the pastor" for a pastor's office)
  - Book an appointment
  - Weekly programme
  - Accountability (office holders only)
  - Official (from the head to office holders)

  Phaneroo's Office of the Pastor keeps all six. Phaneroo's other offices offer "Contact the office". Their old single conversation moved into it, nothing lost.
- **One office's page** (Office.dc.html): its icon and name, who heads it, its actions as a list, and **"Your requests"**.
  - **For the head:** a box to post an office announcement.
  - **For admins:** the head picker.
  - **For the head and admins:** the office's books and files as before.
- **Request status: Sent, Confirmed, Answered.**
  - **Sent:** when you write.
  - **Confirmed:** when the office marks it. The head has a "Mark confirmed" button.
  - **Answered:** when the office replies, or the head marks it.
  - **For "Thank God with me":** a reply means Confirmed. The person who asked taps **"God answered"**.

  You see the status on the office page and at the top of the conversation. The head sees it on each conversation and can filter by it.
- **The conversation** (OfficeThread.dc.html): theme colours, your messages on the right, the office's on the left with "time · name, office", and "Write to the office…" at the bottom. The old green photo behind it is gone. The rule stays: one message, then wait for the office to reply.
- **Weekly programme:** the office's head can now write it in the app.
  - Everyone in the church reads it.
  - Phaneroo's Office of the Pastor shows its usual week until the pastor writes a new one.
  - Before, that week (with Phaneroo's phone number) was built into the app.
- **Office announcements:** the head of an office posts a short announcement from the office's page. It shows **pinned at the top of My porch**: "From the Office of the Pastor · Pinned".
  - A new announcement replaces that office's last one.
  - The head or an admin can remove it.
  - Up to three offices' announcements show at a time.
- **Official messages** now come from whichever office the writer heads that offers "Official". At Phaneroo that is the Office of the Pastor, as before.
- **Tour in the new design** (Tour.dc.html, `tour-door.tsx`): "Tour · Everything your church offers, in one place."
  - The doors are cards with an icon, a name and one line: Pray, My 20 (with your count), Events, Groups, Serve, Transport, and Feedback across the bottom.
  - The stitched leather panel is gone.
  - Each door works exactly as before. When one is open, the doors shrink to a strip above it, as before.
  - Offices left the Tour because it has its own tab now.
  - The Pray door's line says what it does today: "Let the porch know you're praying". The design's "Send a prayer request" is in the Office of the Pastor → Thank God with me.
- **Rules changed (BUILD-BRIEF.md wins over porchbook-state.md):**
  - Offices are no longer the same fixed list for everyone.
  - The Tour no longer has an Offices door.
  - The Pastor's weekly programme is no longer fixed in the app.
- **Still Phaneroo-shaped (noted for later):**
  - The H.O.O reports board and the Missions text messages only appear in offices whose short names are "hoo" and "missions".
  - The office books' starting shelves are Phaneroo's.

  Other churches' offices simply don't have these extras.
- **Checked:**
  - Type check passes.
  - **Two-church test: 139 passed, 0 failed, 0 not private yet** (it was 112). New checks:
    - Phaneroo keeps its 8 offices and the Pastor's six actions.
    - A new church starts with no offices, and a member can't create one.
    - **Offices created by Porch B don't appear in Porch A** (in Ann's list or Abe's list). Abe can't open or write to them. Ann can't rename or remove them.
    - Renaming or removing in B leaves A alone.
    - Request status goes Sent → Confirmed → Answered. Ben can't mark Porch A's requests.
    - Announcements: only the head can post. A's announcement isn't seen in B or Phaneroo, and B's isn't seen in A. Ben can't remove A's. A new one replaces the last.
  - Design vs app: `../compare-design.html` now also has Office and OfficeThread, and Tour and the Office of the Pastor in each theme (Porch Evening, Morning Light, Royal Night). Phaneroo was set back to Porch Evening afterwards.
  - "After" pictures: `../after-stage4b/`.
- **Not yet in the new look:** Read, Chat, profiles and the older pages (Stage 4c). What opens inside a Tour door (Events, Groups, Serve, Transport, My 20) keeps its old look until then.

### 8. Stage 4c (20 Nov 2026): Chat, conversations, Read, profiles and Porch settings
- **Chat** (Chat.dc.html, `chat-screens.tsx`): "Chat", a **New message** button, "Search your porch", and **All / People / Groups / Offices**.
  - **One list** for the people you message, your groups, and your **office conversations, marked "Office"**. Each office conversation also shows its status (Sent / Confirmed / Answered).
  - A **green dot** shows who is on the porch now. The old rule stays: while you're hidden, you don't see others.
  - Unread messages show a count. My Space (notes only you can read) is at the top.
  - **New message** shows everyone on your porch to pick from.
  - **For an office's head:** the people who wrote to that office appear in the head's Chat too.
  - Groups open their group page, as before. Groups have no messages inside yet.
- **A conversation** (Conversation.dc.html):
  - **Header:** the person's face with the online dot, "On the porch now" in green when they are, and the voice and video call buttons.
  - **Messages:** yours on the right, theirs on the left, and "Message Esther…" at the bottom.
  - **On phones** the bottom bar steps aside while a conversation is open, so the message box sits at the bottom.
  - **Fixed:** since Stage 4a the bottom bar covered the message box on phones, in both chats and office conversations.
  - The old green photo behind conversations is gone.
  - Everything else is kept: reply, edit, star, pin, delete, reactions and search.
- **Read** (Read.dc.html, `read-home.tsx`):
  - **The Bible** card: "Holy Bible · KJV", where you stopped (e.g. "John 3 · Continue where you stopped · verse 16") and **Continue reading**.
  - **From your church:** today's devotional and the church's books and PDFs, as covers.
  - **Mine:** My notebook.

  Each opens the same reader as before. The wooden shelf now only appears while an admin uses a **Shelf tools** button (add or remove books, sizes, covers, titles), so nothing was lost.
- **Profiles and People** (no design file, so they follow the same look):
  - Profiles use theme cards, the title font, a full-width **Message** button, green call buttons, and "On the porch now" when the person is.
  - **Your account** stays on your own profile.
  - People has the new search box and faces.
- **Porch settings** (new screen `/porch-settings`, opened from **Your account → Porch settings**, admins only):
  - **Theme:** the six themes as colour cards. Tap one and everyone in the porch gets it. Each member can still use Dawn / Dusk / Night.
  - **Tour doors:** switch Pray, My 20, Events, Groups, Serve, Transport or Feedback on or off for the whole porch (as PLAN-MULTI-CHURCH.md section 6 describes). Nothing is deleted, and at least one door must stay on.
  - A link to Offices, where admins create offices.
- **The top bar** now names Porch settings and "On the porch now" too.
- **Rules changed (BUILD-BRIEF.md wins over porchbook-state.md):**
  - The Read library is no longer a wooden shelf for members.
  - The chat background photo is gone.
  - The bottom bar hides during a conversation on phones.
- **Checked:**
  - Type check passes.
  - **Two-church test: 149 passed, 0 failed, 0 not private yet** (it was 139). New checks:
    - Office conversations show in Chat for the member and for the office's head, and **none of Porch A's show in Ben's Chat**.
    - A member can't change the theme or the Tour doors.
    - **Porch B's theme doesn't change Porch A's or Phaneroo's.**
    - **Porch B's switched-off doors don't change Porch A's or Phaneroo's Tour.**
    - A porch must keep at least one door.
  - Design vs app: `../compare-design.html` now also has Conversation, and Read and Porch settings in each theme (Porch Evening, Morning Light, Royal Night). Phaneroo was set back to Porch Evening afterwards.
  - "After" pictures: `../after-stage4c/`.
- **Test data:** while checking the conversation screen I wrote one note in the test account's own My Space on this computer ("Sermon note: John 15:5"). It's only on the local test database.
- **Not yet in the new look:** what opens inside the Tour doors (Events, Groups, Serve, Transport, My 20), the Bible and book readers themselves, the admins' Shelf tools, Admin tools, and the older pages (invite, calls, roll). These keep their old look and could be a short "Stage 4d" if you want them redesigned.

### 9. Stage 4d (20 Nov 2026): the devotional per church, four fixes, and the older screens in the new look

**Fixes**
1. **Each church chooses its devotional** (Porch settings → Devotional, admins only):
   - **No devotional**
   - **Our own**: a title and the words, typed in the app
   - **A website**: the church's devotional page
   - **Phaneroo only:** "Phaneroo's daily devotional" from phaneroo.org, which changes by itself each morning

   **New churches start with no devotional. Phaneroo keeps phaneroo.org.**
   - **A leak this closed:** until now, the app fetched Phaneroo's newest devotional automatically for **every** church porch. Now only Phaneroo follows phaneroo.org.
   - Any Phaneroo devotional address already given to another porch on a computer was taken back, once.
   - Other churches can't choose Phaneroo's automatic devotional.
   - With no devotional, the Read screen doesn't show one. Admins see "Set up a devotional" instead.
2. **Tour:** it now has the same 16px side spacing as the other pages, scrolls to the end, and shows the Feedback card and the Dawn / Dusk / Night row in full.
   - **Cause:** the Tour page kept its own narrow edges and a large empty space at the bottom, left over from the old bottom bar.
   - The old keys' shine on the door cards is gone too.
3. **Office page:** the "Choose a head" box is gone from the top. Admins see a small **Edit** next to "Head: …", which opens the head picker. Members never see it, and Manage offices still has it.
4. **Read:** the "Today's devotional" card shows the day's picture as its cover and **the day's title** under it (e.g. "Kingdom Finance Principles: Beyond Transactional Giving"). A church's own devotional shows its typed title.
   - On a phone that has never opened the devotional, the card fetches it in the background, and the title appears once it arrives. It can take a few seconds, so a few comparison pictures caught the plain "Today's devotional" card.

**Stage 4d: the older screens in the theme**
- **One change covers every page:** the content of every page now uses the theme's colours.
  - The old black panels, gold edges, textured orange buttons and photo backgrounds (e.g. the sparkle photo behind Serve) become the theme's cards, lines and main colour.
  - Headings use the title font, and quiet text the theme's quiet colour.
  - This also works in **Morning Light**, where older pages used to stay dark.
- **Inside the Tour doors:** My 20, Events, Groups, Serve, Transport and Feedback now open in theme cards with theme fields and buttons. They work as before.
  - **Pray** still doesn't open a sheet. It marks you "praying" (and plays the prayer music when set), as before.
- **The Bible reader:**
  - **Theme colours:** the top bar, the Bible / Devotional / Notes switch, the book and chapter keys, the search, and the book, chapter and verse menus.
  - **Theme's page:** the reading page is now the theme's own page by default.
  - **"Paper page" stays:** a member can still tap it for the parchment page.
- **The devotional reader and book readers** have theme colours around them. **The notebook list** is in the theme. A note being written keeps its paper page.
- **Invite, the roll, Groups, a group's page, Calls and Privacy** follow the theme. The top bar names The roll, Calls and Privacy.
- **Left for later:** Admin tools and the word-study pop-up in the Bible. The admins' Shelf tools on Read got theme colours, since that was quick.
- **Still Phaneroo-shaped wording (each church can change it with Edit words):**
  - Serve's subtitle "Phaneroo Ministries Mbarara"
  - My 20's "31st Night of Prayer"
  - Transport's "To 31st Night of Prayer… Call +256…"

  They're per-church words, so Porch B's admin can change them without touching Phaneroo's. Starting new churches with blank wording here would be a small follow-up.
- **Checked:**
  - Type check passes.
  - **Two-church test: 157 passed, 0 failed, 0 not private yet** (it was 149). New checks:
    - Phaneroo keeps phaneroo.org.
    - **Porch B starts with no devotional and never gets Phaneroo's**, can't switch it on, and still sees none afterwards.
    - A member can't change the devotional.
    - B's own devotional stays in B.
    - A's devotional website reaches A only.
  - Design vs app: `../compare-design.html` (Porch Evening, Morning Light, Royal Night). Phaneroo was set back to Porch Evening afterwards.
  - "After" pictures in both themes:
    - `../after-stage4d/porch-evening/` (phone and computer)
    - `../after-stage4d/morning-light/` (phone)
  - **New helper:** `../set-theme.mjs` sets the test porch's theme for pictures.

### 10. Stage 5a (20 Nov 2026): joining and starting a porch
- **Follow-up from 4d:** new churches start with **blank wording** on the Serve, My 20 and Transport sheets: Serve's subtitle and welcome, My 20's "31st Night of Prayer", and Transport's "Phaneroo Grounds", "Phaneroo Mbarara" and "Manifest" places.
  - Phaneroo keeps its own wording.
  - Another church's admin can write theirs with Edit words.
  - A place with no name isn't offered on Transport.
- **Welcome screen** (Main.dc.html, `welcome-screen.tsx`): "Your church, on one porch." with **Join your church's porch** (invite code), **Start a porch**, and **Already a member? Sign in**.
  - After a right code, it shows "Joining Phaneroo Ministries Mbarara · Mbarara, Uganda" above the account form.
  - The earlier "tap the phone" welcome is kept in the code, unused.
- **No more "everyone joins Phaneroo".** A new account joins the church **whose invite code it uses**.
  - Someone signed in but not in a church yet sees the same screen to type a code (or start a porch).
  - Accounts made before today were already placed. That was done once and doesn't repeat.
- **Invite codes and links:**
  - Every church porch has an invite code, e.g. Phaneroo's is PHANEROO-MBARARA. Other codes look like GRACE-7K2PQ, with no 0/O or 1/I/L, so they're easy to read aloud.
  - The **Invite** page shows the church's code and its **invite link** (`/join/CODE`). The WhatsApp, Instagram, Facebook and SMS buttons now send "Join [church] on Porchbook. Our invite code is …" with the link.
  - Admins have **Reset the code**: a new code is made, and the old code and link stop working.
  - Opening an invite link keeps the code on the phone, so the person joins right after making their account.
- **Start a porch** (StartPorch.dc.html, new page `/start`), in 3 steps:
  1. **The porch:**
     - what kind: Church, Ministry, Gospel artist or Organisation;
     - its name, and its town and country;
     - **This is a branch**, with "Find the main porch". It searches approved church porches, and the main porch is recorded. Linking branches is Stage 7.
  2. **Your account** (skipped if you're signed in).
  3. **Done:** "waiting for approval", and for a church, its new invite code.
- **Who belongs where** (decision of 19 Nov):
  - The person who starts a **church** becomes its first member and admin.
  - A **ministry, gospel artist or organisation** porch has only a small team of admins and no members, and no invite code. The person who starts it stays a member of their own church, and running it doesn't make them an admin of their church.
  - A church member can't start a second church (one church each). Moving church is Stage 5b.
  - **Your porches**, on your profile, lists the porches you run and where each stands (Waiting for approval, Approved, Declined). **Start a porch** is in Your account.
- **New porches wait for your approval** (new page `/porches-waiting`, in Your account → **Porches waiting for approval**, platform owner only).
  - Each one shows its kind, place, who started it, and the main porch if it says it's a branch, with **Approve** and **Decline**.
  - A waiting porch works privately (feed, chat, offices) but can't post publicly. Public posting is Stage 6.
  - Declining a church frees its people to join another church, and its admins step down.
  - Only three porches per person can wait at once.
- **Checked:**
  - Type check passes.
  - **Two-church test: 181 passed, 0 failed, 0 not private yet** (it was 157). New checks:
    - a new account joins no church by itself;
    - a wrong code joins nothing;
    - Phaneroo's code joins Phaneroo, and Porch B's code joins B;
    - **someone in Porch B can't hop into Porch A with A's code**;
    - only churches take members by code;
    - a member can't reset the code, but an admin can (the old code stops working), and **resetting B's code leaves A's alone**;
    - starting a church (waiting, private, first member and admin) **sees none of Porch A's or Phaneroo's posts**;
    - starting a ministry keeps the person in their church and doesn't make them a church admin;
    - a member can't start a second church;
    - a branch must name an approved main porch, and a branch sees none of the main porch's private posts;
    - only the platform owner sees the waiting list and can approve, and declining frees the church's people.
  - "After" pictures: `../after-stage5a/` (phone and computer), including the Welcome, joining with a code, Start a porch and the waiting list.
- **Fixed during this stage:** the Decline button failed with a database error. Two lines had lost their "$1" when I wrote them. The test caught it before saving.
- **Test data on this computer:** while checking Decline, I started and declined a ministry porch called "Decline Check Ministry" with the test account. It shows as Declined under the test account's Your porches.

### 11. Decisions of 21 Nov, random invite codes, and Stage 4e: the Porchbook brand (21 Nov 2026)

**Part 1: decisions recorded (text only).** They are in BUILD-BRIEF.md section 8b (decisions 14–22) and in the plan:
- accounts with a verified email and an optional username;
- church membership by request only, approved by admins, with full name, nation, phone and address;
- full names in the private porch, and usernames on public reactions with an "hide my church" switch;
- who sees member details;
- the draft admin levels;
- the email service to be agreed first;
- "move to the new church" when starting one.

**The new stage order:** 4e → 5c → 5d → 5b → 6 onwards.

**Part 2: invite codes can't be guessed any more.**
- Every porch, Phaneroo included, now has a **random code like K7QM-4XPA**: 8 letters and digits, with no 0/O or 1/I/L, about 850 billion possible codes.
- The old name codes (PHANEROO-MBARARA) were replaced once and **no longer work**. Admins share the new code and link from Invite.
- Reset still gives a new random code.

**Part 3: Stage 4e, the Porchbook brand** (`brand/BRAND.md`, `src/lib/porch/brand.ts`)
- **Olive is always the frame:**
  - the top bar (olive with white text in Light);
  - the bottom bar (with an olive line, and the selected tab in olive);
  - main buttons, links, switches, selected chips, focus rings;
  - the My porch / Public porch track (olive tint).
- **Each church's accent colour** colours only its own touches:
  - its name badge in the top bar;
  - room chips (Inspire / Inform / Inquire);
  - reactions;
  - pinned office announcements;
  - office icons;
  - notification badges and unread counts.

  The accent never replaces olive on buttons or bars.
- **Every porch, Phaneroo included, now uses olive with Porchbook gold.**
- **The six full church themes are switched off, not deleted**: the `churchThemes` switch in on-hold.ts, like the on-hold features.
- **Porch settings:** the theme picker is replaced by an **accent colour picker** (the six accents from BRAND.md), with a small preview showing that buttons stay olive.
- **Light or Dark, each member's own choice:** Your account → Look: **Light** (default) / **Dark**.
  - Dawn / Dusk / Night stays as the gentle dimmer.
  - The phone remembers the choice, so the right colours show before anything loads.
- **Logos**, from `brand/`, used exactly as the files are (never recoloured, stretched or redrawn; they take the colour of the text around them):
  - **Welcome:** the main logo (tile + word) **white on an olive page**.
  - **Sign-in:** olive on cream.
  - **Loading screen:** the circle of people, breathing gently.
  - **Public porch header:** the circle of people.
  - **Top bar:** keeps the church's own initials badge, in its accent, and its name.
  - **Empty feed** ("Porchbook is quiet"): now the circle of people. Before, it showed a photo of a speaker that every new church would have seen.
- **App icon and favicons:** the brand app-icon pictures (512 and 192 for the web app, 180 for iPhone, 32 and 16 for the browser tab). The old icons are kept in `public/old-icons/`. The browser bar colour is olive.
- **Type:** **Fredoka** (weight 500) for titles and names instead of Fraunces. Source Sans 3 stays for body text.
- **Checked:**
  - Type check passes.
  - **Two-church test: 188 passed, 0 failed, 0 not private yet** (it was 181). New checks:
    - **invite codes are random**, and the old name code doesn't work;
    - **a reset gives a new random code and the old one stops working**;
    - every porch starts with gold and Light;
    - a member can't change the accent, and only the six accents are allowed;
    - **Porch B changing its accent doesn't change Porch A's or Phaneroo's**;
    - **Abe choosing Dark changes only Abe's look**, not Ann's (same church) or Ben's.
  - **Pictures:** `../brand-pictures.html` shows the Welcome and sign-in screens, and Phaneroo (gold) and **Grace Test Church (Royal blue)**, each in **Light and Dark**: Porch, Tour, Offices, Read, Chat, Porch settings. The pictures are in `../after-stage4e/brand/`, and every screen in Light is in `../after-stage4e/all-screens-light/`.
  - **New helper:** `../brand-pictures.mjs` makes these pictures again.
- **Test data on this computer:** a second test account, Grace Tester, with its own approved church **Grace Test Church** (Royal blue), for the accent pictures. Its details are in `../TEST-ACCOUNT.md`.
- **Not changed (Android):** the Android app's own icon lives in the android folder, which I don't touch unless you ask.

### 12. Two fixes and Stage 4f: Help and FAQ instead of the Manual (21 Nov 2026)

**Fixes**
1. **The old orange-and-green butterfly is gone** from post cards and everywhere else it appeared: the post box, book covers and office books, Calls, the complaints list and the office reports. Nothing replaces it.
   - The code is kept and switched off in one place (`pb.css`), like the on-hold features.
   - The small icon on phone notifications (the "badge") is now the Porchbook circle of people. The old one is kept in `public/old-icons/`.
   - The radio's lock-screen picture (radio is on hold) now uses the Porchbook app icon.
2. **The blank Offices picture:** the Offices page works in Light mode. The picture had been taken while the page was still fading in. The picture script now retakes any nearly blank picture, and `after-stage4e/brand/phaneroo-light-offices.png` has been taken again.

**Stage 4f: Help and FAQ** (BUILD-BRIEF.md decision 23, new page `/faq`)
- **The Porchbook Manual is hidden, not deleted:** its card on My porch and its book are behind a new `manual` switch in on-hold.ts.
- **One Porchbook FAQ, the same for every porch.** Reach it from:
  - **Your account → Help and FAQ**;
  - a small **"Questions?"** link on the Welcome screen, which works for people who aren't signed in.
- **How it looks:** a search box at the top, then questions grouped into sections. Tapping a question opens its short answer in place. Searching opens the matching answers. It uses the brand look: an olive bar with the circle of people.
- **Only you (the platform owner) can change it:** **Edit the FAQ** on the same page lets you add a question (to a section, or a new one), edit, move up or down, or remove. Admins and members can't.
- **It starts with 22 questions in 7 sections:** Getting started, My porch, Offices, Chat and calls, Public porch, Privacy and account, For churches.
  - The answers match how the app works today and the Stage 5c decisions (join requests need admin approval).
  - **Answers marked "Marked for you to check"** (only you see the mark) describe things not built yet, or details to confirm:
    - joining by request;
    - the details a church asks for;
    - using Porchbook without a church;
    - what the three rooms are for;
    - calls;
    - the public porch and following;
    - who sees phone and address;
    - changing details;
    - leaving or moving church;
    - how long approval takes.

    Saving an edited answer clears its mark.
- **Checked:**
  - Type check passes.
  - **Two-church test: 193 passed, 0 failed, 0 not private yet** (it was 188). New checks:
    - the FAQ is the same for every porch;
    - a porch admin can't change it;
    - the owner adds a question that every porch then sees, and removes it again;
    - members never see the "to check" marks.
  - **Pictures:** `../brand-pictures.html` (Light and Dark, Phaneroo and Grace Test Church, now with the FAQ), and every screen in `../after-stage4f/`, including the FAQ signed out.

### 13. Brevo checked, hydration error fixed, and Stage 5c: accounts and join requests (21 Nov 2026)

**Brevo, checked on its own pages** (brevo.com/pricing and help.brevo.com, read in the browser):
- **Free plan:**
  - **300 emails a day**, free forever, no card needed.
  - Brevo has to approve the account for sending first.
  - Transactional emails (like our codes) work on every plan through its API.
  - Over 300 in a day, up to 1,000 wait in a queue, and beyond that they're not sent.
  - Unused emails don't carry over.
  - Every free email carries a "Sent with Brevo" sticker.
- **One verified email address works:** you add it as a sender and type the 6-digit code Brevo sends to it. No domain is needed.
- **Brevo warns** that sending from a free address (Gmail, Yahoo) makes emails more likely to land in spam. Your plan to get a Porchbook domain before real members sign up fixes that.

**The "hydration" error is fixed.** The browser log is clean on every page load. The first picture the browser drew didn't match what the server had drawn; now it always starts with the loading screen, as the server does.

**Stage 5c: accounts and join requests** (BUILD-BRIEF.md decisions 14–17)
- **A Porchbook account:** full name, plus an **email confirmed with a 6-digit code** sent through Brevo, plus an **optional unique username**.
  - The code works for 15 minutes; five wrong tries means asking for a new one; at most 6 codes a day.
  - **Test mode:** with no Brevo key on this computer, nothing is emailed and the code is shown on screen instead, in a dashed box. This happens only on this computer and never in a deployed app.
  - **The Brevo key** goes only in `porch-local.json` (`"brevo": { "apiKey", "senderEmail", "senderName" }`), which git ignores.
  - **Starting a porch** also needs a confirmed email.
- **An account alone belongs to no private porch.** It can look at the public porch ("coming soon" until Stage 6), start a porch, and read the FAQ.
- **Joining a church is by request only:**
  - **The invite code or link** only finds the church.
  - **The request** asks for full name, nation, phone number and address. Each field has one line saying why the church needs it.
  - **While waiting,** the person sees "Your request is on its way", can take it back, and can look at the public porch. Their screen checks every 20 seconds, so the porch opens as soon as they're let in.
  - **Declined:** the person is told, and can ask again with a code.
  - **Nobody gets in without an admin's approval.** The old "join with a code" step now only says "send a join request".
- **People waiting to join** (new page `/waiting-to-join`, in Your account for church admins):
  - each request shows the person's name, nation, phone, address and email, with **Let in** and **Decline**;
  - admins get a notification for each new request;
  - the person gets one when they're let in or declined.
- **Existing accounts:**
  - They stay members of their churches, and count as confirmed.
  - The next time they open the app, **they're asked for any missing details** (nation, phone, address), with **Not now** for that visit.
- **My details** (new page `/my-details`, in Your account):
  - every member sees and corrects their full name, nation, phone and address;
  - **On the public porch:** an optional username, and the **"Show my church with my reactions"** switch (on by default; switching it off hides your church). These are ready for public reactions in Stage 6.
- **Member details are seen only by the member and their church's admins** (admin levels refine this in 5d). Admins see a **"Member details · admins only"** card on a member's profile.
- **Full names:** the sign-up form asks for a **Full name** (first and last). The name from a person's join request becomes the name their posts and messages show.
- **FAQ:** four answers are now true and were updated, with their "to check" marks cleared:
  - how to join;
  - what details are asked and why;
  - who sees phone and address;
  - how to change details.

  Answers you had already edited were left as you wrote them. The other marked answers (the public porch, moving church, calls, approval time) still wait for later stages.
- **Also fixed:** buttons that are links (like **Message** on a profile) showed dark text on olive. They now show white text.
- **Checked:**
  - Type check passes.
  - **Two-church test: 214 passed, 0 failed, 0 not private yet** (it was 193). New checks:
    - a code alone doesn't let anyone in;
    - a person must confirm their email first, and a wrong code is refused;
    - a request must have all the details;
    - a request waits and lets nobody in by itself, and a waiting person sees none of the church's posts;
    - **a request to Porch A never shows in Porch B's waiting list**;
    - a member who isn't an admin can't see the list;
    - **Porch B's admin can't let anyone into Porch A**;
    - A's admin lets someone in;
    - **Porch B's admins can never see Porch A's member details**, and a plain member can't see others' details;
    - members see and correct their own details;
    - declining works, and the person can ask again;
    - usernames are unique;
    - "hide my church" is each person's own;
    - existing members are asked for missing details until they give them.
  - **Pictures:**
    - `../accounts-pictures.html` shows the whole joining path with local test accounts: asked for missing details → My details → a new person's account → confirm email (test mode) → the join request with its "why" lines → waiting → the admin's People waiting to join → member details on a profile → let in.
    - Every screen is in `../after-stage5c/all-screens/`.
- **Test data on this computer** (all in `../TEST-ACCOUNT.md`):
  - **New accounts:** Hope Newcomer (let into Grace Test Church) and Joy Waiting (still waiting to join Grace Test Church).
  - **Test details** were filled in for Test Member and Grace Tester.

### 14. Many porches, steps M1 and M2: Psalmist, members for every porch type, and the membership list (25 Nov 2026)
- **Decisions recorded:** JT's answers to the three questions became BUILD-BRIEF.md decisions 35 to 37:
  - 35: nation and address are deleted (only the city is asked now);
  - 36: one-to-one chats belong to the two people;
  - 37: you show as online in every porch you belong to.
- **M1: names and types**
  - **"Gospel artist" is now "Psalmist"** everywhere: the Start a porch choices, the welcome page, Help and FAQ, the public porch's text, and the stored type. Any porch already saved as a gospel artist becomes a psalmist by itself.
  - **Every porch type has members and an invite code:** church, ministry, psalmist and organisation alike. Porches that had no code get one.
  - The church-only rules are gone. Offices can be created in any porch, and Start a porch now says "Every porch has members, and you'll be its first member and admin". The menu says "A church, ministry, psalmist or organisation porch".
- **M2: the membership list underneath**
  - A new list, `porch_members`, holds one row per person per porch, with the full name, phone and city they gave that porch.
  - The profile's porch now means **"the porch you've switched to"**, and it only counts while you're still a member there.
  - All existing screens follow it unchanged.
  - **Existing accounts:**
    - everyone becomes a member of the porch they're in;
    - whoever started a porch becomes its member and admin (**including JT's Organisation porch**);
    - the admins of ministry, psalmist and organisation porches become members too;
    - members' phone numbers are copied across.
  - **Underneath, for the next steps:** switching porches (refused for a porch you're not in) and "my porches", which the switcher (M3) will use. Two people "share a porch" now means at least one porch in common.
- **What you see change:**
  - Someone with no church who started a porch is now **inside their porch**, instead of being stuck on "Join your church's porch".
  - A starter who already belongs to a porch stays where they are, and is told the new porch is one of their porches.
  - The person who started the porch isn't asked for nation and address (they're being dropped in M4).
  - Everything else, Phaneroo included, looks the same.
- **Two gaps closed on the way:**
  - "Remove from the porch" (the roll) now only works on someone in the admin's **own** porch.
  - Someone who is also in other porches only leaves this one; their account stays.
  - The roll only shows offices of the porch you're in.
- **Rules changed:**
  - Decisions 1, 9 and 24–25 (members for all four types).
  - porchbook-state.md's "one church per person" is replaced.
- **Files changed:**
  - `porch-foundation.ts` (the list, the database questions, the one-time moves)
  - `porch-join.ts` (codes for all types, starting, switching, my porches)
  - `membership.ts`, `roll.ts`, `offices.ts`, `api.ts`, `groups.ts`, `hoo-reports.ts`, `presence.ts`, `transport-board.ts`
  - `start-porch.tsx`, `account-screens.tsx`, `frame.tsx`, `faq.ts`, `index.tsx`
  - the test helper `api/porch-test.ts`, `scripts/online-test-data.mjs`
- **Checked:**
  - The type check and the build pass.
  - **The two-church test: 230 passed, 0 failed.** All of the earlier checks still pass, with three updated for the new rules:
    - a ministry now has an invite code;
    - a member may start a second porch;
    - a made-up code finds nothing.
  - **New checks with Cara, who is in both Porch A and Porch B:**
    - switched to B she sees only B, and switched to A only A (feed and people);
    - what she posts in A stays in A;
    - switching to a porch she's not in is refused;
    - A's admin never sees the details she gave B;
    - Ben and Cara share a porch, but Ben and Abe don't;
    - B's admin has no power in A;
    - once she's no longer in A, A closes for her at once.
  - Psalmist works, and the old "gospel_artist" type is refused.
  - On this computer, the test account that started three Organisation porches is now inside the first one.
- **Pictures:** `../after-m1m2/`.
- **Not done yet (later steps):**
  - the switcher on screen (M3);
  - the new join form, and deleting nation and address (M4);
  - Serve forms are still one per person. They need to become one per porch before the switcher, so one porch's admins can't see a form filled in for another (noted for M4).

### 15. Change of direction, step N1: churches with members, ministries with admins, a new landing page (26 Nov 2026)
- **Decisions recorded:** BUILD-BRIEF.md decisions 38–46 (section 8d) replace decisions 24–34 where they clash. PLAN-MULTI-CHURCH.md has a new section 12 with steps N1 to N7; M3 to M9 are dropped.
- **Porch types:**
  - **Church**, or **Ministry**, with a ministry type: Music, Teaching, or Other (the person names it).
  - The list of ministry types is one short list in `porch-kinds.ts`, so more can be added later.
  - Psalmist and Organisation are gone.
- **Existing porches converted:** every Psalmist or Organisation porch became **Ministry, type Other**, and its old type's name ("Organisation" or "Psalmist") became the "Other" name.
  - The change is recorded, and the platform owner sees the list under "Changed to Ministry on 26 November" on "Porches waiting for approval".
  - Converted porches have no description yet, because they were started before descriptions existed.
  - On this computer: the three test porches of the local "org starter" (Test Org Porch twice, and Second Test Org).
  - Online: JT's Organisation porch (the list on porchbook.app shows exactly which).
- **One church each; ministries have admins only:**
  - Only church porches have members, and a person is a member of one church only. The database itself refuses a second church or a ministry membership.
  - A ministry has no members, no invite code and no join requests. Anyone listed as a "member" of a converted porch was taken off that list; its admins stay.
  - A church member can't start a second church, but can start (and run) ministries.
- **Landing page:** only **Create account** and **Log in**.
  - The invite-code box and "Start a porch" moved inside the app.
  - An invite link still names the church that invited you.
- **Create account:** username (unique, checked before the account is made), email and password, then the 6-digit email code. No full name at sign-up any more: that comes with joining a church.
- **Start a porch, inside the app:**
  - It's under Your account → Start a porch, on the no-church screen, and as a "Start a porch" card on the public porch for people with no church. Signed out, /start shows the landing page.
  - **Step 1:** Church or Ministry, the name, and the **country** from a searchable list of all nations (type a few letters, e.g. "ug" finds Uganda; "UK" or "USA" work too). There's no town any more. A church can still say it's a branch.
  - **Step 2 (ministry only):** its type, and a description of what it does (20 to 400 letters).
- **Porches waiting for approval:** shows a ministry's type and its description ("What it does") before you approve.
- **FAQ:**
  - New section "For ministries", with "What is a ministry porch?" and "How do I start a ministry porch?".
  - Updated answers: "What is Porchbook?", "Can I use Porchbook without joining a church?", "What is the public porch?" and "How do I start a porch for my church?". Answers JT has edited himself are left alone.
- **Rules changed:**
  - Decisions 24, 25, 29, 31 and 33 (replaced by 38–46).
  - The Stage 5a welcome screen (join with a code on the landing page) is replaced by decision 44.
- **Not in this step** (planned in section 12):
  - joining with full name, phone and city, and deleting nation and address (N2);
  - "Me / Continue as [ministry]" (N3);
  - messages and calls only within a church (N7).
- **Files changed:**
  - `porch-foundation.ts`, `porch-join.ts`, `membership.ts`, `faq.ts`
  - new: `porch-kinds.ts`, `countries.ts`, `country-picker.tsx`
  - `start-porch.tsx` (rewritten), `welcome-screen.tsx`, `frame.tsx` (Create account), `porch-approvals.tsx`, `account-screens.tsx`, `routes/index.tsx`, `routes/start.tsx`
  - the test helper `api/porch-test.ts`, `scripts/two-church-test.mjs`
- **Checked:**
  - The type check and the build pass.
  - **The two-church test: 230 passed, 0 failed.** The checks that relied on many memberships were replaced. The new checks prove:
    - nobody can be in two churches, even straight in the database;
    - a member of B can't ask to join A;
    - a ministry can't get members, even straight in the database;
    - a ministry has no invite code;
    - its starter stays in their own church;
    - a church member can't start a second church;
    - a ministry needs a description, a named "Other" type, and a country from the list;
    - Psalmist and Organisation can't be started;
    - **a ministry's type and description reach the approval list**;
    - B's admin has no power in A, and A's admin none over a member's ministry.
  - On this computer:
    - the conversion worked on the real local copy;
    - Create account was tried end to end: the username is saved, and the email-code screen follows.
- **Pictures:** `../after-n1/` (landing, Create account, the no-church screen, the public porch's Start a porch, the country list, a ministry's type and description, and the approval list).
- **Test data on this computer:** a new account, n1check@porch.test (in `../TEST-ACCOUNT.md`, with the org starter account).

### 16. Steps N2 and N3: joining with name, phone and city; "Continue as [ministry]"; Leave this church; a friendly home (26 Nov 2026)
- **N2: joining a church**
  - **The join request asks for full name, phone number and city**, each with one line saying why. It no longer asks for nation or address, and if an old phone still sends them they're ignored.
  - The church's admins see the phone and city in "People waiting to join" and on a member's profile.
  - **Nation and address are deleted (decision 35):**
    - the old details table (nation, phone, address) is emptied; the phone numbers were already copied to the membership list in M2;
    - nation and address are blanked on every join request.
  - The details now live in the membership list, one row for the person's church.
  - **Existing members are asked once for their city** (the "A few details for your church" screen, with "Not now"). My details now has full name, phone and city.
  - **Serve forms belong to the church.**
    - A form is saved for the church you're in.
    - Only that church's admins get it in the volunteer list.
    - Old forms were given their owner's church once.
    - Leaving the church deletes the form.
- **N3: "Me / Continue as [ministry]" (decision 43)**
  - For anyone who runs a ministry, tapping **their picture or the porch badge** opens **"Continue as"**. It lists "Me" (with your church) and each ministry you run, with a "Now" mark on the current one.
  - **Acting as a ministry is unmistakable:** a dark bar at the very top says "Acting as [ministry]", with a "Continue as me" button. The badge and your picture get gold rings.
  - **The ministry's own screen** shows its description, its country and approval status, the admin team, and what's coming with the public porch (posting for it, followers).
  - **While you act as a ministry, your church's private porch is closed**: no church posts, no Serve form, and posting is refused. Nothing you do as the ministry can land in your church.
  - People with no church get a "Continue as [ministry]" button on their home screen.
- **N3: Leave this church**
  - It's under Your account → Leave this church (on My details).
  - **"Are you sure"** says plainly what happens:
    - your posts, comments and messages stay in the church's porch under your name, and you can no longer see them;
    - the details you gave it, and your Serve form, are deleted;
    - any admin or office-head role there ends;
    - your account, username and ministries stay;
    - coming back needs the admins' yes.
  - A church's only admin can't leave while it has other members.
- **A friendly home for people with no church:**
  - "Welcome, @username" and a short welcome.
  - **Find your church** (an invite code, or paste the invite link; searching by name comes later).
  - **Porches you run**, with "Continue as".
  - **Start a porch**, and Porches waiting for approval for the platform owner.
  - **Help and FAQ**, and the public porch (coming soon).
- **FAQ:**
  - Updated answers: joining, what details are asked, who can see them (now "Who can see my details?"), changing them, and leaving a church.
  - New question: "How do I act as my ministry?".
  - Answers JT has edited himself are left alone.
- **Also:** a post can only be written in a church porch. Someone with no church, or acting as a ministry, is told so instead of the post being saved nowhere.
- **Rules changed:**
  - Decision 14 (nation and address on join requests) and Stage 5b (moving church).
  - porchbook-state.md's join details.
- **Files changed:**
  - `porch-foundation.ts` (acting as, church_of, my_porch), `membership.ts`, `porch-join.ts`, `serve.ts`, `api.ts`, `faq.ts`, `pb.css`
  - new: `act-as.tsx`
  - `account-screens.tsx`, `member-pages.tsx`, `pb-shell.tsx`, `frame.tsx`
  - `scripts/two-church-test.mjs`
- **Checked:**
  - The type check and the build pass. The one style-checker error is old (a line in `serve.ts` I didn't change).
  - **The two-church test: 243 passed, 0 failed** (13 new checks):
    - a join request needs full name, phone and city; nation and address are never kept; the admin sees phone and city;
    - a Serve form belongs to its church;
    - the ministry's runner can act as it, someone else can't, and its screen shows its description and admins;
    - while acting, the church porch is closed and a post is refused; "Continue as me" opens it again;
    - the only admin can't leave; leaving closes the church, keeps the posts, and deletes the details and Serve form; the person can ask to join again.
  - On this computer:
    - the real local copy updated itself;
    - existing members are asked for their city;
    - the org starter account can continue as its ministries and come back.
- **Pictures:** `../after-n2-n3/`, in seven screens:
  1. the home for someone with no church;
  2. acting as a ministry;
  3. the "Continue as" sheet;
  4. the join form;
  5. members being asked for their city;
  6. My details;
  7. Leave this church's "are you sure".

### 17. Steps N4, N6 and N7: names, the invite QR code, messages and calls within a church (26 Nov 2026)
- **N4: names (decision 28)**
  - **Inside a church, people show by their full name**, the one they gave their church. Changing your name on your profile now changes the name your church knows too, so there's only ever one name inside the church.
  - Accounts whose profile name had drifted from the name their church knows were matched once.
  - **On anything public, people show by their username.** The first public place is a ministry's admin team. The public porch (Stage 6) will use the same "public name".
- **N6: the invite QR code (decision 31)**
  - On **Invite**, a church's admins see a QR code under the invite code and link. Two buttons:
    - **Show it big:** fills the screen, with the church's name and the code under it, big enough to scan from the back of a room on a projector or TV;
    - **Download:** a printable picture with the church's name, "Scan to ask to join our porch on Porchbook", the QR code, the invite code and the link.
  - The QR code is made on the phone with a small free library (`qrcode`, MIT licence). There's no outside service.
  - **Scanning it** opens the invite link:
    - **someone new** sees "You're invited to join [church]", creates an account, confirms the email, and lands straight on the join form (tried on this computer with a brand-new account);
    - **someone signed in with no church** goes straight to the join form;
    - **someone already in a church** is told so ("A person belongs to one church…"), and the invite isn't kept.
- **N7: messages and calls (decision 46)**
  - Private messages and calls only work between **members of the same church**. It's checked on the server, in every place a message, call or ring starts.
  - Once two people no longer share a church (for example after one leaves), they can't message each other any more.
  - **While someone acts as a ministry**, they can't message or call their church, and the church can't reach them, until they "Continue as me".
  - **A ministry's admins write to each other in "Team messages"** on the ministry's own screen. Nobody else can read or write there. Calls between a ministry's admins aren't built yet.
- **The online test data script** follows the new shape:
  - one church each, with full name, phone and city;
  - join requests with a city;
  - a made-up ministry, Alpha Worship Team (TEST), run by Ada, so "Continue as" can be tried.
  - **It was rehearsed on a copy of this computer's database:** add, show, the "count only" remove and the real remove all worked. The made-up people could log in and saw the right things (the pastor sees who's waiting, Ada runs the ministry, Wanda is waiting).
  - It now also checks that the online site is on the new version before adding anything.
- **Rules changed:** decisions 28, 31 and 46 are now built.
- **Files changed:**
  - new: `invite-qr.tsx`
  - `routes/invite.tsx`, `routes/join/$code.tsx`, `act-as.tsx`, `porch-foundation.ts` (public_name, same_porch, team messages), `porch-join.ts`, `api.ts`, `pb.css`
  - `scripts/online-test-data.mjs`, `scripts/two-church-test.mjs`
  - `package.json` (qrcode)
  - DEPLOY.md
- **Checked:**
  - The type check and the build pass.
  - **The two-church test: 251 passed, 0 failed** (8 new checks):
    - a ministry's admin team shows usernames;
    - inside a church, full names, never usernames;
    - a profile name change reaches the church;
    - acting as a ministry blocks messages and calls both ways, and coming back opens them again;
    - Team messages work for the ministry's admins and are closed to anyone else;
    - after Faye leaves, Ann can't message her.
- **Pictures:** `../after-n4-n6-n7/`:
  1. Invite with the QR code;
  2. the downloaded picture;
  3. the QR shown big;
  4. scanned by someone already in a church;
  5. scanned by someone new;
  6. the new account landing on the join form;
  7. a ministry's Team messages.
- **Test data on this computer:** four "scan check" accounts (in `../TEST-ACCOUNT.md`).

- **Online test churches added (26 Nov, after the check):**
  - The script first confirmed the address was the live site's database (it has the 26 November tables). The first address JT copied was an older development copy, and the script refused it without changing anything.
  - Now online: **Alpha Test Church (TEST)** (3 members including its admin, 2 waiting), **Bravo Test Church (TEST)** (2 members including its admin, 1 waiting) and **Alpha Worship Team (TEST)** (a ministry with 1 admin, Ada).
  - Every member has full name, phone and city. Invite codes and passwords are only in `../TEST-ACCOUNT.md`.
  - JT's own account is untouched.
  - The one-go removal (count only) finds exactly the 8 test people and 3 test porches.

### 18. Two fixes from JT's phone test: scrolling on phones, and people waiting to join (26 Nov 2026)
- **1. Pages didn't scroll on JT's phone.**
  - **Why:** most screens sit in one scrolling area between the top bar and the bottom bar. That area was told to be "100% tall" inside boxes whose height was never fixed. Chrome on a computer guesses the right height; iPhones (Safari) don't. They let the area grow as tall as its contents, so there was nothing to scroll, and the bottom of the page was cut off (Your account, the profile, My details, and so on). My porch had the same weakness; it only looked fine while the feed was short.
  - **The fix:** every level of that chain now has a definite height (`frame.tsx`). The inner area is always exactly the space between the bars, on every screen at once. It also scrolls with momentum on older iPhones, and a long swipe no longer drags the whole app.
  - **Checked at phone size (390×844, touch), with real finger swipes** on all 21 screens: the 18 screens a church member sees, plus, for someone with no church, the home, the ministry screen while acting as one, and the "Continue as" sheet.
    - A tall block was added to the end of every screen, so each was longer than the phone.
    - Every screen scrolled, and its end could be reached above the bottom bar.
    - The only exception is Calls, a full-screen dialler that's meant to fill exactly one screen. It scrolls; the test block just adds empty space under it.
  - The first measuring tool I tried turned out not to scroll even a plain page, so its results were thrown away. The real check uses finger-by-finger touch events, which were first proven on a plain page.
- **2. People waiting to join were hard to find.**
  - **JT's request did arrive:** it's waiting in Alpha Test Church (TEST), sent at 14:56 with phone and city, alongside Wanda and Walter (3 waiting).
  - **New, for a church's admins:**
    - **a card at the top of My porch**, "3 people waiting to join · Review", with a big count, one tap from the list;
    - **the bell's number includes them**, and the bell's list starts with "N people waiting to join · Review". Each new request also still sends the admins a phone notification if they've turned alerts on. The count stays until each person is let in or declined.
    - **Your account → People waiting to join** stays, and now shows how many are waiting.
  - Tapping Review stays inside the app (no reload), so it goes straight to the list.
- **Files changed:** `frame.tsx`, `pb.css`, `routes/index.tsx`, `note-bell.tsx`, `notes.ts`, `membership.ts`, `scripts/two-church-test.mjs`.
- **Checked:**
  - The type check and the build pass.
  - **The two-church test: 253 passed, 0 failed** (2 new checks): Ann sees the right waiting count on My porch and on the bell; B's admin and a plain member see none of A's.
- **Pictures:** `../after-scroll-fix/`:
  - the waiting card with the bell's number;
  - the bell opened;
  - Review opening the list;
  - every screen at phone size after scrolling to its end (in `after/`).
- **Test data on this computer:** two of the "scan check" accounts asked to join Phaneroo, for the pictures.

### 19. N5 + Stage 6: the public porch, Find porches and porch pages (27 Nov 2026)
- **The public porch** (Porch → Public porch, following design-reference/Public.dc.html):
  - **only posts from porches you follow**, newest first, under "From the N porches you follow", with a **Find porches** button;
  - **every member follows their own church** (and its main church, if it's a branch) automatically, and can't unfollow it.
- **Only approved porches post publicly**, and only through their admins:
  - an admin taps their picture or the porch badge → **Continue as [porch]**, which is **now also offered to church admins**, not just ministries;
  - acting as the porch, they post publicly, see its public posts (with "Take down"), write its description, and open its public page;
  - a porch still waiting for approval is told it can post once approved;
  - **people never post there as themselves**, and there are no comments.
- **Reactions:** anyone with an account reacts (Love, Like, Touching, Deep). Under each post: who reacted, by **username**, plus their **church** for members, unless they've switched "show my church" off.
- **Find porches** (new screen):
  - search by name, filter by type (Churches, Ministries, Music, Teaching, Other ministries) and, optionally, by country from the country list;
  - each result can be **Followed or Unfollowed**;
  - churches get **Ask to join** for someone with no church, which opens that church's join form (full name, phone, city), so no invite code is needed;
  - only approved porches appear.
- **Each porch's public page** (design-reference/PorchPage.dc.html): its badge, name and approval tick, type, country, description, **Follow**, **Share** (sends or copies the page's link), **Ask to join** (churches), its branches, and its public posts.
- **Sharing into your church:** members see "Share to my church" under a public post. It posts a short note in their church's porch (Inform) with an **"Open on the public porch"** link. The public post never moves. Nothing from a private church porch ever goes public by itself: public posts live in their own tables (`public_posts`, `public_reactions`, `porch_follows`), as the brief requires.
- **People with no church:** their home now leads with **The public porch** (Open the public porch, Find porches), then Join your church (a code, or find it by name), Porches you run, Start a porch, and Help.
- **FAQ:**
  - "What is the public porch?" is updated (no longer "coming soon");
  - new: "How do I follow a church or a ministry?" and "Can I post on the public porch?";
  - answers JT has edited himself are left alone.
- **Test data:** the test-data script has a new `posts` command, which adds a few made-up public posts (each starts "(Test post)") to Alpha, Bravo and Alpha Worship Team. They belong to the test porches, so the one-go removal takes them out too.
- **Files changed:**
  - new: `public-porch.ts`, `public-views.tsx`, `routes/find.tsx`, `routes/porch/$porchId.tsx`, `routes/public/$postId.tsx`
  - `porch-foundation.ts` (can_act_as), `porch-join.ts`, `membership.ts`, `act-as.tsx`, `account-screens.tsx`, `frame.tsx`, `routes/index.tsx`, `feed-view.tsx`, `api.ts`, `model.ts`, `pb-shell.tsx`, `pb.css`, `faq.ts`
  - `scripts/online-test-data.mjs`, `scripts/two-church-test.mjs`
- **Checked:**
  - The type check and the build pass.
  - **The two-church test: 269 passed, 0 failed** (16 new checks):
    - people can't post publicly as themselves;
    - a church's admin can continue as the church, and someone who isn't its admin can't;
    - **a porch that isn't approved can't post publicly**;
    - **nothing from a private porch appears publicly**;
    - **you only see porches you follow**, members see their own church, and can't unfollow it;
    - Find porches shows approved porches only;
    - follow and unfollow change the feed;
    - **anyone can react, and people can only react, not post**;
    - reactions show usernames and churches;
    - a share is a link that stays inside its church.
- **Pictures:** `../after-stage6/`, at phone size:
  1. a church admin posting for the church;
  2. the home for someone with no church;
  3. Find porches;
  4. a porch's public page;
  5. the public porch for someone with no church;
  6. the public porch for a member;
  7. a public post shared into the church.

### 20. Fix 3 (porch admins always follow their porch) and Stage 5d: admin levels (27 Nov 2026)
- **About fixes 1 and 2** (scrolling on phones; join requests easy for admins to see): these were done and put live on 26 November, in entry 18 above, upload "Fix: pages didn't scroll on phones…". They're still in place. Today's phone-size check (25 screens with finger swipes) again found every screen scrolling to its end. The only exception is the Calls dialler, which is meant to fill exactly one screen.
- **Fix 3: anyone who runs a porch follows it automatically**, at any admin level, and can't unfollow it while they're its admin. Find porches and the porch page show "You run it · following" instead of a Follow button. For a church, only real admins count (members of it), not an old stray record.
- **Stage 5d: admin levels** (BUILD-BRIEF.md decision 18):
  - **Lead admin:** everything, including choosing admins and their levels.
  - **Membership admin:** join requests (the waiting card, the bell's number, the list, letting in), member details, the roll and removing members.
  - **Moderator:** posts and complaints. They can remove anyone's post in their church ("Remove (moderator)", with "are you sure"), and see User's complaints. **No member details.**
  - **Public page editor:** "Continue as [church]" to post on the public porch for it. Nothing else.
  - **Office head:** set on each office, as before. Sees the details of members who contacted their office, and nobody else's.
  - **Ministries:** Lead admins and Public page editors only.
  - Every admin before today is a **Lead admin**, so nothing changed for anyone already running a porch. Whoever starts a porch is its Lead admin.
  - In the code, "admin" now means Lead admin. Each other level opens only its own area, and the server checks every one.
- **Admins screen** (Porch settings → Admins, and Your account → Admins for every admin; on a ministry's own screen for ministries):
  - each admin and their level;
  - a Lead admin can **Add** (a church member, found by name; for a ministry, any account by username), **Change level** and **Remove**;
  - **a porch always keeps a Lead admin**: the last one can't step down or be removed, but **can hand over Lead** by making someone else Lead admin.
  - Leaving a church now only stops its last *Lead* admin, and tells them how to hand over Lead (no more "ask Porchbook").
- **Your account** shows each admin what their level allows: People waiting to join (Lead, Membership), User's complaints (Lead, Moderator), Admins (everyone, saying their level). Join-request notifications go to Lead and Membership admins only.
- **Files changed:**
  - new: `admin-levels.ts`, `admins-panel.tsx`, `routes/porch-admins.tsx`
  - `porch-foundation.ts` (level, has_admin_level, is_porch_admin = Lead, can_act_as), `membership.ts`, `roll.ts`, `trouble.ts`, `notes.ts`, `api.ts` (moderators remove posts), `public-porch.ts` (fix 3), `public-views.tsx`, `act-as.tsx`, `porch-settings.tsx`, `frame.tsx`, `feed-view.tsx`, `pb.css`
  - `scripts/two-church-test.mjs`
- **Checked:**
  - The type check and the build pass.
  - **The two-church test: 289 passed, 0 failed** (20 new checks):
    - a plain member can't name admins, and only church members can be admins;
    - **a Moderator can't see phone numbers** or join requests, handles complaints, removes posts in their church but never in another;
    - a Membership admin sees details and requests, but can't remove posts, post publicly or name admins;
    - **a Public page editor posts publicly but can't let people in** or see details;
    - an office head sees only people who contacted their office;
    - the last Lead admin can't step down; Lead can be handed over and back;
    - a ministry offers only Lead and Public page editor;
    - running a porch means following it, with no unfollow.
- **Pictures:** `../after-stage5d/`:
  1. the Admins screen;
  2. changing a level;
  3. adding an admin;
  4. Porch settings with Admins;
  5. a Moderator's Your account;
  6. a Moderator seeing "Remove (moderator)".
  
  Also the phone scroll check, in `../after-scroll-fix/after-5d/`.
- **Test data on this computer:** the local "scan check" account scan308484 was let into Phaneroo and made a Moderator, for the pictures.

### 21. Ready for real members (2 Dec 2026)
- **1. Database lock:** the app now tells the database *who is asking* and uses a limited database user (`porch_app`). Postgres "row-level security" then shows only rows from the asker's own church on every private table, even if a line of code forgets the church check. Set-up work and deliberate cross-church jobs (platform owner tools, deleting an account) run as the database owner. Public porch, profiles and porch settings are not locked (public or not private).
- **2. Photos and uploads in Blob storage** (private store, Frankfurt, `BLOB_STORE_ID`): post photos, profile pictures, office PDFs, Read PDFs, event flyers and note pictures. Files are handed only to people allowed to see them. Existing files: platform owner → Porches waiting for approval → **Photos and uploads** → Move to Blob storage. The "previously" video now uploads straight to the private store. Porch decorations, sounds and radio files stay in the database for now.
- **3. Forgot password:** under Log in; a 6-digit code by email (Brevo), 15 minutes, once only, signs you out everywhere; same answer whether or not the email has an account.
- **4. Delete my account:** My details → Delete my account, with "are you sure", password and a tick. Removes email, username, picture, church details, Serve form, follows, reactions, roles and the sign-in; posts stay as "A former member". The only Lead admin must hand over Lead first; the platform owner can't delete here.
- **5. Limits per hour:** 4 codes per email, 10 codes per device, 5 new accounts per device.
- **6. Privacy page** rewritten; yellow "[JT, please check: …]" marks for JT.
- **7–8. DEPLOY.md:** how to make and restore a named Neon backup (`before-real-members` not made yet: JT makes it), and the "Before inviting real members" checklist. Test data not removed.
- **Checked:** type check and build pass; **two-church test 316 passed, 0 failed** (27 new checks, including "forgetful" queries, photo privacy, password reset, limits and account deletion). Pictures in `../after-ready-for-members/`.

### 22. The database lock checked online, and new test passwords (2 Dec 2026)
- **A problem found and fixed:** online, the lock was refusing too much rather than too little. Neon runs Postgres 18, where the account that creates the limited `porch_app` account may manage it but not *switch into* it. So from the "Ready for real members" upload (about 06:40 UTC) until the fix went live (about 08:40 UTC), **signed-in screens on porchbook.app failed** with "permission denied to set role". No private data was shown to anyone: the database refused. The app now grants itself the switch when it starts (`porch-foundation.ts`). The two-church test couldn't catch this, because the local database runs as an all-powerful account.
- **Which account the live app uses:** `neondb_owner`, which owns the tables and may skip row security altogether. So "forcing" row security wouldn't help with that account. The lock instead switches to the separate, limited account `porch_app` for every question asked for a person. `porch_app` isn't a table owner, can't skip row security and can't log in, so the lock always applies to it.
- **Proved on the live database** with the new read-only `scripts/online-lock-check.mjs` (everything runs in a read-only transaction that's undone; nothing changed). All 46 private church tables have the lock on. Queries that "forget" the church check return **none** of the other church's rows, while still showing the person's own church:
  - asked as Ben (Alpha), none of Bravo's 5 rows come back;
  - asked as Cora (Bravo), none of Alpha's 19;
  - asked as Pastor Bravo, none of Alpha's 19.
- **The platform owner and private messages:** every path in the app that reads a private message first checks that the reader is one of the two people in that chat. None of the platform owner's tools read messages, and the test helper is switched off online. **Honest limit:** anyone holding the database's master key (NEON-URL.txt, the Neon console) can read everything, including messages, as with any database. Also, the database lock separates *churches*; who may read which chat *inside* a church is checked by the app's code, not yet by the database.
- **New random passwords** for all 18 test accounts: the 8 online test people and the 10 on JT's computer. They're saved only in `TEST-ACCOUNT.md` (outside the code), and each account was signed out everywhere. All 18 were checked against the database without being shown.
- **Space:** the live database uses **15.2 MB**. It had no photos stored in it (the online test data has none), so moving photos to Blob didn't change its size.
- **Checked:** the type check passes; **two-church test 316 passed, 0 failed**; the live lock check passes; the new version's logs show no more "permission denied".

### 23. Clean-ups, and Stage 7: Branches (5 Dec 2026)
- **Clean-up 1:** `tmp-new-passwords.mjs` is gone from the code. The whole git history was searched: no password was ever saved in git. They live only in `TEST-ACCOUNT.md`, outside the code.
- **Clean-up 2:** the two-church test now runs the database the way the live site does: as an owner account that is **not** all-powerful (like `neondb_owner`), switching to the limited `porch_app` account for every question. A new check, "the test database runs like the live one", fails if the app can't switch into `porch_app`. The old Monday code fails this check, so that outage would now be caught before reaching porchbook.app. **Honest note:** the local database (PGlite) always connects as an all-powerful account underneath, so the test looks at the switch permission directly rather than waiting for an error.
- **Clean-up 3:** after every push, Claude now runs `scripts/after-push-check.mjs`. It waits for Vercel to show Ready, opens the main pages, runs the live lock check, and reads the new version's logs for errors. It's written up in `DEPLOY.md` ("After every push").
- **Stage 7: Branches.**
  - **Asking:** a church's Lead admin goes to Porch settings → **Branches** → "Ask to become a branch" and picks the main church.
  - **Deciding:** the main church's Lead admin sees the request under Your account → Branches ("1 asking to be your branch") and taps Approve or Decline.
  - **Ending:** either side's Lead admin can end the link later; the branch can also cancel a waiting request.
  - **Public view:** "Branch of [main church]" shows on the branch's public page and in Find porches. The main church's page lists its branches.
  - **One level only:** a branch can't have branches, and a main church can't also be a branch.
  - **No access across the link:** members, phone numbers, messages, offices, private posts and join requests stay with each church, both ways. Members still belong to one church: a branch member is not a member of the main church.
  - **Optional sharing:** when a main church's admin writes a *public* post, a tick "Also show it to the followers of our branches" puts that post in those followers' feeds. Only public posts can be shared; nothing private.
  - Churches that already said "branch of" when they were started now show as a *request* that the main church's Lead admin decides.
- **Checked:**
  - the type check and the build pass;
  - **two-church test: 341 passed, 0 failed** (25 new checks). With Alpha as the main church and Bravo as its branch, it checks:
    - only Lead admins can ask, decide or end;
    - "Branch of" appears and the branch list shows;
    - only one level is allowed;
    - forgetful queries return nothing across the link, both ways;
    - private feeds, member details, offices and messages stay closed both ways;
    - a Bravo member is still only in Bravo, and a join request to the branch goes only to the branch;
    - sharing reaches the branch's followers and only public posts;
    - ending works from either side, and declining works.
  - the after-push check on porchbook.app passed.
- **Pictures:** `../after-stage7/`:
  1. Porch settings with Branches;
  2. Branches before asking;
  3. finding the main church;
  4. waiting for approval;
  5. the main church's Your account showing "1 asking to be your branch";
  6. the request to approve;
  7. after approving;
  8. the branch's side once linked;
  9. Find porches showing "Branch of";
  10. the branch's page;
  11. the main church's page listing its branches;
  12. the post box with the share tick;
  13. "Continue as".
- **Test data on this computer:** Grace Test Church is now a branch of Phaneroo Ministries Mbarara (for the pictures). The after-push check on porchbook.app passed: Ready, lock check OK, 0 errors in the new version's logs.
- **A slip, fixed:** while taking the pictures, one *local* test password (the org-starter account, which exists only on this computer) was shown in Claude's working output. It has been changed, and the new one is only in `TEST-ACCOUNT.md`.

### 24. Urgent: no more connections to the original creator's servers (7 Dec 2026)
- **Calls are switched off** until Stage 8 (new switch `calls` in `on-hold.ts`). Until now, every signed-in phone, on porchbook.app too, connected to the creator's call server (`porchbook-calls.onrender.com`) and gave it the person's account number and name.
  - Now there are no call buttons anywhere (People, profiles, chats, groups, "on the porch").
  - The Calls lobby sends people back to the porch.
  - The phone never opens that connection, and our own call addresses (relay, ring, decline, call setup) answer "switched off" without passing anything on.
- **Blocked attempts are no longer emailed to the creator.** When the app refused something (for example someone trying to approve a branch for a church they don't lead), it emailed the creator's personal address through formsubmit.co. Now these are only recorded in our own database.
- **The creator's Android app is hidden** (audit item A10, new switch `androidApp`):
  - the "Open the app / Download the Android app" page;
  - "Keep Porchbook running";
  - the app-update card;
  - the `porch.apk` download, whose file moved from `public/` to `kept-files/` so the site no longer offers it (kept, not deleted).
- **The radio's sound servers** (the creator's `porchbook-audio` and `porchbook-calls` on onrender.com) now refuse to be used while the radio is on hold, in case any old radio code is ever reached.
- **Checked everything else in the live app:**
  - The live database stores no working links to the creator's services. Its only leftover is an unused default storage address with no keys; it belongs to the radio, which is on hold.
  - The old Grok sign-in code only works on grok.me addresses, so it never runs on porchbook.app.
  - Firebase has no settings, so it never starts.
  - Today's devotional is still read from phaneroo.org (Phaneroo's own public website, not the creator's).
- **Checked:**
  - the type check and the build pass;
  - **two-church test: 347 passed, 0 failed**. 6 new checks:
    - a signed-in phone reaches none of the creator's servers in 15 seconds over 5 screens (only Google Fonts and YouTube);
    - the Calls lobby and the app page are gone;
    - the 4 call addresses answer 404;
    - the apk is no longer offered;
    - blocked attempts aren't emailed;
    - there are no call buttons on People.
  - On this computer, the same 15-second check as in the audit, over 7 screens with two test accounts, now reaches only Google Fonts.

### 25. JT's decisions after the feature audit (7 Dec 2026)
Everything below is **switched off, not deleted** (switches in `on-hold.ts`). The unused code goes after a week with no problems.

**Phaneroo Ministries Mbarara only (A01–A04).** My 20, Transport, the H.O.O board and "Message the My 20s" now belong to Phaneroo alone (`phaneroo-only.ts`).
- Every other church: the My 20 and Transport doors are always off, and they aren't offered in Porch settings → Tour doors, so no admin can switch them on.
- The H.O.O board and "Message the My 20s" don't show in other churches' offices.
- The server refuses all of these for anyone outside Phaneroo, even if asked directly.
- The Missions office page now has a back button while it opens (and if it can't open).

**Removed (switched off):**
- A05 "Delete events" (the wipe-all button). The server refuses it too. It also wasn't limited to one church, so it could have wiped everyone's events.
- A06 "Reset password" on a member's page. The server refuses it; members use "Forgot password".
- A08 "You appear as". "Show me on the porch" stays. "Do not disturb" returns with calls in Stage 8.
- A09 the "Property of [church]" footer.
- A10 the Android app parts (done in entry 24).
- A11 **My Space**. First, every My Space note was copied into its writer's own My notebook, as one note called "From My Space", oldest first with the date of each line.
  - The copy runs by itself once per server start and never copies twice.
  - My Space is gone from Chat, and the server takes no new notes there.
  - Opening an old My Space link says "Your notes moved", with a button that opens My notebook directly.
- A10, found while taking the after pictures: the "Get the Android app" link under the Tour was still showing. It is now hidden too.
- R01 Import old Porchbook, R02 the shelf decoration tools (Covers, Butterflies, Titles, Resize books), R03 the "Changed to Ministry" notice.
- R04–R07 were already off; checked again.

**Fixes:**
- K19: the volunteers PDF prints the church's own name, not "Phaneroo Ministries Mbarara".
- K24: the Shelf tools no longer flash on office pages while they load.
- K34: "No role yet" is gone. If the person is an admin, their page shows their level (for example "Lead admin").
- K51: Admin tools appear for each church's Lead admins, and for Membership admins with only The roll.
  - They open reliably now (before, the panel could miss the tap while Home was still loading).
  - "Message everyone" goes to the person's own church only (it already did).
- Found while doing K51: the Admin tools data call also returned Phaneroo's last old "founder note" to any church's admin. It's now Phaneroo-only. Nothing in the app showed it.

**Redesigned in the brand** (BRAND.md colours and fonts, 44px+ taps):
- K15 **Notifications**: the light sheet, pill filters, cards for each notification, a quiet "Back" under an opened post. The old leather header and bright green are gone.
- K51 **Admin tools**: a titled panel with a close button and the same list rows as Your account, grouped as Your church, Sounds and Rhemaclip.
- K12 **Rhemaclip setter**: inside Admin tools, with brand fields and buttons.
- K21 **Feedback**: a light sheet with two outlined choices and icons instead of the two black buttons.
- K30 **Shelf tools and "Add another book"**: a white card with outlined keys, a brand field and a green Add.
- K33 **People**: the bright call icons went with calls (entry 24); the list is now plain names.
- K41 **Porchbook Lite**: an on/off switch row in Your account instead of the "LITE" pill.
- K49 **User's complaints** and K50 **Edit words**: the small footer links under pages are off. Both are rows in Your account, and the "Editing words" bar and its box are in the brand look.

**Checked:**
- the type check and the build pass;
- **two-church test: 347 passed, 0 failed**. The old A-versus-B checks for Transport, My 20, the H.O.O board and "Message the My 20s" now check that both test churches are refused. The Tour-doors check uses Pray instead of My 20. New checks:
  - My 20 and Transport answer Phaneroo but refuse another church;
  - another church can't see or switch on their doors;
  - wipe-all events is refused;
  - the member password reset and the old import are refused;
  - My Space notes reach their writer's notebook and nobody else's;
  - My Space takes no new notes and is gone from Chat;
  - the volunteers PDF shows the church's own name;
  - a Lead admin's page says "Lead admin", and another church's Lead admin gets Admin tools while a plain member doesn't;
  - the old founder note isn't returned to another church.

### 26. Calls confirmed off, the creator's addresses blocked, admin actions kept to one church (8 Dec 2026)
**Calls (A07), confirmed.** Calls stay switched off, and nothing can reach the creator's call server any more:
- The calls code no longer has the creator's addresses written in as a fallback. The phone part (`line-call.ts`) only connects if our own call address is set (`VITE_CALL_LINE`, not set), and the server parts (`line-relay.ts`, `audio-worker.server.ts`) refuse unless our own server addresses are set.
- Checked on this computer with the 15-second check, and in the live site's code (see the report).

**Outside addresses.** The server now has a list of addresses it refuses to contact (`src/lib/outside-guard.server.ts`): the original creator's (onrender.com, formsubmit.co, porch.team), the Grok app builder's (grok.me, grok.com, app-builder-testing.com, x.ai) and services we never agreed (all for features on hold). A refused request never leaves the server.
- The emails of blocked attempts to the creator's personal address were already removed (entry 24). Blocked attempts are only kept in the database now.
- Feedback's "Try this first" AI helper sent what members typed to x.ai (Grok's AI). It's switched off (`aiHelp`). Porchbook's own hints still show, and every problem report goes straight to the church.
- grok.com is no longer trusted to steer Porchbook from a surrounding page.
- `scripts/live-code-scan.mjs` lists every outside address written in the live site's code.

**Admin actions kept to one church.** I went through every admin and owner action that writes to a table without a church tag.
- The radio studio, the devotional voice settings, the PorchGuy's credit and his shared screen (the city board) are one set of settings for every church. Before, any church's Lead admin (or Head of Communications) could change them for everyone, including deleting radio files. Now only Phaneroo's Lead admin can, and nobody while those features are on hold. The PorchGuy's screen answers "not found" to everyone while he's on hold.
- Reset password (switched off since entry 25) would have let any church's Lead admin reset anyone's password, even the platform owner's. If it ever comes back, it only works on a plain member of the admin's own church.
- Everything else was already limited: the FAQ, porch approvals, file moving and storage are platform-owner only; looks, sounds, offices, events, books, the roll, photos and groups are limited to the person's own church by the database lock or by the code.

**Checked:**
- the type check and the build pass;
- **two-church test: 355 passed, 0 failed**. New checks:
  - the server refuses the creator's and unagreed addresses, and still allows the agreed ones;
  - the built app's code names none of the blocked addresses, and the calls, sound, blocked-attempts and Feedback code has no creator address written in;
  - another church's Lead admin can't change the shared radio, devotional voice or PorchGuy settings;
  - the PorchGuy's shared screen is closed while he's on hold;
  - Porch B's Lead admin can't reset a Porch A member's password, remove their photo or take them off the roll.

### 27. Blocked attempts shown to the platform owner; no build details in the app (8 Dec 2026)
- **Blocked attempts** (someone trying something they're not allowed to) now show in Porches waiting for approval, for the platform owner only: who, their church, what they tried and when, for the last 30 days (the latest 5, with "Show all"). No emails.
- **Build details removed from the app's code.** One file read every app setting at once, so the build copied all of them into phones' code, including the GitHub name, login and latest commit message. It now reads only the four settings it needs.
- The undo-point tags are on GitHub too.
- Checked: the type check and the build pass; **two-church test: 357 passed, 0 failed**. New checks: the platform owner sees blocked attempts and a church's Lead admin doesn't; the built app's code holds no build details.

### 28. Stage 8, Part B: one-to-one calls on our own free setup (8 Dec 2026)
JT approved Cloudflare Realtime TURN as the call relay (STAGE8-CALLS-PLAN.md, next to this folder).

**How calls work now:**
- **Our own call line.** Phones swap the few messages a call needs (ring, answer, connection details, hang up) through Porchbook's own server and database (`line-server.server.ts`, `/api/line-relay`). The original creator's call server is not used and stays blocked.
- **Relay:** phones whose network blocks a direct connection pass the (encrypted) call through Cloudflare's relay. Our server makes a password for each call that expires after 3 hours. The Cloudflare key stays in Vercel's settings; phones never see it.
- **Kept within the free limits.** Phones join the call line only to make or answer a call (or while the Calls page is open), and leave it 90 seconds after the last call. An open app learns it's being rung from its usual 5-second message check; a closed app gets a phone alert ("Calling you on Porchbook. Tap to answer").
- We also count relayed minutes ourselves and stop using the relay at 800 GB a month (Cloudflare's free allowance is 1,000 GB), so we can't be billed.

**JT's rules:**
- Calls only between members of the same church, or between admins of the same ministry. The server refuses anything else (and records it under Blocked attempts).
- **Do not disturb** is back: a switch on the Calls page and on "On the porch now". Calls to you are turned away politely ("They have Do not disturb on"), and message rings stay quiet. It's separate from "Show me on the porch", so turning it on never shows a hidden person.
- **Recent calls** on the Calls page: the last 15 calls, each with who, in or out, answered or missed, how long, when, and a button to call back. Each person sees only their own calls.
- The **privacy page** names Cloudflare's relay and the call history.
- **Allowed outside addresses** now include rtc.live.cloudflare.com, stun.cloudflare.com and turn.cloudflare.com. The creator's stay blocked. The call code no longer uses Google's STUN either.
- Old `/call` links open the Calls page.
- With Porchbook open in two tabs, a call rings in the tab that's already on the line (usually the Calls page), instead of a second tab taking the line from it.

**Online, calls stay switched off** until JT adds the Cloudflare key and `VITE_CALLS_ON=1` in Vercel (steps in STAGE8-CALLS-PLAN.md). The test copy runs with calls on.
- 8 Dec 2026: JT added the three settings in Vercel. This small change was pushed so Vercel builds again with calls switched on.

**Checked:**
- the type check and the build pass;
- **two-church test: 368 passed, 0 failed**. New checks:
  - joining the line uses Cloudflare's STUN (no Google, no creator server);
  - an open app learns it's being rung, but only the person rung;
  - Abe can ring Ann (same church);
  - Ben (another church) is refused, and Ann never hears it;
  - Ben can't send anything into Abe and Ann's call;
  - answers and hang-ups arrive;
  - Do not disturb turns rings away;
  - each person's call history shows only their own calls;
  - **a real call between two test people, made from the Calls page with a pretend microphone, connects**.

### 29. The call experience redesigned (8 Dec 2026)
JT: calls work on his phones; now make them look like Porchbook (BRAND.md, design-reference/Call.dc.html), calm and familiar, like WhatsApp calls but in our brand. Light and Dark.

**Calls page:** titled "Calls". "Do not disturb" is one switch at the top, then a search to find someone in your church (voice and video buttons on each), then **Recent calls**: photo, full name, an incoming / outgoing / missed arrow (missed in a soft red), the time, and a call-back button. The old lobby words ("You're on the line", "Direct", "Go offline", Refresh, "No one else is online") are gone: Porchbook is simply ready for calls whenever you're signed in. The Calls page now has the normal top and bottom bars.

**Call buttons** on People, profiles, posts, comments and "On the porch now": round voice and video buttons in the church accent, drawn like our other icons. They start the call right where you are.

**The call screens** (full screen, deep olive in Light, night with an olive glow in Dark):
- **Calling:** their photo large in the middle, their name, "Calling…", then "Ringing…" once their phone actually has the call, and a round red End button.
- **Incoming:** photo, name, "Porchbook voice call" or "video call", round red Decline and green Answer. If you're busy elsewhere in the app it first shows as a **banner at the top** with the same two buttons (tap the banner for the full screen).
- **Voice call:** photo, name, a running timer, and Mute, Speaker (in the Porchbook app, where the phone lets us choose), Video on, End.
- **Video call:** the other person full screen, you in a small rounded box you can drag to any corner, the same buttons over a soft dark strip that fades after four seconds and comes back on a tap, and a **Flip** button on phones with two cameras. If their camera is off, their photo shows instead. The screen stays awake during video calls.
- **Call ended:** "Call ended · 4:32" for two seconds, then back to where you were. An unanswered call you got says "Missed call".
- **Didn't go through:** one gentle line ("Ben isn't available right now", "Ben didn't answer", "Ben has Do not disturb on", "Ben can't take your call right now", "Ben is on another call", "The call dropped"), with **Try again** (church accent) and **Send a message**.
- **Microphone or camera blocked:** a friendly card explaining how to allow it on Android and on iPhone (and in the Porchbook app), with Try again.
- **Poor connection:** a small "Connection is weak" pill instead of freezing.
- **Shrink a call** (the arrow at the top left) to keep using Porchbook: a slim green bar at the top shows the timer, Mute and End, and moves the app down so it covers nothing. (Before, a shrunk call disappeared from view, because its bar lived in the radio strip, which is on hold.)

**Locking the phone or switching apps:** the call keeps going where the phone allows it (sound keeps playing in the background on Android; iPhone may pause a web page in the background). The phone's own lock-screen controls show the call (with hang up where offered). Coming back to Porchbook takes you straight back into the full call screen.

**Smaller changes:**
- The founder-only "old call look" switch and call previews are gone (one look now).
- The security emoji row is no longer shown on the call screen (the calls are still encrypted end to end; the "Porchbook voice call" line has a small lock).
- The call line passes on a new "ringing" message (the other phone has the call), so "Ringing…" is true.

**Checked:**
- the type check and the build pass;
- **two-church test: 368 passed, 0 failed** (the real-call check now reads the new call screen's "connected" state);
- pictures of every call screen before and after, in Light and Dark: `before-calls-redesign/` and `after-calls-redesign/`, side by side in `compare-before-calls-redesign-vs-after-calls-redesign.html` (next to this folder).

### 30. Brand sweep: every leftover of the old look removed (8 Dec 2026)
JT still saw old artwork (the butterfly favicon). Everything now matches brand/BRAND.md. The full list of every picture, icon, font and look setting, where it shows and old or new, is **BRAND-SWEEP.md** (next to FEATURE-AUDIT.md).

**What JT saw, and why:**
- Browsers ask for `/favicon.ico` on their own. We had none, so they kept their old cached butterfly.
- `/favicon.svg` was still the old green/orange porch drawing.
- Every page also named a second iPhone icon, `/__grok/icon-180.png`, which was the **butterfly**.
- The phone home-screen setup (manifest) was black and listed that icon.
- The **WhatsApp/Facebook share picture** (`og.jpg`) was the butterfly on black.

**New, from the brand files** (made by `scripts/make-brand-assets.mjs`):
- **Browser tab:** `favicon.ico` (16/32/48) and `favicon.svg` (the app icon).
- **Phone home screen:**
  - maskable Android icons;
  - a manifest named "Porchbook" with olive theme and background (`#576C31`, an olive opening screen with the white circle of people);
  - one iPhone icon (`app-icon-180`);
  - an olive status bar.
- **Sharing:** a new share picture (tile logo in white on olive, "A community of communion with other believers"), and the page description now also goes to WhatsApp/Facebook. The old X "game" banner is gone.
- **Alerts:** a new alert badge from the brand mark.
- **Code emails** (sign-up and password reset, through Brevo): an olive band with the logo, a white rounded card, the code in a soft olive box, Fredoka and Source Sans 3, titled "Confirm your email" or "Reset your password" (`src/lib/porch/email-look.ts`).
- **The iPhone "Add to Home Screen" guide** said "Powered by Grok" with a car-game icon. It is now Porchbook: our icon, olive and cream, numbered steps, Light and Dark.
- **Offline page:** the app icon, "You're offline" and Try again (was one line of plain text).
- **"Something went wrong" page:** like "page not found" (was grey and red).
- **Start-up:** the moment before a page appears is cream (or night in Dark), not black.

**Old look removed inside the app:**
- The butterfly wings on book covers (offices, library, reports, account book, Feedback, radio) are now the brand mark. The old `logo.png` and `logo-text.png` are replaced by the brand logo or app icon.
- The black-and-white preacher photo on ride confirmations and the Feedback helper is now the app icon.
- The **signed-out Privacy page** was orange text in the old Fraunces font. The old colour names (orange "ink", bright-green "muted", black "paper") now follow the brand on every page, not only inside the new screens.
- The bright green, orange and dark green written into 13 screens (56 places) are now brand olive / deep olive.
- **Pictures that were downloaded but never shown now aren't downloaded:**
  - a hidden butterfly on every post card;
  - the three old switch photos, on every page;
  - the wood/leather Bible shelf textures, on Read.
- Old look choices saved on a phone (glass top, green post box, green buttons, leather bars, custom hide/door/ground/shelf photos) are no longer applied at start-up. The old looks are switched off; their settings code stays.

**Fonts:**
- The app loads only **Fredoka** (titles) and **Source Sans 3** (text); checked on every screen. "Fraunces" in FEATURE-AUDIT.md was out of date (BRAND.md changed it to Fredoka on 20 Nov). It is gone from the code: the title setting, the devotional page (also Source Serif 4 and parchment paper) and the book reader (EB Garamond from Google) all use the brand fonts now.
- Old sheets in Lora, Georgia, Courier, Helvetica and Nunito are now Source Sans 3.
- The notebook's default writing style is now Source Sans 3 ("Porchbook") and "Clean" is now Fredoka ("Rounded"). The four optional styles a member can pick for their own notes (Garamond, Lora, Handwritten, Script) stay, and load only if picked.
- Three unused font files are retired.

**Old files no longer served:**
- **75 files (about 26 MB)** moved from `public/` to `retired-assets/public/`:
  - every butterfly and old logo file;
  - the Grok install pictures;
  - old porch photos and other pictures nothing used;
  - old 3D people;
  - the preacher photo;
  - three fonts.
- They are deleted with the other old code after the trial week.
- Pictures still used by on-hold features or the switched-off old looks stay with that code (BRAND-SWEEP.md, section 5) and are not loaded today.

**New test:** `scripts/old-look-check.mjs`, now the "Brand" section of the two-church test. It fails if:
- any retired file is served again;
- any tab, home-screen, share or alert icon is an old butterfly file (checked by fingerprint, so a renamed copy is caught);
- the phone setup isn't olive with maskable icons;
- the app's code names a retired file or Fraunces.

It was tried with the old butterfly put back, and it failed as it should.

**Checked:**
- the type check and the build pass;
- **two-church test: 374 passed, 0 failed** (including the 6 new Brand checks);
- before and after pictures of 32 screens in Light and Dark, plus a browser tab, phone home screen, WhatsApp share, phone alert and the code email: `before-brand-sweep/` and `after-brand-sweep/`, side by side in `compare-before-brand-sweep-vs-after-brand-sweep.html`. The after pictures load no old picture and show no old colour on any screen.

### 31. Calls polish (9 Dec 2026)

JT approved the call redesign and asked for four small fixes.

- **Shrunk-call bar:** the bar at the top while you use the app during a call is now Porchbook olive (darker olive in Dark), not bright green.
- **"Calls" once:** the top bar on the Calls page no longer says "Calls" under the church name; only the big heading does.
- **Short call lines:** each line is now short and never cut off: "Outgoing · 9:16 AM", "Missed · Yesterday", "Unavailable · Mon" (Unavailable = their Do not disturb was on).
- **Grouped by person, like WhatsApp:** one line per person with a count, e.g. "Daniel Sample (6)", showing the last call. A tap opens each call with its time ("Today, 9:19 AM") and length. The list now looks at your last 80 calls (was 15).
- Answer stays green and End red, as on every phone.
- Pictures: `after-calls-polish/`. Two-church test: 374 passed, 0 failed.

### 32. The Manage dashboard, and a clearer Porchbook (9 Dec 2026)

JT asked for one clear place to run a porch, and for the app to feel clear and well designed. First I used Porchbook as three people and listed every confusing step (`../UX-WALKTHROUGH.md`, pictures in `../ux-pictures/`).

- **Manage (new, in the bottom bar):** a sixth tab for admins and office heads, with a count of who's waiting. The sections are:
  - **Overview:** cards for members, waiting to join, online now, posts this week and new reports; each card opens its section.
  - **Members:** search; All / Admins / New this month / Waiting; full name, phone, city and joined date; change level; remove (asks first); Let in / Decline.
  - **Tour:** each door with an on/off switch, ↑ ↓ to reorder, and Edit. Phaneroo-only doors show only for Phaneroo.
  - **Offices:** create and edit offices, heads and actions.
  - **Public page:** photo, description and public posts.
  - **Invite:** code, link, QR and reset.
  - **Settings:** accent, devotional, admins, branches, sounds, Rhemaclip and edit words.
  - **Reports:** complaints and feedback in one inbox, New / Handled.
- **Each level sees only its part:**
  - Lead: everything.
  - Membership: Overview, Members, Invite.
  - Moderator: Overview, Reports.
  - Public page editor: Overview, Public page.
  - Office head: also Offices (their own).
  - The server checks this too, not just the screen.
- **Ministries:** a ministry's screen is now its Manage dashboard: Overview, Followers (public names only), Public page and Admin team.
- **Get your porch ready (new church):** a checklist at the top of the Lead admin's Overview:
  1. choose your accent colour;
  2. write your description and add a photo;
  3. set up your offices;
  4. choose and order your Tour doors;
  5. invite your first members.

  Each step ticks itself, opens the right section, and the list goes away when all five are done. It also has a Hide button.
- **Church photo (new):** Manage → Public page → Add a photo. It shows across the top of the church's public page.
- **Your account is only about you:** grouped into You (My details, Alerts, Light/Dark) and Porchbook (Invite, Feedback, Help, …), with Leave this church apart, in red, above Sign out. The old admin rows are switched off, not deleted (`oldAdminEntries` in `on-hold.ts`). The Admin tools box on the Porch page is switched off too. The old pages (the roll, people waiting, porch settings, admins, branches) now open the matching part of Manage.
- **Walkthrough fixes:**
  - "Couldn't open Read." for every member of a new church: the app now sets up a new church's shelf itself. This would have happened on the live site too.
  - The confirm-email screen no longer says "wait a minute" when you first open it.
  - The waiting screen says you'll get an alert when you're let in.
  - "Show your church you're on Porchbook now?" is asked once, on the Porch page only, instead of floating over every page.
  - Your own page's title says "You".
  - No empty "From your church" heading in Read.
  - The 📷 emoji is now a proper camera icon.
  - "Your porches" rows have a Manage / Open button.
  - The ministry header no longer ends in a stray "·".
  - A ministry admin can open its public page without leaving "Acting as".
- **Rules changed:** none in porchbook-state.md. BUILD-BRIEF.md now says Fredoka (not Fraunces) for titles, as JT allowed.
- **Pictures:** before in `../ux-pictures/`, after in `../after-manage-dashboard/`, side by side in `../compare-ux-pictures-vs-after-manage-dashboard.html`. Two-church test: 400 passed, 0 failed (new: each admin level sees only its Manage sections; the checklist ticks itself; church photos).

### 33. Manage polish (9 Dec 2026)

JT approved the Manage dashboard and asked for four fixes.

- **Section tabs on phones:** the tab row still scrolls sideways, and now a soft fade at the edge shows there's more. The church Overview lists every section the admin's level allows under "What you can do here", below the stat cards and the checklist; each opens its section.
- **"Manage" once:** the top bar shows only the church name; the big heading says Manage (as on Calls).
- **Member details:** the phone number has two small buttons, **Call** (opens the phone's dialler) and **WhatsApp**. Numbers saved without a country code get +256 (Uganda) for these links. Long emails break after the @, never in the middle of a word.
- **/start:** fixed the "hydration" error. The server drew a different first screen than the phone (it doesn't know who is signed in), so the page now waits until it's running on the phone.
- **Start-up race:** when a new version goes live, two copies of the server can set up the database at the same moment. One step (switching on each church's privacy lock) wasn't retried when that happened, which put two harmless errors in the live log. It now waits a moment and tries again, like the other set-up steps.
- Two-church test: 400 passed, 0 failed.

### 34. Phone numbers for any country, and capital first letters (9 Dec 2026)

JT approved the Manage polish and asked for two fixes, because Porchbook is for churches in any country.

- **Phone numbers:**
  - The join form and My details have a country-code button beside the phone number. It starts at the church's own country (the one chosen when the porch was started), and anyone can pick another country.
  - Numbers are saved in full international form, nicely spaced: "0712 345678" in a Kenyan church becomes **+254 712 345 678**. A number typed with its own code (+44 …) keeps it.
  - Numbers already saved without a code were fixed once, using each church's own country code. A church with no country set keeps old numbers as they were, rather than guessing a code.
  - Phone numbers are shown spaced everywhere they appear: Manage → Members, waiting requests, member details, My details, the transport team and the event "Call" line.
  - The hard-coded +256 in Manage's Call and WhatsApp buttons is gone; they use the church's code. That code had a mistake: it removed the letter "D" instead of everything that isn't a digit, so the buttons could have had spaces in their links. Fixed.
- **Capital first letters:**
  - When someone types their full name or city, the first letter of each word becomes a capital when they leave the box, and again when it's saved ("grace newcomer" → "Grace Newcomer", "mbarara" → "Mbarara").
  - Only the first letter changes; the rest stays as typed, so McDonald, DeSouza and O'Neil are kept.
  - Small joining words inside a name stay small ("Church of the Living God", "van der Merwe"); the first word always gets its capital.
  - It also applies to church and ministry names (Start a porch), office names, and the name on your profile. Usernames and emails are never changed.
  - Names, cities, church, ministry and office names already saved were fixed once, the same way.
- **Files changed:**
  - new: `lib/porch/phone.ts` (country codes, spacing), `lib/porch/capitals.ts`
  - `membership.ts`, `porch-join.ts`, `public-porch.ts`, `offices.ts`, `api.ts`
  - `account-screens.tsx` (the country-code picker), `member-pages.tsx`, `manage.tsx`, `start-porch.tsx`, `office-screens.tsx`, `transport-team.tsx`, `routes/next.tsx`, `pb.css`
  - the test helper `api/porch-test.ts`, `scripts/two-church-test.mjs`
- **Two-church test:** 410 passed, 0 failed. The new checks cover:
  - a Kenyan church: the code's country, saving with +254, a +44 number kept;
  - capitals, with McDonald and DeSouza kept as typed;
  - the once-only fix of old details, including a church with no country set;
  - capitals on church, ministry and office names.
  - The privacy checks now look for phone numbers in the new spaced form. In the old form they would have passed whether or not a number leaked.
  - This run also covers the earlier Call/WhatsApp change.

### 35. Capitals after an apostrophe or hyphen; "Set your country" (9 Dec 2026)

JT approved entry 34 and asked for two follow-ups.

- **Capitals after an apostrophe or hyphen:**
  - The letter after the apostrophe in a name like O'Neil now gets its capital ("o'neil" → "O'Neil", "d'souza" → "D'Souza"). This only happens when a single letter comes before the apostrophe, so "St. John's" and "don't" stay as they are.
  - After a hyphen a new word starts ("mary-jane" → "Mary-Jane").
  - The rest of each word is still kept as typed.
  - The one-time tidy of names already saved runs again with the new rule (renamed to v2). It's safe to run twice.
- **"Set your country":**
  - A church with no country gets a **Set your country** step at the top of "Get your porch ready". While the country is missing, the checklist shows even if it was hidden or the other steps are done.
  - Manage → Settings has a new **Country** item for every church. It shows the current country, and the Lead admin can change it with the same searchable list as Start a porch.
  - When the country is saved, that church's numbers saved without a code (members and join requests) get the country's code, and the screen says how many. Other churches are never touched.
  - Only the church's Lead admin can set it, and only to a country from the list.
- **Live churches with no country:** none. All 4 churches and 2 ministries on the live site have a country, so for now the step only shows for a church started without one.
- **Files changed:** `capitals.ts`, `membership.ts` (`fixChurchPhones`), `manage.ts` (`setPorchCountry`, the country step), `manage.tsx` (checklist step, Settings → Country), `api/porch-test.ts`, `scripts/two-church-test.mjs`.
- **Two-church test:** 417 passed, 0 failed.
  - New checks: O'Neil and Mary-Jane, "St. John's" kept, the country step showing even after Hide, only the Lead admin setting it, old numbers fixed with the right code and counted, other churches untouched, and the step ticking itself.
  - The earlier checklist test church now has a country, as every church started through Start a porch does.

### 36. Backup made; privacy page finished (9 Dec 2026)

- **Backup:** JT made the Neon backup branch `before-real-members` on 9 Dec 2026. It's in DEPLOY.md's backups table, and step 1 of "Before inviting real members" is ticked.
- **The privacy page (/privacy) is finished with JT's answers.** All the yellow "[JT, please check: …]" marks are gone.
  - **Date:** 9 December 2026.
  - **Who runs Porchbook:** "JT (John Traver Ssali), who runs Porchbook". Only he can reach the database, and only to keep it working and safe.
  - **Contact:** privacy@porchbook.app, shown where the page says who runs Porchbook and under "How to delete it".
  - **The four companies are named:** Vercel (hosting and file storage), Neon (database), Brevo (email codes) and Cloudflare (call relay).
  - **Neon's region:** Frankfurt, Germany (AWS eu-central-1). Only the host name was read from the connection details; nothing secret was printed.
  - **History:** the database keeps 6 hours of its own history (the free plan's default and maximum), and named backups are made before big changes and deleted once a change has settled.
  - **Minimum age:** 13 and over; younger children take part through a parent's account.
- **Brought up to date with how Porchbook works now:**
  - No comments: "comment" is gone from what we collect and from account deletion.
  - Calls are on, only within one church, and never recorded. Cloudflare's relay passes them on encrypted, without hearing or seeing them.
  - Each person's call history (who, when, answered or not, how long) is kept, and each person sees only their own last calls.
  - Churches and ministries can add a public photo to their public page.
  - Phone numbers are saved with their country code.
  - The PorchGuy artwork credits are removed while he's on hold.
- **Files changed:** `routes/privacy.tsx`, `DEPLOY.md`.
- **Two-church test:** 417 passed, 0 failed.

### 37. Launch prep: test data removed (10 Dec 2026)

- **Listed everything on the live site first** (read-only), for JT to check:
  - TEST: 3 porches (Alpha, Bravo, Alpha Worship Team) and 8 `@test.porchbook.app` accounts.
  - REAL: Phaneroo Ministries Mbarara, That Fit Community and Manifest Al Zahya, and 9 real accounts.
- **Removed the test data** with `online-test-data.mjs` after JT confirmed. The count run first said 8 test accounts, 3 churches and 68 other rows, with 0 real people affected; then it removed them. The test passwords section was deleted from `TEST-ACCOUNT.md` (the local-only test accounts stay).
- **The live lock check after removal:**
  - Its "forgetful query" checks used to ask as the test people, so with them gone they reported failures.
  - It now asks as one real member of each church that has members, and checks no other church's rows come back. It prints only counts, never names or content, and stays read-only.
  - Result: OK. Until a second church has members, this can only show that no other church's rows leak in; it can't prove another church's rows are hidden.
- **DEPLOY.md:** checklist steps 5 and 7 ticked.
- **Not done yet, waiting for JT:**
  - Step 8: the live platform owner is visionbearer.dya@gmail.com, not johntraver29@gmail.com.
  - Removing Phaneroo Ministries Mbarara: it's built in as porch 1 and comes back at every start unless the code changes.
- **Files changed:** `scripts/online-lock-check.mjs`, `DEPLOY.md`.

### 38. Phaneroo (porch 1) retired (10 Dec 2026)

JT decided to remove the built-in Phaneroo Ministries Mbarara for good. Phaneroo will be started again as an ordinary church through Start a porch.

- **The app no longer makes porch 1.** Phaneroo was built into the code as porch number 1 and recreated at every start. Now it's only made when `PORCH_PHANEROO=1` is set, which only the two-church test's own throwaway database does. It isn't set on the live site.
- **Phaneroo-only features are off:** My 20, Transport, the H.O.O board, "Message the My 20s" and the phaneroo.org devotional only ever appeared for members of porch 1, so with no porch 1 nobody gets them. Their code stays.
- **Nothing reaches for porch 1 any more:**
  - Rows saved without a church used to be given to porch 1. Now they're left alone.
  - Phaneroo's 8 offices and its first-admin step only happen where porch 1 exists.
  - On a fresh database, starting settings that belong to no church are dropped rather than left without a church.
  - A new porch always gets number 2 or more, so Phaneroo's features can never land on someone else's church.
- **New script `scripts/remove-porch.mjs`:** removes one porch and everything kept for it.
  - It counts first, and `--yes` really removes.
  - It refuses a porch that still has members or admins.
  - It shows counts only, and it's all or nothing.
- **Two-church test:** 424 passed, 0 failed.
  - The main run still makes Phaneroo, as a third church for the privacy checks.
  - A new last part starts a second copy without Phaneroo, set up like the live site. It checks:
    - the app starts and no porch 1 is made;
    - the pages open;
    - a new church is never number 1;
    - offices, Manage and the feed work;
    - Phaneroo's own doors stay off;
    - no errors are logged.
  - The first version of this part found two problems a fresh database would hit, both fixed: settings rows with no church, and the first new church taking number 1.
- **Live porch 1:** removed on 10 Dec 2026, after the 4 people waiting were emailed (see entry 39).
- **Files changed:**
  - `porch-foundation.ts`, `offices.ts`, `nuggets.ts`
  - new: `scripts/remove-porch.mjs`
  - `scripts/two-church-test.mjs`

### 39. The owner's Platform section; Phaneroo's way cleared (10 Dec 2026)

JT approved Manifest Al Zahya but had to search for it, so the owner now has one clear place for this.

- **New Platform tab in the bottom bar (owner only),** with a globe icon and a badge counting porches waiting for approval.
  - With both Manage and Platform the bar has seven tabs, so they share the width.
- **Inside Platform:**
  - **Waiting for approval:** Approve or Decline right there.
  - **All porches:** each one's status, members and Lead admin. Porches with no admin show "No admin" in red, and a line says how many there are.
  - **Assign a Lead admin:** choose a porch and type an email or username. It refuses with a clear reason if:
    - nobody has that email or username;
    - it matches more than one account;
    - the person is a member of another church ("A person belongs to one church…");
    - they haven't confirmed their email.
    For a church, the person also becomes a member. For a ministry, they become its Lead admin.
  - **Blocked attempts** and **Photos and uploads** moved here.
  - /porches-waiting now leads to /platform. The Your account links say "Platform".
- **A new porch is waiting →** the owner's bell shows "N porches waiting for approval" (Review opens Platform). The owner also gets a phone alert, and a short Brevo email in the same look as the others ("New porch waiting: …", with an Open Platform button). A failed alert never stops someone starting their porch.
- **Platform owner:** unchanged, as JT asked. Only visionbearer.dya@gmail.com ("John Travis Ssali"). DEPLOY.md step 8 is ticked.
- **Phaneroo:** a new church called "Phaneroo Ministries Mbarara" can be started normally. The test checks it isn't number 1 and has none of the old Phaneroo's offices, posts, doors or automatic devotional. It can still link phaneroo.org's devotional page as "A website".
- **New scripts and guide:**
  - `scripts/tell-phaneroo-waiting.mjs`: the one email to the 4 people who were waiting to join the old Phaneroo porch. It only shows the email unless given `--yes`.
  - `../SETUP-GUIDE.md`: how to set up a church porch with "Get your porch ready", written for Manifest Al Zahya and Phaneroo's leaders.
- **Two-church test:** 434 passed, 0 failed. It includes 8 new Platform checks and the clean-new-Phaneroo check.
- **Done on the live site (10 Dec 2026, after JT approved the wording):**
  - The email went to all 4 people who were waiting to join the old Phaneroo porch (4 of 4 sent). The script now reads the Brevo key straight from BREVO-KEY.txt with `--key-file`, never printing it.
  - The old built-in Phaneroo porch (#1) was then removed with `remove-porch.mjs`: 23 rows (4 join requests, 2 follows, 1 post, 9 offices, 3 switches, 2 Read shelf items, 1 transport event, its settings).
  - Nothing is left for porch 1, it doesn't come back, and the name is free. Live porches now: That Fit Community and Manifest Al Zahya. Live lock check OK.
- **Files changed:**
  - new: `platform.ts`, `platform-count.tsx`, `routes/platform.tsx`
  - `porch-approvals.tsx`, `porches-waiting.tsx`, `frame.tsx`, `pb-shell.tsx`, `pb.css`, `note-bell.tsx`, `notes.ts`, `porch-join.ts`, `email.server.ts`, `email-look.ts`, `account-screens.tsx`
  - `scripts/two-church-test.mjs`

### 40. The whole app's user experience, fixed properly (10 Dec 2026)

JT: "The user experience still isn't right… Fix it properly across the WHOLE app." The rules are written down in **UX-RULES.md** (next to BUILD-BRIEF.md), with an audit of every screen (rating before → after).

- **Back everywhere (rule 1).**
  - The top bar has a Back arrow on every screen that isn't one of the main tabs, and while a panel is open on a tab (a Tour door, an open book).
  - It goes to the previous screen. A page opened straight from an alert or a link goes to its parent instead (a chat → Chat, a person → People, a Manage page → Manage).
  - New shared pop-up (`sheet.tsx`): Cancel/Done at the top, closes on tap outside, swipe down, Escape and the phone's Back.
  - The notifications, a post opened from a notification, Forgot password and Feedback now close with the phone's Back and/or a tap outside. Privacy has a Back.
  - `?door=events` (and the other Tour doors) opens the door again: Manage → Tour → Edit works.
- **Nothing covers the bars (rule 2).**
  - The Bible, devotional, notebook and church books used to cover the top bar and menu bar. They now sit between them, with a **full screen** button that hides the bars while reading.
  - The notifications panel stops above the menu bar; tapping a tab closes it.
  - The "Show your church you're on Porchbook?" question sits in the page instead of floating over the posts.
- **Chat, rebuilt like a messaging app.**
  - Conversation: one header only (Back, face, name → their page, search, voice and video call); the app's top bar and menu bar step aside.
  - The typing box stays just above the keyboard on iPhone and Android.
  - **Send photos** (camera button; made smaller on the phone first; stored like post photos; tap to see it large).
  - **Ticks:** a clock while sending, ✓ sent, blue ✓✓ once they've opened the chat.
  - **Press and hold a message:** a sheet with reactions, Reply, Copy, Edit, Star, Pin, Delete for me, Delete for everyone.
  - Day labels as small pills.
  - List: the alerts card is small, closable, and shown once.
  - **Groups** open as a group conversation (names on bubbles). Tap the name for **Group info**: members, Leave; the leader adds or removes people.
  - **Office chats** show Sent → Confirmed → Answered at the top.
- **Events, rebuilt.**
  - Upcoming | Past tabs.
  - Cards with flyer (or a date tile), title, date and time, place, and how many are going.
  - Each event opens as its own page: large flyer, details, **Open in Maps**, **I'm going** / Maybe / Can't go, **Add to calendar** (a calendar file the phone opens), **Share**.
  - Admins add and edit from Manage → Tour → Events → Edit.
- **Read, rebuilt.**
  - Four sections: Bible, Today's devotional, Church books, My notebook (room for reading plans), with helpful notes when a section is empty.
  - **New Bible reader:**
    - easy book → chapter picker;
    - Previous / Next chapter;
    - remembers the book, chapter and verse;
    - text size (6 steps) and Light / Sepia / Dark reading;
    - comfortable line width;
    - search;
    - tap verses to highlight them (4 colours), save, copy or share;
    - a "Saved verses" list;
    - full screen (tap the page to show or hide the controls).
    - The old reader's dictionary and word study are one tap away.
  - **Devotional:** date, title, highlighted verse, comfortable text, A−/A+ size (shared with the Bible), Share, the earlier days, full screen.
- **Smaller things.**
  - The People list's call buttons no longer touch the card edge.
  - Manage → Tour arrows are finger-sized.
  - Help, Find porches and Start a porch name themselves under the church name.
  - In a chat on a small phone the header buttons are a little smaller, so the name fits.
- **Pictures:**
  - `../before-ux-fix/` and `../after-ux-fix/`: every screen, Light and Dark, 360 px and 430 px.
  - `../after-ux-fix/compare.html` puts them side by side.
  - Scripts: `../ux-fix-pictures.mjs` and `../ux-compare.mjs`.
- **Two-church test:** 3 new checks on a 360 px phone: every non-tab screen has a Back at the top left; nothing fixed covers the menu bar (5 tabs and 6 other screens); in a chat the typing box stays visible, also with the keyboard up.
- **Database:** two new columns on `messages` (`photo`, `photo_mime`), added at start-up like the others.

### 41. Fixes from JT's review of the after pictures (10 Dec 2026)

- **Events:** Upcoming / Past are real tabs now (they showed as squashed text "UpcomingPast"). The intro says "What's coming in our church." for churches and "our ministry" only for ministries.
- **Tour:** the Pray picture showed Groups because the picture script reloaded the page with the Groups door still open (a reload keeps your place). The Pray door itself was fine; the script now starts from a clean Tour.
- **Tour:** the "Light · Dawn · Dusk · Night" row is gone from above the doors. It now sits in Your account → Look, under Light / Dark, as **Brightness: Full · Softer · Dimmest**. Help and Porch settings say where it is.
- **Porch:** only one message about being seen: the "Show your church you're on Porchbook now?" question until you answer it, then a small line ("You're hidden from the porch · Show me ›" or "N on the porch now · Who's here ›").
- **Read → Church books:** members see "Your church hasn't added books yet." Only admins see how to add one, with an **Add a book** button that jumps to the shelf tools.
- **Groups:** the lonely "Leaders" heading is now a clear button for admins: **Choose who can start groups**.
- **Chat:** search moved into a **⋮** menu in the conversation header (Search this chat, Starred messages, View their page). The name can wrap onto two lines instead of being cut off ("Daniel Sam…").
- **"Hydration failed" errors:** the picture script now records which screen each one comes from. The last one was the Log in page (the server drew the welcome page while the phone drew nothing yet); it now waits until the page runs on the phone, as /start does. A full picture run shows 0.
- **Found in my own pass over the pictures:**
  - Offices said "Each church sets up its own offices." to everyone; removed (meant for admins).
  - The office page had two Back buttons (top bar and an in-page "‹ Offices"); the extra one is hidden.
  - Manage and Calls had an empty label under the church name in the top bar; they now say "Manage" and "Calls" like every other screen.
  - Your account → Your porches cut off "Church · you're an admin"; it wraps now.
  - Notebook's "+ New note" broke over two lines; it's a single "+ New" button now.
  - The gap under the "waiting to join" card on the porch is gone.
  - The Forgot password picture couldn't open (the script didn't tap Log in first); fixed in the script.
- **Two-church test:** 437 passed, 0 failed.

### 42. Five changes: Read on desktop, menu highlight, join QR card, "Porch" wording, prayer in the background (10 Dec 2026)

- **Read on desktop:** on wide screens the black reading panel beside the shelf ("Choose a book on the shelf.", and any open book) ran down over the menu bar. Everything pinned to the bottom of a screen now stops above the bars at the bottom, measured live (the menu bar, plus the new mini-player when it shows), at every width. That covers the book panel, a book on a phone or tablet, the full-screen button, the "said" note and the notes shade. The pictures now include tablet (768 px) and desktop (1440 px) widths. The two-church test's "nothing covers the menu bar" check now also runs on a tablet and a desktop, across 5 screens and every Read view.
- **Menu: the section you're on is unmistakable.** The tab you're on has a soft olive pill behind its icon and label, a filled icon and a bold, darker label. The other tabs are plain and lighter. The change is instant, in Light and Dark. The church accent stays in the number badges. On wide screens each tab stays a compact pill instead of stretching. (There is no separate desktop side menu; the same bottom bar is used at every width.)
- **New join QR card** (Manage → Invite, the Invite page, "Show it big", and the downloads):
  - Rounded, joined-up dots in Porchbook's deep olive #576C31 on white, not the church accent.
  - Rounded-square corner markers with a round centre.
  - The Porchbook circle-of-people mark in a white-ringed olive circle in the middle.
  - The church's name in Fredoka, olive, under the code, with a thin olive frame around the card.
  - Highest error correction (H) and a quiet margin of 4 dots all round. The name sits below that margin.
  - **Download for printing** gives a 2400-pixel PNG. **Download as SVG** is there too.
  - Drawn by Porchbook itself with the free qrcode library it already had; nothing new is sent to phones.
  - **Proof it scans** (scripts/qr-scan-check.mjs, also run inside the two-church test): 4 churches, including a very long name and one with accents, at 7 sizes from 240 to 2400 pixels. All 56 readings gave back the exact join link. Two free readers were used: ZXing reads the whole card with the name, and jsQR reads the code.
  - On the way, the test caught two real faults, both now fixed. Hairline seams between the dots confused readers, so all the dots are now drawn as one shape. The name sat inside the code's blank margin, so it now sits below it. jsQR alone still mistakes the letters of a long name for corner markers, which is why it reads the code without the name and ZXing reads the whole card.
- **Wording: "Porch" where it means the place your church gathers.** Changes:
  - "Porchbook is quiet" → "The Porch is quiet" (the empty Porch feed).
  - "Show your church you're on Porchbook now?" → "Show your church you're on the Porch now?" (the presence question).
  - "Edify the Porchbook community" → "Edify your church on the Porch" (the post slides).
  - "Let others know you're on Porchbook" isn't in the app's wording any more (no screen shows it).
  - Every other "Porchbook" means the app or brand and stays. That covers welcome and sign-in, alerts, "Refresh Porchbook", "Keep Porchbook running", "That person hasn't joined Porchbook", approval by Porchbook, invite messages to people outside, emails, the privacy page, Help/FAQ and the page title.
- **Prayer keeps playing in the background, like a music app:**
  - Pray now plays through one shared background player (a real `<audio>` element that lives outside the screens, in src/lib/porch/bg-player.ts). It loops and keeps going while you move around the app, switch apps or lock the phone.
  - The phone's lock screen and notification show **"Praying · [church name]"** with the Porchbook icon, plus Play/Pause and Stop.
  - Stopping in the app, or Stop on the lock screen, stops it cleanly: silence, the controls disappear, and Porchbook Radio may come back.
  - A **mini-player** bar (Pause/Play, Stop) shows just above the menu bar while a sound is playing or paused, never over it.
  - The future Radio (Stage 9) can use the same player: `playSound({ id: "radio", … })`.
  - **Porchbook's own quiet prayer music** (public/prayer-quiet.mp3, made for Porchbook, 96 seconds, loops without a join) plays when a church hasn't chosen any. Before, Pray did nothing without music set.
  - Two faults the new test found, both fixed:
    - The Pray door started the sound on touch-down, and phones only let a page start a sound from a finished tap. It now starts on the tap.
    - The offline helper (public/sw.js) tried to save the pieces a sound file is fetched in. It couldn't, so it handed the player nothing ("no supported source"). It now leaves those piece-by-piece requests to the browser and only saves whole files. This would have stopped prayer music on phones that had Porchbook open before.
  - Admins can set the prayer music to a link to a sound file (.mp3 and similar, https only), or go back to the quiet music. A YouTube link still works, but YouTube can't play in the background, so the setting says it stops when people leave Porchbook. The sound link is stored per church (new column `prayer_track.audio_url`, added at runtime).
- **Two-church test: 448 passed, 0 failed.** New checks for the wider menu-bar check, the QR proof, the prayer player (plays, lock-screen title and buttons, keeps playing while hidden and on other screens, mini-player above the menu bar, lock-screen Pause/Play/Stop, mini-player Stop) and prayer links staying in their own church.

### 43. Prayer music, Manage books, Chat and Read on big screens, QR icon, Copy invite link (11 Dec 2026)

- **New permanent rule (UX-RULES.md rule 7):** every screen is checked at phone, tablet AND desktop widths, every time. The pictures are taken at 360, 430, 768 and 1440 px, and the two-church test now checks the menu bar, the Read column, Chat and button labels at tablet and desktop widths.
- **Prayer: one player only.**
  - The old Pray sound (a hidden YouTube player) is gone completely. Pray plays only through the one background player: the church's chosen music, or Porchbook's built-in quiet music when the church has chosen none.
  - The mini-player bar and the Pray door always show the true state (Playing / Paused), and the bar's buttons control that same sound.
  - The bar shows on tablet and desktop too, just above the menu bar (never over it), including in Chat.
  - **Upload** (the main way): admins upload an MP3 or M4A, up to 10 MB. It is sent in pieces of up to 3 MB (Vercel refuses bigger requests), checked to really be a sound file, and stored in Blob (a church's own folder). Members play it in pieces too, which iPhones need.
  - **Paste a link** is still allowed, but it is tested when saving: it must be https and must really answer with a sound file. YouTube, Spotify, Google Drive, SoundCloud, Apple Music and similar pages are refused with a clear message that explains uploading instead. A **Preview** button plays a link before saving.
  - **Where admins change it:** a "Change prayer music" button in the Pray door itself (admins only), and Manage → Tour → Pray → Edit. Both open the same simple page: the current music (with Play), Upload, Paste link, and "Remove (use the built-in music)".
- **QR code icon:** the people mark is now centred by eye in its circle (it used to sit low, with more space above it than below) and is about 17% smaller; the circle is the same size. The scan proof was run again: all 56 readings (4 churches, 7 sizes, 2 readers) gave back the exact join link.
- **Copy invite link:** a button in Manage → Invite and on the Invite page copies the join link and shows "Copied" for 2 seconds (if a phone refuses, it says to press and hold the link).
- **Read and church books:**
  - On tablet and desktop the Bible, devotional, notebook and church books sit in a centred reading column (720 px), not in the left half. Full screen on desktop is centred too.
  - "Shelf tools" (Rename / Select / Add another book) are gone from Read and from under the Bible chapter.
  - **Manage books** (its own page, with Back), for admins only: in Read → Church books and in Manage → Tour. Add a book (title, optional cover picture), then upload a PDF or write the pages; rename, change or remove the cover, move up or down, remove (after a question).
  - Members see a tidy shelf of book covers (the same size on every screen, three across on a phone; a book without a picture shows its title on the cover); tapping one opens it in the reader with Back and full screen.
  - The pictures caught two faults on the new Manage books page, both fixed before pushing: its style names clashed with the old book reader's (a cover picture was drawn over the top bar, and the heading was embossed), and the cover picture chooser was the browser's plain "Choose File" (now a "Choose a picture" button).
  - The empty grey "Add" box is gone, and the test now checks that every button has a visible label at tablet and desktop widths.
  - Help and FAQ: new question "How do I add books for my members?" (For churches); the manual has a Church books paragraph.
- **Chat on tablet and desktop:** two panels like WhatsApp on a computer: the chat list on the left, the open conversation on the right, and "Choose a chat" when none is open. Groups open the same way. The old dark patches are gone: Light mode uses the light theme colours, and Dark mode uses the dark theme's own card and background colours. Phones are unchanged.
- **Not tested on real phones** (only in a desktop browser here). What to expect: on Android, prayer music keeps playing with the screen locked, with lock-screen controls. On iPhone Safari it keeps playing when locked, with lock-screen controls; a Home Screen web app may stop when you switch to another app. Uploading to Blob and playing from Blob on the live site could only be tested here with the stand-in storage.
- **Two-church test: 474 passed, 0 failed.** New checks: prayer upload (pieces, real-sound check, admins only, stays in its church, served in pieces), link refusals (YouTube/Spotify/Drive, http, private addresses), the one player (bar and door agree, bar buttons control it, bar on tablet and desktop), Change prayer music (admins only) and the Prayer music page, Manage books (add with cover, order, remove, members refused, cover private to the church), the members' shelf, no Shelf tools, the FAQ question, Copy invite link, the centred Read column and two-panel Chat at tablet and desktop, and visible labels on every button at those widths.
- **Pictures:** before-11dec/ and after-11dec/ (in porchbook-code), 20 screens at phone, tablet and desktop in Light and Dark; side by side in after-11dec/compare.html.

### 44. Big uploads go straight to storage (12 Dec 2026)

- **The problem:** Vercel refuses any request to Porchbook bigger than 4.5 MB. A church book (PDF, Word, EPUB or text, up to 8 MB) was sent to /api/read-pdf in one request, so a book between 4.5 and 8 MB would have failed online. Prayer music went in 3 MB pieces through the database: it worked, but every song passed through the server and sat in the database for a while.
- **Now both go straight from the phone to Vercel Blob** (the private store), in three steps (src/lib/porch/direct-upload.server.ts and direct-upload.ts):
  1. **Start:** Porchbook checks the person is an admin, and the file's name, type and size (prayer music: MP3/M4A, 10 MB; books: PDF, Word, EPUB or text, 8 MB, into one of the church's own books). Nothing is sent yet if any check fails.
  2. **Sign:** the browser's Blob library asks for a signed upload address. Porchbook checks the admin again and that the place is inside the church's own folder, then signs it with Vercel's signed tokens: one file only, only the allowed types, the size limit, 30 minutes. The file then goes straight to Blob.
  3. **Saved:** Porchbook reads the file back from storage and checks it again: not too big, and really an MP3/M4A or really a PDF/Word/EPUB inside. Only then does it become the prayer music or the book. A file that fails is deleted.
- Replacing a book's PDF now also deletes the old one from storage.
- **On a test computer** there is no Blob store, so a stand-in (/api/local-blob) takes the upload. The browser runs exactly the same Blob library code, pointed at the stand-in, with addresses Porchbook signs itself. Online the stand-in refuses everything.
- **Tested** (two-church test): a 5.5 MB MP3 and a 5.3 MB PDF upload fine. Porchbook's own routes only receive three small messages; the file goes in one signed PUT to storage. Members get the whole file back, and the other church can't. Still refused:
  - files over the limit (before sending);
  - the wrong kind of file, by name (before sending) or by content (after it lands, and it is deleted);
  - members who aren't admins;
  - another church's admin asking for an address in this church's folder;
  - an upload the stand-in didn't see signed.
- **Not tested here:** the real Vercel Blob signing and upload online (only test data on this computer). The first real upload on the live site is the proof. If Blob refuses it, the admin sees "The upload stopped…" and nothing changes.
- **Two-church test: 482 passed, 0 failed.**

### 45. Bigger book and prayer files, a storage allowance per church, and a compress link (12 Dec 2026)

- **Why:** a real church book (13 MB) was refused ("8 MB at most").
- **New limits:** a book file may be up to **25 MB** (was 8 MB), prayer music up to **20 MB** (was 10 MB). All the other upload checks are unchanged:
  - admins only;
  - the file types;
  - checked again after it lands;
  - only the church's own books.
- **Opening big books now works online too.** Vercel won't send back more than 4.5 MB in one answer, and opening a book sent the whole PDF at once. So any PDF over 4.5 MB would have uploaded and then failed to open. The app now fetches a book in 3 MB pieces (src/lib/porch/book-pieces.ts; /api/read-pdf answers Range requests). Downloading a book for offline reading works the same way.
- **Storage allowance per church: 150 MB** for all its uploaded files (src/lib/porch/church-storage.server.ts, church-storage.ts):
  - **What counts:** books, book covers, prayer music, post photos, event flyers and the church photo. Profile pictures, chat photos, note pictures and office PDFs don't count: they aren't the church's uploads.
  - **Refused when full:** an upload that would go over is refused before anything is sent, with a clear message. For example: "Your church's storage is full: 140 MB of 150 MB is used, and this file needs 13 MB. An admin can delete big files in Manage → Settings → Storage." A file that replaces another (prayer music, a book's PDF, a cover, the church photo) only counts the difference.
  - **Manage → Settings → Storage:** "Storage used: X MB of 150 MB", a bar, and the 25 biggest files, each with a Delete button (asks first). Deleting keeps the book, post or event, without that file.
  - **Platform → Storage (owner only):**
    - total Blob storage across all churches, "X MB of 1 GB (free plan)", with a warning from 80%;
    - each church's use;
    - setting one church's allowance (10 to 1024 MB).
  - **Measuring sizes:** each file in Blob is measured once (one "head" call), and the size is kept next to it, so the free plan's monthly calls aren't spent. The Platform total uses Blob's own list (one call per 1,000 files).
- **Compress link (books):**
  - **Always shown:** under every PDF upload button in Manage books (and the "Upload PDF" of an empty book in Read) there is a small line, "File too big? Compress it free at iLovePDF ↗" (opens https://www.ilovepdf.com/compress_pdf in a new tab), with the grey note "iLovePDF is an outside service; use it only for files meant to be shared."
  - **On a size refusal:** a PDF refused for size (over 25 MB, or the church's storage full) shows the message with the same link as a button, "Compress it free, then upload again".
  - **Not shown in the reader's top bar:** the reader's small "Replace" button sits in its top bar, so there the link only appears with a refusal, not always.
- **Prayer music too big:** the message says the limit and suggests a shorter song or a lower-quality MP3 (128 kbps). There is no link.
- **iLovePDF on the outside list:** added to src/lib/outside-guard.server.ts as a **link only** (LINK_ONLY_HOSTS). The app never sends anything there itself.
- **Tested** (two-church test, 496 passed, 0 failed):
  - a 12.6 MB PDF uploads and opens in 3 MB pieces; files over 25 MB (books) or 20 MB (prayer music) are refused;
  - the allowance refuses an upload that would go over, and deleting a file frees its space;
  - the other church and members can't see or delete files, and only the owner sees Platform → Storage and can change an allowance;
  - the Storage page, the compress line under every PDF button, and the compress button on a size refusal all show.
- **Not tested here:** real Vercel Blob (the measuring, the pieces and the total online). The first big book opened on the live site is the proof.

### 46. Office PDFs count in the church's storage allowance (12 Dec 2026)

- JT approved the storage allowance (#45) and asked for office PDFs to count too.
- **Counted and listed:** an office book page's PDF is now counted in the church's 150 MB allowance and listed in Manage → Settings → Storage with the other files, as "Office PDF: <office> · <page>". When an office holder replaces a PDF, the old one is kept as the saved head-of-office copy. That copy counts too, listed as "Office PDF (saved copy): …", but only when it is a different file (the same file is never counted twice).
- **Refused when full:** an office PDF that would go over the allowance is refused with the same clear message as other uploads.
- **Delete:** takes the PDF off the office page. The saved copy goes too only when it is the very same file.
- **Tested:** two-church test 499 passed, 0 failed. An office PDF is counted with its exact size and listed, and the other church doesn't see it. A big one is refused when the allowance is full. Deleting it frees the space, and the PDF is gone from the office page.

### 47. Read fixes, a new notebook that works offline, devotionals you can write ahead, and one clear Offices (12 Dec 2026)

- JT asked for two parts: (A) Read, the notebook and devotionals; (B) Offices rebuilt to one clear picture, with the old office functions switched off where they don't fit.
- **The menu while typing:** on phones and tablets, the bottom menu now hides cleanly as soon as you start typing in any box (a book page, a note, a form) and comes back when the keyboard closes. It can no longer be pushed up the screen by the keyboard or sit over what you're typing.
- **Automatic covers:** when a PDF book is uploaded (Read → Manage books, or the upload in Read), its first page becomes the book's cover by itself. An admin's own cover always wins: an automatic cover never replaces one chosen by hand, and the admin can still replace the automatic one.
- **My notebook (new):** a list of notes (title, first line, date) with search, pinned notes first, "+ New note", and a clean writing page with Back, Bold, Heading and bullet / numbered lists, Pin and Delete (with Undo). It works with no internet: notes are saved on the phone straight away and synced to the account when back online. If the same note was changed in two places, both versions are kept (the second one is called "(copy from this phone)"). A small status shows "Offline · saved on this phone", "Syncing…" or "Synced". The old notebook is switched off (on-hold.ts: oldNotebook) and its notes come across.
- **Devotionals:** Read → Today's devotional has a "Write devotional" button for admins, and Manage → Settings → Devotional lists them with "+ New devotional". The form: date, title, verse and reference, message, prayer (optional). Admins can write ahead (a devotional appears on its day and members can't open it early) and edit or delete past ones. Members see "Previous days". One devotional per day. The church's earlier single devotional is kept as the first one.
- **Offices, one picture (see OFFICES.md for the full audit table):**
  - Members: the Offices tab lists each office (name, one line, its head's name and photo). An office page has its team (head first) and at most five plain actions, chosen per office: Send a message, Book an appointment, Share a testimony, Request a letter or document, Weekly programme. Every request shows one status, the same everywhere: Sent → Seen → Confirmed / Answered.
  - The office team: positions Head, Deputy, Secretary and Member (the head can rename them per office). One shared requests inbox (New / Assigned to me / Done) with assigning ("Grace is handling this") and internal notes members never see. One private documents folder (PDF, Word, pictures), counted in the church's storage. A private team chat, shown in Chat under Offices marked "Team". Alerts go to the team for new requests, and to the assigned person for theirs.
  - Who can do what: Head manages the team, settings and documents; Deputy and Secretary answer requests and upload; Deputy also assigns; Member reads requests, documents and team chat and answers only what's assigned to them. A Lead admin can set an office's team but does NOT see its requests, notes, documents or chat unless they're on the team.
  - Admins: Manage → Offices creates an office from a template (Pastor's office, Prayer, Welcome, Counselling, Finance, Custom) with its actions and head, edits, reorders and removes, and shows each office's team and number of open requests (never the requests themselves).
  - Switched off (on-hold.ts: oldOffices; no data deleted): the old office rooms and their admin-sees-everything view, the old Official / office book pages / head-of-office reports, office announcements and the separate prayer statuses. Their saved data stays in the database.
- **Also fixed:** on a brand-new church, writing the first devotional failed until someone had opened Read; it now works straight away.
- **Tested:** two-church test 560 passed, 0 failed (61 new checks). New checks for the notebook (offline writing, sync, both versions kept, a late delete can't lose an edit, nobody else sees or changes your notes), devotionals (write ahead, not shown early, members can't write, Porch B sees nothing) and offices (every position's rights, outsiders including a Lead admin and the platform owner can't see the inbox, notes, documents or team chat, members only see their own requests, nothing crosses churches, documents count in storage).

### 48. Church leaders chat (13 Dec 2026)

- JT approved the new Offices (#47) and asked for a way for leaders across offices to talk together, since "Official" is switched off.
- **One "Church leaders" group chat per church:** every office Head plus the church's Lead admin(s). It appears in Chat (All and Groups) marked "Leaders" and opens at /leaders, with "Who's here" listing each person and their role (for example "Head, Pastor's office" or "Lead admin"). Leaders get an alert for new messages.
- **Kept up to date by itself:** nobody is added or removed by hand. Who belongs is worked out each time from the office teams and the admin list, so a person joins the moment they become a Head (on the office page or in Manage → Offices) or a Lead admin, and leaves the moment they stop (replaced as Head, office removed, admin level changed, or they leave the church). A new member of the chat sees the earlier messages.
- **Private:** only those people can read or write in it. Deputies, secretaries, team members, ordinary members, other admin levels and other churches are refused (and the attempt is noted).
- **Tested:** two-church test 571 passed, 0 failed (11 new checks). New checks: heads and the Lead admin read and write; everyone else is refused; Porch B's leaders chat is separate; a new Head joins and the old one leaves (both from the office page and from Manage → Offices); a removed office's head leaves; Chat → Groups shows it marked Leaders only to leaders.

### 49. Phone fixes: appointments, notebook header, stuck invite, copy and paste, speed, PDF covers, the bottom menu (13 Dec 2026)

- JT found seven problems testing on an Android phone (Chrome) on the live site.
- **Appointments:** the office either confirms the member's time or suggests another, never both. Once a time is suggested, the original can't be confirmed; the member answers "That time works" (Confirmed) or suggests another time, which goes back to the office as a new request. Times are picked with a proper date and time picker (plus an optional note), not typed. Only one confirmed time can exist, and the request says it plainly ("Confirmed: Fri 18 Dec, 3:00 PM"). The step pills show progress: done steps filled with a tick, the current step highlighted, later steps outlined. The request is titled "Appointment request" (or "Letter or document request") for the member and the office team, not "Book an appointment". Old requests with a typed time still show it as written.
- **My notebook:** on small phones the button shrinks to "+ New", so search and the button fit. Every main screen was checked at 360 px and 320 px wide, for an admin and a member: nothing else runs off the edge. A written book's Previous / Next row no longer sits under the bottom menu or behind the full-screen button (Upload PDF has its own row).
- **Stuck invite:** a saved invite is now forgotten when the person is already in a church or has a join request, when it's over 7 days old, or with a new "Not now" link on the welcome card. Invites saved the old way (how Manifest Al Zahya's got stuck) are forgotten the next time the app opens, so the stuck one clears by itself.
- **Select, cut, copy, paste:** the app blocked the phone's own long-press menu everywhere, including in text boxes. It's now allowed in every text box (devotional, posts, notes, book pages, office messages) and in the notebook and book editors. Pasted text comes in clean: paragraphs kept, odd spaces, invisible characters, Windows line ends and extra blank lines dropped.
- **Speed (measured as an Android phone on a slow mobile connection):**
  - The real causes: the app downloaded everything at start (feed, PDF reader, book tools) even for the welcome page; every signed-in phone asked the server "is someone calling me?" more than once a second although calls are switched off; the unread-messages check ran every 5 s and the membership check every 20 s, even in the background; each tab switch asked the server the same 13 questions again (some 2 or 3 times at once); and nearly every request re-saved the person's profile first (2 database trips).
  - Fixed: each tab is its own download (the start-up file went from 821 KB to 390 KB) and the main tabs are fetched quietly in the background once the first screen is up; the call check only runs when calls are switched on (and then every 2.5 s, only on screen); unread messages every 10 s on screen and once a minute in the background; membership once a minute, only on screen; the frame's questions are asked once and shared for 15 s (thrown away straight away after a change); the profile re-save is skipped when nothing changed in the last 5 minutes; no early connections to YouTube on every open. A phone still on the old version after an update reloads once instead of failing.
  - Before / after, on a copy of the app on this computer, signed in, phone speed and "slow 4G": opening the app on a tab 9–11 s → 8–9 s; reopening the app 6.7 s → 5.2 s; switching tabs 0.8–1 s → 0.6–0.8 s, with about 8 server requests instead of 20. The live welcome page, before: 8.6 s on a first visit while the servers were asleep, 1.7 s when they were awake.
  - What the free plan can't fix: the free database goes to sleep after a few idle minutes and the free servers are started fresh after a quiet spell, so the first open after a quiet time waits about 2–5 s longer. Keeping them awake would use up the free hours. The phone's own time to start the app's code (a few seconds on a mid-range phone) also stays.
- **PDF covers:** books uploaded before automatic covers (like the two on the live site) get their first page as their cover the next time an admin opens Read. Only the part of the PDF the first page needs is downloaded, up to 3 books at a time, and each is tried at most once a day. The admin's own cover always wins. New uploads were already covered; both are now tested end to end with a real PDF.
- **The bottom menu while typing:** tested like a real Android phone (the keyboard shrinking the visible area): keyboard open and closed with Back, reopened by tapping the same field, turned sideways while typing, and back from another app, in the notebook, the devotional, a new post, a book's pages and an office message. Fixed: turned sideways while typing, the menu now comes back once the keyboard closes (it stayed hidden).
- **Tested:** two-church test 592 passed, 0 failed (21 new checks): the appointment rules (no confirming the original after a suggestion, a typed time refused, the member's counter-suggestion, nothing after confirming), saved invites (old style, 7 days, "Not now", already a member), the long-press menu and clean paste, the bottom menu like a real phone in 5 places, automatic covers for older books and new uploads, and the admin's own cover winning.

### 50. Stabilisation and clean-up: safe account switching, old code removed, foundations health check (13 Dec 2026)

- **Account switching on one phone (urgent):** after signing out of one account and into another on the same phone, messages got mixed up, some said they couldn't be loaded, and the Platform tab showed on both accounts.
  - What carried over: a shared in-app memory (the Platform count was filed without a name, so the Platform tab followed the phone, not the person); about 60 saved items in the browser (cached feed, events, devotion, join code, unsent notes); offline books; the "who's signed in" memory; phone alerts; the call line; and the offline helper's copy of every page opened.
  - Now the phone remembers whose it is. On sign-out, and whenever a *different* person signs in (even without signing out), everything personal is wiped **before any screen is drawn**, and the app starts fresh. Only phone settings stay (light/dark, colours, text size, reading look). Offline notebook notes stay filed under their owner and are never shown to anyone else.
  - The offline helper now keeps only app files, the Bible and one blank start page (no personal data, ever).
  - The server refuses every Platform action (11 of them) for anyone who isn't a platform owner. The test checks each one.
  - New test section "One phone, two accounts": owner → member (no Platform tab, phone wiped), Ann → Ben without signing out (none of Ann's chats, books or notes), the reverse, and offline notes never crossing accounts.
- **Old code deleted for good** (378 files; data in the database untouched; the hidden MSG/AMPC Bibles kept as they are):
  - On-hold features' old code: Porchbook Radio (studio, control room, jingles, nuggets, mixer, player, request line), PorchGuy, PorchWay (/city, the 3D highway), Clinic, Worship, the devotional voice and its credit warning, machine translation, old group/porch calls and the old Firebase call code. What each did is written in **ON-HOLD.md**, so they can be built fresh later.
  - Everything switched off in the audits: the old Offices screens (rooms, H.O.O board, office books, office announcements), Admin tools (Founder desk), Delete events, Import old Porchbook, member password reset, "You appear as", My Space, the Property line, the old account menu, the old notebook, complaints shelf, AI helper, the Manual (card, book and page), shelf decoration, the six church themes and old looks (porch photo, header photo, hide, door, carpet, ceiling, wall), the Android app page, update card and "peep hole", the tour-offices walk.
  - Pages removed: /app, /city, /control-room, /porchguy, /manual, /tour-offices and 14 old server addresses (radio, YouTube live, city board, old office PDFs, etc.). Old admin addresses still open Manage.
  - The original builder's sandbox code (app-data connectors, preview bridge, multiplayer).
  - 107 PorchGuy pictures and clips, 77 Bible "stone" pictures, tour walk videos, highway game files, old textures and themes.
  - 41 unused libraries (Radix, React Query, Recharts, Firebase, Zod, date-fns, etc.): 197 packages fewer to install.
  - About 2,000 style rules for screens that no longer exist.
- **How much smaller and faster:**
  - Code: 100,936 → 58,228 lines (−42%); 427 → 274 files.
  - The frame (on every screen): 555 KB → 309 KB. The start-up file: 390 KB → 296 KB. Main styles: 366 KB → 132 KB.
  - Styles were downloaded twice on a first visit (an extra 228 KB); now once.
  - Server bundle: 14.3 MB → 11.7 MB. Files the app serves (public/): 31.2 MB → 16.6 MB. Libraries: 65 + 17 → 24 + 16.
  - Work removed from every page: a complaints check on every page, two radio checks per "who's online" heartbeat, admin-tools checks in the account menu, porch-photo and header-photo lookups, the devotional voice warm-up.
- **Foundations health check (HEALTH.md):**
  - Weak connections: with no signal the app waits for it (up to 20 s) instead of failing; a request cut off by a dropped connection is tried once more when the signal is back (only when it clearly never reached the server).
  - "Couldn't load …" now says "Couldn't load your messages just now. Trying again…" and the screen tries again by itself (every 8 s, up to 4 times, and when the signal returns).
  - A sign-in that runs out (or was signed out on another tab) now goes back to the welcome screen instead of showing broken screens.
  - HEALTH.md: what was fixed, how much is still original code (about 56%), the top risks, and a recommendation (rebuild the phone side area by area on one shared data layer, keeping the server and database).
- Two-church test: 557 passed, 0 failed (new: one phone, two accounts; weak signal; expired sign-in; office names get capital letters again on the new Offices).
- **PHONE-CHECKLIST.md:** 20 quick checks (about 10 minutes) to run on a real phone after every update.

### 51. Rebuild plan agreed, small clean-ups, and R1: the new foundation (16 Dec 2026)

- **Small clean-ups first:**
  - **My 20 and Transport removed** (they were Phaneroo's alone, and the Phaneroo porch is gone): their screens, Tour doors, server actions and helpers are deleted. **Their saved data stays in the database** (the My 20 lists; the transport events, buses, stops, rides, places and stages; the Transport-team flag). What they did is written in ON-HOLD.md. A new church's Tour shows only the usual doors (Pray, Events, Groups, Serve, Feedback).
  - The "a question was asked of you" note (part of the removed PorchGuy) and the last Phaneroo-only check helper are deleted too.
  - **The 3 failing small tests for the original builder's sandbox sign-in are deleted** (the live site doesn't use it). `npm test` now passes in full.
  - **Privacy checks confirmed (592 → 557):** the 57 check wordings that disappeared were compared one by one with the old test. Most were for deleted features (old offices, themes, porch photo, My 20, Transport, radio, PorchGuy, password reset, switching porches, joining by code alone, the Android page). Some church-separation checks had been dropped *together with the old functions they called*, though the protection itself still matters. **They are restored on today's code:** a wrong invite code joins nothing; Ben (Porch B's admin) sees neither Ann nor Abe in his Manage member list; a new church starts with no offices; Ann can't rename or remove Porch B's office; Ben's office-team picker shows only his own church; Ben can't make Ann (Porch A) an office head, and choosing B's head leaves A's head alone; the main church can't see or open a branch's offices; a ministry admin acting as the ministry can't message his church (and they can't message him); new office names get capital letters. The ones about groups, keeping posts and ringing calls are now covered by the newer checks for groups, posts and calls (the old functions they called were replaced).
- **REBUILD-PLAN.md** (new): the ten rules every rebuilt area follows; the stages R1–R9 in order (Calls moved after People and Offices, explained); how each area switches over while the live site keeps working; and how to undo a stage.
- **R1, the new foundation:**
  - **One shared data layer** (`src/lib/data/`): every question to the server is asked once and shared by every screen that shows it; answers show at once (from memory, or from the phone filed under the person signed in) and are freshened behind; a failure shows kind words with **Try again**, retries by itself (after 2 s, 5 s, 15 s, 30 s, then every minute while on screen) and is reported. Phone storage only ever reads or saves for the phone's recorded owner, so a late answer can never be saved for the wrong person after signing out.
  - **One shared clock** for everything that stays live (unread messages, what's waiting in Manage, the Platform count, who's on the porch, the message sound, "something new on Porchbook"). It runs only while Porchbook is on screen (slower or paused in the background) and catches up when the phone or the signal comes back. Five separate repeating timers in the frame, Manage and presence are gone.
  - **The new frame around every screen** (`src/frame/`): top bar, menu bar, screen area, the "Something new" note. It replaces the original frame file completely. The old shared-answer helper, the old Platform-count helper and the old update watcher are deleted; the two separate "is there a new version?" checks are now one.
  - **Kind error handling:** if a screen crashes, the top bar and menu bar stay, and the screen area says "Something went wrong on this screen" with **Try again** and **Go to Porch**. Every failure is now written to a **problem log** on the server (place and error only: no posts, messages or details; at most 200 a day per person; kept 30 days), so problems on people's phones can be found and fixed. The platform owner's view of the log comes with Platform in R6.
  - **New clean styles** (`src/porch.css`), from BRAND.md and design-reference: the olive frame, the church's accent on counts, Fredoka titles, finger-sized buttons, safe areas, Light and Dark. The frame's old rules (and 86 dead rules) are removed from the old style files.
  - With seven tabs (an admin who is also the platform owner), every menu label now shows in full on a small phone (before: "Man…", "Platf…").
  - Fixed on the way: on a brand-new database, Manage → Members could fail before any office had been opened (the offices table wasn't set up for churches yet). The live site wasn't affected (its table is already set up), but new copies are now safe.
  - Screens not rebuilt yet show inside the new frame exactly as before (the "old-screen adapter", removed stage by stage).
- Checks: 14 new data-layer checks (`npm test`: 38 pass, 0 fail). Two-church test: **565 passed, 0 failed** (8 more than before: the restored privacy checks). Pictures of 14 main screens at 360 px, 430 px, 768 px and 1440 px, Light and Dark: nothing covers the bars, every page reaches its end, no sideways scrolling. (The picture tool's "end is 60 px under the menu bar" on short screens was a measuring mistake in the tool, counting the menu bar's own labels; fixed.)

### 52. R1 phone check: Platform tab and Manage for office heads (16 Dec 2026)
- **Platform tab on both accounts (looked into first, read-only):**
  - The live `platform_owners` table has **two** rows: visionbearer.dya@gmail.com (added 25 Nov) and **johntraver29@gmail.com (added 12 Dec 2026, 05:19 UTC)**. So the Platform tab was showing what the database says. The server gives johntraver29 the Platform data, because it counts as an owner.
  - Vercel's `PORCH_PLATFORM_OWNERS` holds only visionbearer.dya@gmail.com (all three environments, unchanged since 25 Nov).
  - The app's only way to add an owner is that setting, so the app didn't add johntraver29. No work session was running at that time either; it may have been added by hand (for example in Neon's SQL editor). **Not removed: waiting for JT.**
- **Updates on phones:** the first time a new version opens, everything an older version kept for showing at once is forgotten (`forgetOldVersion` in `src/lib/data/phone.ts`), including the old look copy that carried the Platform flag. Phone settings and the notebook stay. The offline helper's store is renamed (`porch-shell-v6`), so older versions' saved start page goes too. It already takes over on the next open and asks for updates without the phone's cache.
- **Manage for office heads:** an office head who isn't an admin now sees **only Offices**, listing only their own office(s). There is no Overview and no church-wide numbers, and the server refuses them the Overview numbers, the member list, the set-up list and the Tour.
- **Overview numbers follow the level** (server and screen):
  - members and who's online: Lead and Membership admins;
  - posts this week: Lead admins and Moderators;
  - Public page editors: none.
- **New tests:**
  - npm test: forgetting an older version's copies (39 pass).
  - Two-church test: an office head sees only their office and is refused the rest; Overview numbers per level; Manage follows the porch you're acting as; after an update on a phone with an older version, a non-owner still has no Platform tab and the old copies are gone.
- Two-church test: **570 passed, 0 failed**.
- **Files changed:** `src/lib/porch/manage.ts`, `src/components/porch/manage.tsx`, `src/lib/data/phone.ts`, `src/lib/data/store.test.ts`, `src/lib/porch/account-guard.ts`, `public/sw.js`, `scripts/two-church-test.mjs`, `PHONE-CHECKLIST.md`.

### 53. Platform owners: one source of truth, and a guard on the live database (16 Dec 2026)
- **Removed, with JT's OK:** johntraver29@gmail.com from the live `platform_owners`. Before: visionbearer.dya@gmail.com (25 Nov) and johntraver29@gmail.com (12 Dec, 05:19:35 UTC). After: visionbearer.dya@gmail.com only.
- **How it was added (most likely cause, found by reading the live records; nothing changed while looking):**
  - It was written by the live site itself, 0.5 seconds before johntraver29 signed in from an Android phone (05:19:35.687 UTC). No work session was running and nothing on this computer was connected.
  - Every live version was built from GitHub. The only code that added owners was the start-up step: it matched the emails in `PORCH_PLATFORM_OWNERS` against the **email saved on each profile**.
  - That profile email came from the **phone**: each request sent the name and email the app remembered, and the server saved it. HEALTH.md (13 Dec) records that switching accounts on one phone could carry one person's remembered details into the other's. That's the bug fixed on 13 Dec.
  - So: johntraver29's requests carried visionbearer's email and it was saved on johntraver29's profile. The live site then started afresh (it does that often), and its start-up step matched that email and added johntraver29 as owner. The profile email was later corrected by johntraver29's own requests, which is why it looked right afterwards.
  - Vercel's logs from 12 Dec are no longer kept, and Neon keeps no history of who changed a row, so this can't be proven beyond the timing and the code. Nothing points to anyone else.
- **Fixed, so it can't happen again:**
  - **The sign-in's own email only:** the server now reads each person's email from their sign-in record. The email a phone sends is ignored.
  - **One source of truth:** someone is platform owner only if their sign-in email is in Vercel's `PORCH_PLATFORM_OWNERS`. At every start, the list is copied into `platform_owner_list`. Any `platform_owners` row whose email isn't in the setting is removed, with a log line ("Platform owners: removed N row(s)…"). A row on its own never makes anyone an owner.
  - **No app action can create an owner:** the app's database account (`porch_app`) may read the owner lists but not change them. Only the start-up step can.
- **Guard on the live database:**
  - `scripts/live-guard.mjs` is loaded first by every script that can reach the live database. Against any database not on this computer, it refuses every statement that could change something unless the script was started with `--yes` (given only after JT sees the count).
  - The app refuses to start against the live database anywhere but Vercel, and the build's database step runs only on Vercel.
  - Tests and picture tools always use their own throw-away database (they already did).
- **Tests:**
  - npm test: the guard tells reads from changes (41 pass). The `scripts/**` test pattern never ran on Windows; the older sandbox tests it was meant to run don't apply here, so only the guard's test is run there now.
  - Two-church test, new checks:
    - a stray `platform_owners` row makes nobody an owner;
    - start-up removes it and keeps the listed owner;
    - a phone sending someone else's email changes nothing;
    - the app's own database account can't add an owner.
- Two-church test: **573 passed, 0 failed**. One older check, "back on Ann, her phone-only note is still hers", failed in 2 of 3 runs before passing. The note was always kept on the phone; the check didn't find it on screen within 8 seconds. It now records the screen when it fails, so the next failure shows why.
- **Files changed:** `src/lib/porch/porch-foundation.ts`, `src/lib/porch/api.ts`, `src/lib/porch/platform.ts`, `src/lib/db.ts`, `src/routes/api/porch-test.ts`, `scripts/live-guard.mjs`, `scripts/live-guard.test.mjs`, `scripts/migrate.mjs`, `scripts/online-lock-check.mjs`, `scripts/online-test-data.mjs`, `scripts/remove-porch.mjs`, `scripts/tell-phaneroo-waiting.mjs`, `scripts/two-church-test.mjs`, `package.json`, `DEPLOY.md`, `PHONE-CHECKLIST.md`.

### 54. Identity audit: the server decides who you are; the notebook switching check fixed (16 Dec 2026)
- **Audit:** every server function and web route was checked. Who a person is (account, email, admin level, office position, church, "acting as", platform owner) must come from their sign-in on the server, never from what the phone sends. Where the phone sends a choice (which church to act as, which person to add), the server checks the person may do it.
- **Three places trusted the phone; all fixed:**
  - **"typing…"** (`setResponding`): any person's id was accepted, so a member could open a "typing" conversation with someone in another church. Now only people in the same church.
  - **The removed-member check** (`roll.ts`): it looked a person up by the email the phone sent. Now it uses the sign-in email.
  - **Removing a member** saved the profile's email (which, before #53, could have come from a phone). Now it saves the sign-in email.
- **Checked and already safe:** admins and levels, offices, acting as, Manage, branches, joining, starting a church, public posts and descriptions, groups, calls, chats, the platform owner (#53), and the web routes (they read the sign-in). Picture addresses need no sign-in by design: each is a long random code, or a profile face.
- **Live data check (read-only):** 0 profiles whose saved email differs from their sign-in email; 0 profiles without an account; 0 removed-member records; no admins added by anyone but "started it"; 0 email codes waiting. Nothing needed fixing.
- **Notebook check, real cause found:** when the sign-in arrived at the same moment as /read?open=notebook, two things went wrong:
  - Read was drawn twice while the sign-in settled, and the second drawing had forgotten the link's request. Now the request is kept for that visit.
  - The notebook's Back step and Read's "book is open" step were saved in the wrong order. As the notebook screen started, it closed its own step, and that closed Read's step with it, so the shelf showed. The notebook now has a single Back step of its own; Back still returns to the shelf in one press.
  - A repeat of the exact steps: before, 1 to 3 rounds lost in every 6 to 16; after, **0 of 16**.
- **Tests:** new forged-value checks in the two-church test:
  - a member sends his own id with a Lead level (and the Lead admin's id), or makes himself an office head: refused;
  - acting as another church, or opening its Manage: refused;
  - "typing…" to another church: refused;
  - another person's email: ignored;
  - a public post or description for another church: refused;
  - Back from My notebook returns to the shelf.
  - The test's notebook helper looked for the wrong marker; fixed.
- Two-church test: **581 passed, 0 failed**. npm test 41 pass.
- **Files changed:** `src/lib/porch/api.ts`, `src/lib/porch/roll.ts`, `src/routes/read.tsx`, `scripts/two-church-test.mjs`.

### 55. R2: the Porch rebuilt: feed, posts, the bell and the public porch (16 Dec 2026)
- **Phone check 25–28:** JT confirmed all good.
- **REBUILD-PLAN.md, R3 (Chat):** added that private chat photos and other private files must open only for people allowed to see them: signed, short-lived links checked against the signed-in person (not just a long random address). Flyers, public porch pictures and profile faces stay public.
- **R2 done, written fresh** in `src/screens/porch/` on the shared data layer, the shared clock and the clean styles (`porch.css`, section 4):
  - **My porch:** My porch / Public porch switch, people waiting to join (admins), "Show your church you're on the Porch now?", "on the porch now", the post box, the rooms, the feed with Older posts, and a note when there's no data (the posts saved on the phone still show).
  - **The post box:** rooms, a photo, Ask someone (Inquire), the Rhemaclip. Says "Posted".
  - **A post:** reactions (shown at once), replies (shown at once, "Sending…" until saved), Keep reading, photo full screen (tap to load in Lite), Asked to / Answer, who noticed it. Your own post: ⋯ → Pin, Edit, Lock replies, Remove (asks first). Moderators: Remove (moderator).
  - **The bell:** count kept fresh by the shared clock; the list in a panel (All / Reactions / Replies / Questions), grouped by day, See earlier; tapping a line opens the post with its replies showing; Back returns to the list.
  - **Public porch:** the porches you follow, Find porches (name, type, country), a porch's page (Follow, Share, Ask to join, Branches, public posts), one public post, and Manage → Public page (post publicly, the description, take down).
- **Changed on purpose (as agreed):** the rooms wrap onto a second line instead of running off the side; Mine is a plain list with your posts first (not the turning carousel); removing your own post asks first instead of hold-to-shatter; the logo butterfly over the post box is gone.
- **Old code removed:** `feed-view.tsx`, `public-views.tsx`, `note-bell.tsx`, `note-style.ts`, `logo-fly.tsx`, the old porch switch / presence strip / presence invite, the old Rhemaclip button, and 134 style rules nothing used any more (`pb.css`, `styles.css`). The rebuilt screens no longer sit inside the old-screen adapter.
- **No stray timers, no swallowed errors:** loading goes through `porch-data.ts`; every action reports trouble and says it in plain words.
- **Pictures:** before (`../before-r2`) and after (`../after-r2`): 8 screens × phone, large phone, tablet, desktop × Light and Dark. Nothing under the menu bar, no traps, no hydration errors.
- **Tests:** 12 new R2 checks in the two-church test (posting, reacting, replying and removing on the screen; the bell and Back; rooms wrap; other church sees nothing; the public tab; no old code, timers or direct loads). The notebook "back online" check now waits for "Synced" (it was timing out on a slow first try). Two-church test **593 passed, 0 failed**; npm test 41 pass.
- **Files:** new `src/screens/porch/*`, `src/ui/act.ts`, `src/ui/parts.tsx`, `src/ui/sheet.tsx`; changed routes `index`, `find`, `porch/$porchId`, `public/$postId`, `frame/app-frame.tsx`, `frame/nav.ts`, `manage.tsx`, `act-as.tsx`, `account-screens.tsx`, `rhema.tsx`, `porch.css`.

### 56. Bell speed, and R3: Chat, groups and messages rebuilt, with private files locked to the right people (17 Dec 2026)
- **Phone check 25–35:** JT confirmed all good.
- **The bell is as quick as Chat's count:** every 10 s while Porchbook is on screen and every minute while it's hidden (the shared clock), instead of about 2 minutes. The open bell list freshens every 10 s too.
- **Private files open only for the people allowed to see them** (REBUILD-PLAN.md R3 rule):
  - Chat photos, church post photos and office documents now open only with a link **signed for the signed-in person**, which runs out after 30–60 minutes (screens get fresh links as they refresh). On every open the server checks the signature, the time, that the person asking is that same signed-in person, and that they may still see it: in that conversation, in that church, on that office's team. A long random address alone no longer opens anything.
  - Note pictures: only their owner, signed in, can open them now; their links become signed and short-lived in R4, when the notebook is rebuilt.
  - Each link also carries the file's fingerprint, so a changed photo gets a new address and no phone shows the old one.
  - Flyers, public porch pictures and profile faces stay public.
- **R3 done, written fresh** in `src/screens/chat/` on the shared data layer, the shared clock and the clean styles (`porch.css`, section 5):
  - **Chat list:** All / People / Groups / Offices, search (and everyone in your church to start a new message), online dots, unread counts, office and team rows with their status, Church leaders, and a small closable alerts card (remembered for you on this phone). Live every 10 s on screen; shows at once from the phone.
  - **A conversation:** Back, face and name, "is responding…" / "On the porch now", More (search, starred, their page); day labels, replies, photos, links, reactions, Edited, ticks (sending, sent, seen); press and hold (or right-click) for the message menu (react, reply, copy, edit, star, pin, delete for me / for everyone); swipe right to reply; camera; the typing box rides above the keyboard. A failed send puts the words, photo and reply back in the box with a plain message.
  - **A group:** its conversation with the writers' names; **Group info** in a panel: purpose, leader, members, Add people and Remove (asks first) for the leader, the accountability, and Leave (asks first) for members.
  - **Tablet and computer:** two panels: the list on the left, the conversation on the right ("Choose a chat" until one is open). **Light mode has no dark patches:** only the church's colour tokens are used.
- **Changed on purpose:** the message menu opens when you let go after holding (or with the phone's own long-press menu), with no timers; "is responding…" is sent only when it changes, not on every key; the "Off the feed" side card is gone (the two panels use the width).
- **Old code removed:** `chat-screens.tsx`, `thread-view.tsx`, `group-chat.tsx`, `messages-view.tsx`, the old Group info in `groups-plain.tsx`, `office-screens.tsx` (nothing used it any more), and about 90 style rules nothing used (`pb.css`, `styles.css`). The chat screens no longer sit inside the old-screen adapter.
- **Pictures:** after (`../after-r3`): Chat list, a conversation (with a photo) and a group, × phone, large phone, tablet, desktop × Light and Dark. Before: the phone pictures in `../after-ux-fix`. Nothing under the menu bar, no traps, no hydration errors.
- **Tests:** 11 new checks in the two-church test: a chat photo opens for both people (each with their own link) but not for the other church, someone in the same church outside the conversation, someone signed out, or an expired link; the same for post photos and office documents (signed link works, bare address and another church refused); typing and sending on the new conversation screen; no dark patches in Light. Two-church test **604 passed, 0 failed**; npm test 41 pass.
- **Files:** new `src/screens/chat/*`, `src/lib/porch/file-links.server.ts`; changed `routes/messages/*`, `routes/groups/$groupId.tsx`, `routes/api/chat-photo.ts`, `post-photo.ts`, `note-picture.ts`, `office-doc.ts`, `routes/api/porch-test.ts` (an expired-link helper for the test only), `lib/porch/api.ts`, `office-desk.ts`, `office-desk-view.tsx`, `lib/auth/server.ts`, `screens/porch/porch-data.ts`, `frame/nav.ts`, `frame/app-frame.tsx`, `porch.css`, `pb.css`.

### 57. Chat fixes, and R4: Read rebuilt (Bible, devotional, church books, My notebook) (17 Dec 2026)
- **Phone check 36–42:** JT confirmed all good.
- **Chat fixes first** (pushed on their own, undo point `undo-17dec-chat-fixes`):
  - In Chat everyone, the platform owner included, sees only their own church's groups and chats. (Groups → All groups for admins is unchanged.) A test checks it.
  - On phones the conversation header shows the whole name, wrapping to a second line if needed, with the call buttons and ⋮ still fitting. A test checks it at 360 px.
  - Opening a conversation clears its unread count at once, in the list beside it too. A test checks it.
- **R4 done, written fresh** in `src/screens/read/` on the shared data layer, the shared clock and the clean styles (`porch.css`, section 6). Each Read page now has **its own address**, so Back works one step at a time: `/read` (home), `/read/bible`, `/read/devotional` (`?write=1` to write), `/read/notebook` and `/read/notebook/<note>`, `/read/book/<book>` (`?edit=1` to write its pages), and `/read-books` (Manage books). Old `/read?open=…` links still land on the right page.
  - **Bible:** continues where you stopped; tap a verse number (now finger-sized) for highlight colours, Save, Copy, Share, Word study and Other versions; books and chapters, search with recent searches, saved verses, the dictionary, word study (Strong's), "Discuss this chapter", full screen, text size and a reading look (Like the app, Light, Sepia, Dark). Android's other-version windows keep the same contract.
  - **Today's devotional:** the church's own (written ahead, Previous days) or a website's, with Runyankore/Luganda copies, earlier days, share, and text size; kept on the phone for reading with no data.
  - **Church books:** a shelf of covers; PDFs scroll page under page with pinch and double-tap zoom and a page slider; Word, EPUB and text books read as **one scrolling column with Contents** (changed on purpose: the page-turning book is gone, it hid words on small phones; the `page-flip` package is removed). Download to read with no data; where you stopped is kept.
  - **Automatic PDF covers:** a PDF's first page becomes its cover unless the admin chose one; an admin's phone also fills in covers that are missing.
  - **Manage books:** add (title, optional cover), upload a file (PDF, Word, EPUB, text), write pages, rename, change or remove the cover, put in order, remove (asks first); the iLovePDF help under every upload, and as a button when a file is too big.
  - **My notebook:** search, pinned first, New note, bold / heading / lists, pin, delete with Undo. **Works with no data, per account:** notes are kept on the phone under each person ("Offline · saved on this phone"), sync by themselves when the data returns ("Synced"), and are never shown to anyone else on a shared phone. Opening a note and only reading it no longer changes its date.
  - **Note pictures have timed, signed links:** a picture inside a note opens only for its owner, signed in, through a link that runs out; the notebook keeps its own copy for reading with no data. Another person, someone signed out, an old link or no link: refused.
  - **The centred reading column:** on tablets and computers every Read page sits in one centred column of about 720 px.
  - **The bottom menu never rises while typing:** on a phone, while writing a note, a devotional or a book's pages, the menu bar steps aside (and a note's own Back bar replaces the top bar), so nothing can ride up over the keyboard.
  - **Kept through updates:** where you stopped in the Bible and in books, highlights, saved verses, recent searches and the notebook are now filed per person in a store that a new version doesn't wipe.
- **Old code removed:** 19 old Read components (`read-home`, `bible-view`, `bible-reader`, `bible-window`, `library-book`, `pdf-scroll`, `notebook-view`, `devotion-read`, `devotionals-view`, `manage-books`, `report-book`, `book-download`, `devotion-tools`, `reading-full`, `compress-help`, `study-trio`, `word-study`, `bible-counter`, `porch-loader`), 4 old helpers (`devotion-cache`, `offline-books`, `notebook-store`, `reading-prefs`), `routes/read.tsx`, unused helpers in `bible-engine`, `bible-search`, `strongs` and `brand-logo`, and about 530 style rules nothing used (`pb.css`, `styles.css`).
- **Pictures:** after (`../after-r4`): Read, church books, Bible (with a picked verse, full screen, the books panel), devotional, writing a devotional, a book, My notebook, a note, Manage books × phone, large phone, tablet, desktop × Light and Dark. Before: the phone pictures in `../after-ux-fix`.
- **Tests:** the two-church test's Read checks moved to the new pages (the reading column, Manage books, the shelf, opening a book, the menu while typing, one phone with two accounts, the notebook with no data), plus 4 new checks for signed note pictures (owner opens it; another church, the same church, signed out, expired and unsigned links refused). Two-church test **612 passed, 0 failed**; npm test 41 pass.
- **Found by the after-push check, fixed straight after:** when several copies of the server started at the same moment, setting up the same database trigger could collide, and the visit that arrived just then failed once (this was older than R4). Each trigger is now set up in one step that is safe to repeat, so a collision is simply retried (`porch-foundation.ts`, `db.ts`). Two-church test 612 passed, 0 failed again.
- **Files:** new `src/screens/read/*`, `src/ui/share.ts`, `src/lib/porch/note-picture-links.ts`, `routes/read/*`; changed `routes/read-books.tsx`, `routes/api/note-picture.ts`, `routes/api/porch-test.ts` (a test-only note-picture helper), `lib/data/phone.ts` (`lasting`), `lib/porch/account-guard.ts`, `lib/porch/note-markup.ts`, `frame/nav.ts`, `frame/app-frame.tsx`, `frame/app-start.ts`, `screens/chat/thread.tsx`, `components/porch/manage.tsx`, `events-home.tsx`, `porch.css`, `pb.css`, `styles.css`, `package.json`.

### 58. Read pages retry by themselves, and R5: People and Tour rebuilt (People, profiles, Tour doors, Events, Groups, Serve, Feedback) (18 Dec 2026)
- **Phone check 43–54:** JT confirmed all good.
- **Read fixes first:**
  - **Every request now has a time limit** (20 seconds; the Bible 45, a PDF book 90). A request that never answers becomes "… is taking longer than usual. Trying again…" with Try again, and is tried again by itself, so a page never sits on grey placeholders (`lib/data/store.ts`, `problems.ts`). Phone storage that doesn't answer no longer holds the Bible up either (`bible-engine.ts`).
  - **The top bar shows the church's name while loading** (from the account), or a quiet bar while nothing is known yet: never "Porchbook" (`frame/bars.tsx`, `frame/look.ts`, `app-frame.tsx`).
  - **An empty book's "This book has no pages yet" card is centred** in the reading column on tablets and computers.
  - **Open-note pictures at tablet and desktop sizes:** the picture tool now gives each size's test account a note to open; the warm-start picture waits for the chapter (or a problem note) instead of picturing the first moment.
  - 4 new two-church checks: the Bible's first request fails and it tries again by itself; it keeps failing and says so kindly with Try again (no grey lines) and Try again works once it's back; it never answers and says "taking longer than usual"; Read, the devotional and Manage books with no server answers all say so with Try again. (The first check now keeps the offline helper out of its test window, or the retry ran through it unseen.)
- **R5 done, written fresh** in `src/screens/people/` and `src/screens/tour/` on the shared data layer and the clean styles (`porch.css`, section 7). Each part has its own address, so Back works one step at a time:
  - **People** (`/people`): everyone in your church, search by name or office, "· you" on your own row, call buttons; never anyone from another church.
  - **Someone's page** (`/people/<id>`): photo (a tap opens it big), name, role or team, "On the porch now", what they wrote about themselves, call buttons, Message, recent posts. Church admins also see their member details and can take down a photo (asks first). Someone from another church: "Nobody here yet", nothing about them.
  - **My own page:** change my photo (pick, then drag and pinch to fit the circle; or remove it), Edit profile (name, role, team, spiritual identity and responsibility, 50 words each) which shows at once, **Your account** (My details, Alerts, Look Light/Dark, Brightness, Porchbook Lite, Invite, Feedback, Help, **People** (new here: the People list had no way in from the menus), Who is on the porch, Start a porch, Platform for its owners, Refresh, Keep running, Leave this church, Sign out) and the porches I run.
  - **My details** (`/my-details`): full name, phone (with country code) and city with why each is asked; username and "Show my church with my reactions"; Leave this church and Delete my account, each saying plainly what happens and asking first.
  - **Who is on the porch** (`/presence`) now has the normal top bar with Back.
  - **Tour** (`/next`): the doors in the church's chosen order without the ones it switched off. Pray plays and pauses right there (a quick second tap starts again; admins get "Change prayer music" under it, no longer on top of the door). Events, Groups and Serve open their own pages; Feedback opens its panel. Old links (`/next?door=events|serve|groups`, Manage → Tour → Edit) land on the right page.
  - **Events** (`/next/events`, each event `/next/events/<id>`): Upcoming and Past; an event's page has the flyer, dates, gates-open time, venue with Maps, Add to calendar, Share, "Are you attending?" (counted at once, put back if it doesn't save), travel and stay. Founders: Add, Edit, Hotels & rooms, Remove (asks first, in plain words); the guest board team: the guest board with approvals and the PDF list. Each of those opens in a panel with its own Back step.
  - **Groups** (`/groups`): my groups; Leaders start one in a panel; founders choose Leaders in a panel (changes at once).
  - **Serve** (`/next/serve`): the volunteer form as its own page, every word still church-editable; founders download everyone's forms.
  - **Feedback:** one panel over any page: report a problem (page name, what went wrong on it, a small picture of the page, Porchbook's own tip first, "Did you type that right?") or say what you enjoy most; the team's thank-you shows once. **The page picture works again:** the picture tool couldn't read the app's mixed colours and quietly sent none; colours are now turned plain in the copy it pictures.
- **Old code removed:** `people-view`, `profile-view`, `presence-view`, `member-pages`, `account-card`, `groups-plain`, `events-home`, `serve-form`, `tour-door`, `trouble`, `prayer`, `face-picker`, `lib/porch/tour-mode.ts`, `routes/next.tsx`; the old Pray-door styles and about 260 unused style rules (`pb.css`, `styles.css`).
- **Pictures:** after (`../after-r5`): Tour, Pray, Feedback (choose and a problem), Events, an event, travel and stay, guest board, adding an event, Serve, Groups, starting a group, choosing Leaders, People, someone's page, my page, Your account, Edit profile, My details, leaving a church, Who is on the porch, and the Read warm start and open note × phone, large phone, tablet, desktop × Light and Dark.
- **Tests:** 14 new two-church checks for R5: People list (Ann there, "· you"), never Ben from another church, search, a name opens the page and Back returns, Ben's page shows nothing, Edit profile saves and shows at once, My details, Who is on the porch, the Tour doors, an old `?door=events` link, an event's own page with "I'm going" counted and kept, Back to the list, Ben never sees the event, no Add for members, Groups, Serve, the Feedback panel. The notebook's "back online" check now asks the account a few times (once it read it a moment too early). Two-church test **633 passed, 0 failed**; npm test 2 + 40 passing.
- **Files:** new `src/screens/people/*`, `src/screens/tour/*`, `src/ui/save-file.ts`, `routes/next/index.tsx`, `routes/next/events/index.tsx`, `routes/next/events/$eventId.tsx`, `routes/next/serve.tsx`; changed `routes/people/*`, `routes/groups/index.tsx`, `routes/my-details.tsx`, `routes/presence.tsx`, `routes/__root.tsx`, `frame/app-frame.tsx`, `frame/nav.ts`, `frame/bars.tsx`, `frame/look.ts`, `lib/data/store.ts`, `lib/data/problems.ts`, `lib/porch/bible-engine.ts`, `screens/read/bible.tsx`, `screens/read/pdf-reader.tsx`, `components/porch/manage.tsx`, `components/porch/prayer-music.tsx`, `porch.css`, `pb.css`, `styles.css`, `scripts/two-church-test.mjs`. Undo point `undo-18dec-r5`.

### 59. Notebook "Synced" proved, event extras off by default, Lite in plain words, and R6: Offices, Manage and Platform rebuilt (18 Dec 2026)
- **Phone check 55–67:** JT confirmed all good.
- **Fixes first:**
  - **My notebook "Synced":** proved with a held server answer that "Synced" only shows once the server has answered with the latest version of that note (and stays on "Saving…" if more was typed meanwhile). The check that had failed three times came from a real app bug, now fixed: a new note's title focus fired late (on the shared once-a-second clock) and pulled typing out of the words into the title. It is now a 60 ms timer that only moves the cursor if nothing else has it. The words are also kept on the phone 0.3 s after the last key (they could sit up to ~1.4 s only on the screen). The test is strict again: it no longer waits longer, it checks the account at the moment "Synced" shows.
  - **Events:** "Plan travel & stay", "Hotels & rooms" and the "Guest board" are now **Big event extras**, a switch on each event (off by default; an admin turns it on for a conference or crusade). A normal event shows the flyer, details, Maps, I'm going, Add to calendar and Share only. Events that already had hotels or travel keep them on. The server refuses travel for an event without extras (`lib/porch/events.ts`, column `extras`).
  - **Porchbook Lite** now says what it does wherever it appears: "Uses less data: photos in posts wait for a tap, and the devotional shows without its picture." (It is kept on this phone only; a closed Rhemaclip video is let go at once; it is offered on Data Saver or 2G at most once a week. It does not make pictures smaller.)
- **R6 done, written fresh** in `src/screens/offices/`, `src/screens/manage/` and `src/screens/platform/` on the shared data layer and the clean styles (`porch.css`, section 8). Each view has its own address, and every page has **one** Back (the top bar's); a page opened straight from a link names its parent, so Back goes one step up (to the office, to Settings) (`frame/parent-page.ts`):
  - **Offices** (`/offices`): the church's offices as cards (head, "Your team · position", new requests). **An office:** its team, "How can we help?" (send a message, book an appointment, a letter, a testimony …), my requests with Sent → Seen → Confirmed/Answered. **The team** (same page): the requests inbox (New / Assigned to me / All open / Done), a request (reply, note for the team, assign, confirm or suggest a time), team chat, Documents (upload, comments, delete asks first), the team and positions, Settings. **Church leaders** (`/leaders`).
  - **Manage** (`/manage`): Overview (numbers, Get your porch ready, message everyone), Members (filters, details, admin level), Tour doors, Offices, Public page (photo and description), Invite (code, link, QR, big QR), **Settings** as a list with 9 pages of their own (Country, Accent colour, Devotional, Admins, Branches, Sounds, Rhemaclip, Edit words, Storage), Reports (New / Handled / All), Admin team for ministries.
  - **Invite** (`/invite`), **Platform** (`/platform`: waiting porches, all porches, Assign a Lead admin, Blocked attempts, photos and uploads, storage), **Start a porch** (`/start`, still Log in / Create account when signed out) and **Prayer music** (`/prayer-music`).
  - **Bug found and fixed:** a church's own office made from the "Prayer" template could never open (its address was sent to the pastor's office, for an old Phaneroo link). Now only a missing "prayer" office goes to the pastor's office.
  - Name searches (add an admin, find a main church, a branch's main porch) go through the data layer (`ui/find.ts`) instead of their own server calls.
- **Old code removed:** `office-desk-view`, `manage` (and `manage.css`), `porch-approvals`, `start-porch`, `prayer-music`, `invite-view`, `invite-qr`, `porch-settings`, `devotion-setting`, `admins-panel`, `branches-panel`, `storage-panel`, `country-picker`, `message-sound` (components/porch); the setters in `button-sound`, `rhema` and `words` (the frame's own hooks stay); about 170 unused style rules (`pb.css`, `styles.css`).
- **Pictures:** after (`../after-r6`): an event, a big event, the event form, Offices, an office, a request form, the team's inbox, team chat, documents, the team, office settings, Church leaders, every Manage section, all 9 settings pages, the big QR, Platform, Invite, Prayer music, Start a porch (church, ministry, signed out) × phone, large phone, tablet, desktop × Light and Dark. The picture tool now makes its offices the way Manage does and its accounts are platform owners in the copy.
- **Tests:** new two-church checks: event extras off by default, travel refused without extras; "Synced" never early; typing stays in the words during a save; R6: Offices as cards, an office opens and Back returns, the head sees the request, Porch B's office and team chat show nothing of Porch A's, each person sees exactly the Manage sections the server allows, Ben's members show nobody from Porch A, Settings list and its own pages with Back, Reports, Platform for the owner and refused for a Lead admin, Start a porch signed in and out. Older checks moved to the new screens (prayer music, invite copy, storage, the writing menu). Two-church test **653 passed, 0 failed**; npm test 2 + 40 passing.
- **Files:** new `src/screens/offices/*`, `src/screens/manage/*`, `src/screens/platform/*`, `src/ui/country-picker.tsx`, `src/ui/find.ts`, `src/frame/parent-page.ts`; changed `routes/offices/*`, `routes/leaders.tsx`, `routes/manage.tsx`, `routes/platform.tsx`, `routes/start.tsx`, `routes/invite.tsx`, `routes/prayer-music.tsx`, `frame/app-frame.tsx`, `frame/nav.ts`, `components/porch/act-as.tsx`, `button-sound.tsx`, `rhema.tsx`, `words.tsx`, `bits.tsx`, `lite-bits.tsx`, `lib/porch/events.ts`, `lib/porch/lite.ts`, `lib/porch/direct-upload.ts`, `screens/read/notebook.tsx`, `screens/tour/event.tsx`, `screens/tour/events.tsx`, `screens/people/account.tsx`, `screens/porch/public.tsx`, `porch.css`, `pb.css`, `styles.css`, `scripts/two-church-test.mjs`. Undo point `undo-18dec-r6`.

### 60. R7: Calls rebuilt beside the usual calls, with a switch back (18 Dec 2026)
- **Phone check 68–80:** JT confirmed all good. Nothing needed fixing first.
- **Live site unchanged for now:** everyone keeps the **usual calls** (the ones in use since Stage 8). The **new calls** are written fresh in `src/lib/calls/` and `src/screens/calls/`, and they speak exactly the same call language, so a phone on the new calls and a phone on the usual calls can call each other.
  - **Try on one phone:** open `/calls?try=new` on that phone (it says "This phone is trying the new calls", with a "Use the usual calls" button). `/calls?try=everyone` follows the switch again.
  - **Switch for everyone:** Platform page → **Calls** → Usual calls / New calls (platform owners only; others are refused and logged). Every open Porchbook follows within about 10 seconds, with its normal message check (no extra requests). If a real call fails on the new calls, choose **Usual calls** there.
- **Ringing within 1–2 seconds, without constant asking:** a call alert (web push) is now sent for every call, also when the app is open, and the service worker passes it straight to the open Porchbook, which shows the call at once (in the test: 0.2 s after the signal). Without call alerts allowed, the normal message check still finds it within about 10 seconds; the Calls page offers "Turn on call alerts".
- **Database can sleep:** the old on-screen ring check that asked the server every 2.5 seconds (about a table nothing writes any more) is gone. The new calls use the call line only during a call (it is let go 30 seconds after). With call alerts allowed, the background message check pauses while Porchbook is hidden. The usual calls still keep the phone on the call line while their Calls page is open, as before.
- **Kept, same as before:** calls only within one church (or between admins of the same ministry), Do not disturb, the call history, the Cloudflare relay with its stop at 800 GB a month, the green Answer / red End buttons, the shrunk-call bar, and everything from the 8 Dec calls redesign (incoming as a banner when busy, the movable own-camera box, kind ending words, "Try again" / "Send a message", the allow-the-microphone steps, the speaker switch in the Android app, the safety check on each call).
- **New screens:** call screens (calling, ringing, incoming, in a call, video, shrunk bar, banner, ended, allow microphone/camera), the Calls page (Do not disturb, call alerts, find someone, recent calls by person) and the call buttons on People, profiles, posts, Chat and "Who's on the porch". Styles in `porch.css` section 9.
- **Bug found and fixed by the test:** on the new calls, a declined call closed the caller's screen without "… can't take your call right now".
- **Old code removed:** `call-card`, `call-asks`, `calls-home` (and `calls-home.css`), `call-audio`, `CallLink` (bits), the unused `incomingCall` / `dismissCall` server functions, and the old call-button styles.
- **Still used by the usual calls (removed once JT approves the new calls):** `lib/porch/line-call.ts`, `components/porch/call-screen.tsx` (+ `call-screen.css`), `call-icons.tsx`, `startTone/stopTone` in bits. `call-ask.ts` stays for `/api/ring`'s tidy-up.
- **Pictures:** after (`../after-r7`): every call screen, the Calls page, "trying the new calls", People and Platform, at phone, large phone, tablet and desktop, Light and Dark.
- **Tests:** new two-church checks: a real call on the new calls connects and ends on both screens; a new-calls phone and a usual-calls phone connect; the call shows on an open Porchbook within 3 s of the signal (as a banner on the Tour); the caller sees "Ringing…" and the kind decline words; the Calls page asks the call line nothing while nobody calls; only a platform owner flips the switch and phones learn it; the service worker passes call alerts on. The existing usual-calls checks still pass. Result 660 passed, 0 failed.
- **Files:** new `src/lib/calls/*` (choice, choice-api, choice.server, engine, line, protocol, tones), `src/screens/calls/*` (call-layer, call-button, calls-page); changed `routes/calls.tsx`, `frame/app-frame.tsx`, `frame/frame-data.ts`, `frame/nav.ts`, `lib/porch/api.ts`, `lib/porch/line-server.server.ts`, `lib/porch/push.server.ts`, `lib/porch/presence-store.ts`, `lib/porch/call-ask.ts`, `public/sw.js`, `screens/platform/platform.tsx`, call buttons in thread, people, profile, post-card and presence; `porch.css`.
- **Undo point:** tag `undo-18dec-r7`.

### 61. Faster wake-up after a quiet spell (22 Dec 2026)
- **R7 two-phone check (81–91):** not reported yet (the message left "all good / issues" blank), so nothing about calls was changed. The usual calls stay in use for everyone until JT switches; the old calls code stays.
- **Measured on the live site after 13+ quiet minutes** (signed out, from this computer; `scripts/wake-measure.mjs`, read only):
  - Server start: 1.9 s before, 1.0 s after (unchanged work; it varies from 1 to 2 s).
  - Database wake + start-up set-up: **3.1 s before, 1.1 s after**. The database waking alone takes about 1 to 2.5 s (Neon free; it varies). One browser try after the update: signed-out first screen 4.5 s (2.3 s in the one try before), because the database took 2.5 s to wake that time.
  - Start-up set-up statements at every wake: **515 before, 1 after** (a 5 ms stamp check). The server's own log now says, for example: "[wake] database ready in 1007 ms (connect 1002 ms, stamp check 5 ms); set-up already done at this update."
  - Each screen's own set-up: Groups (about 30 statements), Offices (30+), "Who's on the porch", faces, Rhemaclip and others sent set-up statements on every visit; now none.
  - Rough member estimate after a quiet spell: about 6–10 s before, about 2.5–4 s after.
- **Set-up once per update:** all database set-up and repair jobs (tables, church tagging and locks, the owner list clean-up, the Phaneroo seed where porch 1 exists, every screen's own set-up) now run during Vercel's build (`scripts/build.mjs` → `scripts/setup-on-update.mjs`, about 1 minute of build time) and leave a stamp with the update's number (`platform_flags` "setup-build"). A waking server only reads the stamp. If the build step ever can't finish, the first wake after the update does the set-up once instead. The list is in `src/lib/porch/setup-all.server.ts`; each set-up function starts with `if (setupDone()) return;` (`src/lib/setup-state.ts`).
- **A patient first load** (`src/lib/data/waking.ts`):
  - After 4+ minutes without any answer, the first requests get up to 25 s. After 2.5 s a calm note shows: "Waking up… this takes a few seconds after a quiet spell" (on the opening screen and in the app). A failure in that time is retried quietly every 2 s and never shows "couldn't load". After 25 s the usual kind words and Try again come back.
  - **Bug found and fixed:** if the sign-in check failed or was slow while waking, the phone could forget who was signed in and show the Welcome page. Now the person stays signed in on screen while the check is retried. Only a real "not signed in" answer signs them out.
- **Found while testing:** a first version pulled the database code (with its migration scripts) into the phone's copy of the app. The two-church test caught it, and it was fixed with a tiny separate flag file.
- **MOVE-TO-RAILWAY.md:** a plan only (nothing changed): what is still slow on Vercel + Neon free, what Railway would fix, about $10–20 a month, where things would live, and how to switch and back. Recommendation: use this fix for a few days first, and move app and database together only if the remaining 2.5–4 s still bothers members.
- **Tests:** unit test "is patient while the server wakes up". The two-church test passes (660 passed, 0 failed), including sign-out wiping the phone and switching people on one phone. The set-up was also run twice on a throw-away database: the first run sent 593 statements, the second was a 7 ms stamp check, and a new update number ran it once again.
- **Files:** new `scripts/build.mjs`, `scripts/setup-on-update.mjs`, `scripts/wake-measure.mjs`, `src/lib/setup-state.ts`, `src/lib/data/waking.ts`, `src/lib/porch/setup-all.server.ts`, `src/ui/waking-note.tsx`, `MOVE-TO-RAILWAY.md`. Changed: `src/lib/db.ts`, `src/lib/data/store.ts` (+ test), `src/lib/auth/use-current-user.ts`, `vite.config.ts` (update number), `package.json` (build), `frame/app-frame.tsx`, `brand-logo.tsx`, `porch.css` (section 10), and the set-up functions in 32 files under `src/lib`.
- **Undo point:** tag `undo-22dec-wake`.

### 62. R8: Sign-in and the account steps rebuilt (22 Dec 2026)
- **Checked first:** JT reported the R7 two-phone test (81–91) and the wake-up checks (92–94) all good, and has switched everyone to New calls. The old calls code stays for a few problem-free days, then it's removed (JT to be reminded).
- **What was rebuilt (new files in `src/screens/sign-in/`):** the Welcome page, Log in, Create account, Forgot password, Confirm your email, Join your church, Ask to join, Waiting, A few details for your church, Continue as, Acting as a ministry, and Team messages.
  - Old files deleted: `auth-card`, `account-screens`, `welcome-screen`, `forgot-password` (screen) and `act-as`, plus their old styles in `pb.css` and `styles.css`. New styles are in `porch.css` section 11.
- **Unchanged on purpose:** the sign-in server (Better Auth), every existing password and session, the email codes, the code and sign-up limits, sign-out wiping the phone, and Delete my account. The new screens call exactly the same endpoints.
- **Better than before:**
  - Plain words for every answer: a wrong password, an email that already has an account, a pause, no connection.
  - A double tap can't make two accounts or count two wrong passwords.
  - The phone's Back steps from Forgot password to Log in, then to the Welcome page.
  - The email you typed is kept between Log in and Forgot password.
  - Labels are tied to their boxes (screen readers), and every link is a full 44 px tap.
  - The account information is filed under each person, so a second person signing in on the same phone never sees the first person's account for a moment.
  - Waiting and Team messages now use the shared clock instead of their own timers.
- **New safety: a pause after wrong passwords.**
  - After 8 wrong passwords for one email from one phone (internet address) within 15 minutes, that phone must wait 15 minutes. It's told: "Too many wrong passwords. Wait 15 minutes and try again, or tap Forgot password."
  - The real member can still log in from their own phone, so someone guessing can't lock them out.
  - A phone that tries 30 different emails is paused too.
  - A right password clears the count, and a new password set with an email code clears it everywhere.
  - If the count itself ever fails, sign-in still works.
  - Files: `src/lib/porch/abuse-limits.server.ts`, the hooks in `src/lib/auth/server.ts`, and `src/lib/porch/forgot-password.ts`.
- **Tests:** the two-church test passes, 676 passed, 0 failed (16 new). It checks:
  - on the screen: create account (a short password is refused), a wrong and then the right email code, sign out, a wrong and then the right password, Forgot password through to a new password, the phone's Back, and the pause message;
  - on the server: the pause per phone, the member's own phone still working, a reset or right password ending the pause, a phone trying many emails, existing members still logging in, and a sign-in whose time is up being refused.
  - It already covered switching people on one phone, sign-out wiping the phone, a sign-in that runs out, the email-code limits and Delete my account.
- **After pictures:** `../after-r8/`, 15 screens on a phone, a tablet and a computer, in Light and Dark (`../signin-pictures.mjs`).
- **Local test copies only:** `vite.config.ts` tries loading the database code up to 3 times when this computer is very busy. It had timed out after 60 s three times today while other programs were running. The live site doesn't start this way.
- **MOVE-TO-RAILWAY.md, section 5a:** our Blob store, connected with BLOB_STORE_ID and Vercel's own sign-in (no key), **can't be reached from Railway**. Options: a read-write key if Vercel offers one for the existing connection (a stopgap, with the free plan's 10 GB a month), or **move the files to Cloudflare R2** (recommended: free up to 10 GB stored, downloads free). Plan: R2 as its own small stage right after R9, while still on Vercel, then Railway.
- **Undo point:** tag `undo-22dec-r8`.

### 63. R9: Final sweep, the rebuild is finished (22–23 Dec 2026)
- **Checked first:** the R8 phone check results (95–105) weren't in JT's message; JT to send them. The old calls code stays: it's before 26 Dec, so it's removed after that once JT confirms New calls had no problems.
- **No original code left in the screens, the frame, the shared parts or the styles:**
  - Deleted: `styles.css`, `pb.css` and the Tailwind file (and the Tailwind packages), the old-screen adapter in the frame, `components/porch/` (bits, brand-logo, button-sound, faq-view, keep-running, lite-bits, mini-player, not-found, pb-shell, photo-viewer, porch-online, rhema, sheet, words, shatter) and `lib/error-component.tsx`.
  - Written fresh: Edit words (`ui/words.tsx`), icons, brand logo, photo viewer (now with Escape and a Close button), brightness, button sound, the Lite offer, the mini-player, the Rhemaclip (`frame/`), Keep Porchbook running, and the help pages: FAQ, Privacy (same words), the invite link, Not found and the problem screen (`screens/help/`).
  - The few old style rules still in use moved into `porch.css` (sections 0 and 12). The phone now downloads 132 KB of styles in two files instead of about 200 KB in four.
  - **Fixed on the way:** "Keep Porchbook running" in Your account had done nothing since 13 Dec; it opens its guide again.
- **Still original, and why** (HEALTH.md section 2): the server code (kept by plan), the old calls (until JT confirms), the "engines" that only work things out (Bible search, Strong's, the PDF reader, note formatting, sounds), and the sign-in plumbing. In R9 the small shared helpers (back steps, refresh-in-place, "on the porch now", Lite, message sound, the saved invite) report their failures and keep settings through the one phone-settings helper; unused helpers were removed.
- **No more hidden failures on the phone side:** the R8 sign-in screens, book covers, "on the porch now", saving your place before a refresh and closing a panel now report problems to the problem log instead of ignoring them. The ones left quiet are explained in the code (an unreadable saved setting, a phone that lacks a feature, autoplay refused).
- **Consistency pass** (pictures of every screen on phone, tablet and desktop in Light and Dark: `../before-r9/`, `../after-r9/`, 618 each):
  - Links, switches and an event's description are now finger-sized (44 px); the audit's "too small" list for these is down to zero.
  - The invite-link page no longer draws differently on the server and the phone (6 warnings → 0).
  - On a tablet or computer an open chat sits beside the list again (R9's frame change had stacked them; the two-church test caught it).
  - "Only your church's founder…" notes now say "admins", like everywhere else. Admin wording appears only on admin screens or in "only admins can…" notes.
  - Nothing covers the menu bar except the full-screen call, by design.
- **Security recap:**
  - *Who you are:* re-checked every server action. One gap closed: a phone could still set its own profile name and picture (for example a picture from an outside address). Now the name and picture come from the sign-in, like the email. New test: "a phone can't set its own picture to an outside address".
  - *Church separation and private files:* the two-church test's isolation and private-file checks all pass.
  - *Sign-out wiping the phone:* passes (sign-out, switching people, offline notes).
  - *Live database:* every script that can reach it goes through `live-guard.mjs` (read-only without `--yes`); only Vercel's own build writes set-up automatically.
- **HEALTH.md rewritten** for the finished app; **PHONE-CHECKLIST.md** cut from 105 checks to 25 (about 15 minutes).
- **Tests:** two-church test **677 passed, 0 failed** (one run before had 4 timing failures with the computer at 91% load; the same steps pass on their own). npm test 43 pass. The picture script now retries a first call that fails while the test copy is still starting, names any too-small buttons, and takes a list of screens.
- **Undo point:** tag `undo-23dec-r9`.

### 64. Comments on the public porch (23 Dec 2026)
- **Who can comment:** only approved members of a church, on public posts from porches they follow (their own church counts, and a main church's post shared with a branch they follow). They comment as themselves: the **@username and church** (never the full name, no picture), even while acting as a ministry. Nothing is posted "as" a porch.
- **Everyone else reads:** someone in no church sees "Join a church to comment." with a link to Find porches; a church member on a porch they don't follow sees "Follow this porch to comment." with a link to that porch. A church still waiting for approval: "You can comment once Porchbook approves your church."
- **The server decides:** church membership (and its approval), following, blocks and "comments off" are checked on every comment and edit (`commentBlock` in `public-porch.ts`), not just hidden on screen. Refusals are noted as blocked attempts.
- **Replies:** one level. No limit on how many comments or how long a thread. Up to 500 characters each (longer is refused with the count, not cut). Newest first, 20 at a time with "Show more"; a reply list shows 3 with "Show all N replies". Each post shows its comment count.
- **Control:** the posting porch's Lead admins, Moderators and Public page editors hide (only the writer and admins still see it, marked) or delete any comment on its posts, and turn comments off for one post (under the post, or in Manage → Public page's post list) or for the whole porch (Manage → Public page → Comments switch). Writers edit or delete their own; a deleted comment with replies stays as "This comment was deleted."
- **Report:** every comment (but your own) has Report, with an optional reason. Reports go to the porch's admins in **Manage → Reports** (ministries now have a Reports section too) and to the platform owner in **Platform → Public comments**, each with Hide / Delete / Dismiss. The platform owner can **block an account from commenting anywhere** (and unblock it).
- **Links:** only YouTube, TikTok, Instagram and Bible sites (Bible Gateway, YouVersion/bible.com, Bible Hub, Blue Letter Bible, ESV and others) are clickable; every other address shows as plain words. No pictures in comments. File: `src/lib/porch/comment-links.ts` (with its own unit test).
- **Alerts (the bell):** the post's porch admins get **one line per post** ("@ruth and 3 others commented on your porch's public post"), not one per comment; a commenter gets one when someone replies to them. These show the username only. The bell now also appears for anyone who has comment news. An admin who is in no church (a ministry-only admin) gets no bell line, as with the bell today.
- **Names:** "@username"; someone without a username shows as "A Porchbook member" (no @), a deleted account as "A former member".
- **Leaving / unfollowing:** someone who leaves their church can't comment any more (their old comments stay, with the church they were in then); someone who unfollows a porch can't comment there.
- **Church posts inside a church keep their own replies**; nothing about them changed.
- **Privacy page:** one new line under "Who sees it" (who sees your comments, that your church is shown, how to delete or report). "Last changed" is now 23 December 2026.
- **Database (made at start-up, nothing removed):** `public_comments`, `public_comment_reports`, `public_comment_blocks`; `comments_off` on `public_posts` and `porch_settings`; `many` on `notifications`; helper functions `moderates_public` and `comment_name`. Like the public posts, these tables have no church tag on purpose (they're public); every rule is checked in code.
- **Files:** `src/lib/porch/public-comments.ts` (server), `src/screens/porch/public-comments.tsx`, `src/screens/manage/comment-reports.tsx`, and changes in `public-porch.ts`, `notes.ts`, `manage.ts`, `public.tsx`, `bell.tsx`, `reports.tsx`, `public-part.tsx`, `platform.tsx`, `privacy.tsx`, `porch.css`.
- **Tests:** two-church test **711 passed, 0 failed** (34 new): members comment only on porches they follow; no-church people and non-followers are refused by the server (and told why on screen); replies one level; 500 characters; newest first with Show more; counts; edit/delete own only; hide, delete and comments off by the porch's admins only (another church's Lead admin refused); reports reaching that porch's moderators and the platform owner and nobody else; block and unblock; leaving a church and unfollowing end commenting; full names, emails, phones and private posts never appear; links. npm test: 44 + 2 pass.
- **After pictures:** `../after-comments/` (phone, tablet and computer, Light and Dark).
- **Undo point:** tag `undo-23dec-comments`.

### 65. Comments everywhere, a compact porch page, the bell for ministries, usernames, and Cloudflare R2 (24 Dec 2026)
- **Comments in every place a public post shows:** every post now carries its two newest comments, shown right on the card with "View all N comments", in the Public porch feed, on a porch's own page (Find porches → a porch), on a single post's page, from the bell, and in Manage → Public page. Manage → Public page now shows each post as the same card, with Turn comments on/off and Take down under it. Same count, same "Join a church / Follow this porch to comment" notes, same admin controls everywhere (all decided on the server, as before).
- **A compact porch page:** a short cover strip only when the porch has a photo (96 px on phones, 132 px from tablets up), the porch's circle overlapping it, then the name (long names wrap), Church / Ministry, country, "Branch of …", the follower count and Follow / Share / Ask to join, all at the top without scrolling. The welcome shows 3 lines with "More". The posts come straight after; branches moved below them.
- **The bell for every porch's admins:** a line for each porch you look after (Lead, Moderator, Public page editor) with "N new comments on its public posts" (ministries) and "N reported comments to look at" (any porch). Tapping it shows that porch's reported comments (Hide / Delete / Dismiss) and a way to its posts. It works for a ministry admin who is in no church, and while acting as the ministry (the bell now shows on that screen too). Opening the bell clears the new-comment count; reports stay until handled. A church's admins still also get the grouped "commented on your porch's public post" lines; a ministry's admins get its line instead. New table `public_news_seen` (made at start-up).
- **Usernames:** someone with no username sees "Pick a username" once on the Public porch (to Your account → My details, or "Not now"); it doesn't come back on that phone.
- **Cloudflare R2 for files (still on Vercel):** `r2.server.ts` (new) and `stored-file.server.ts` can keep files in a private R2 bucket. **One setting is the switch:** `PORCH_FILES=r2` (with `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`). Without it, Porchbook stays on Blob exactly as before. The database keeps the same `blob:<path>` references, so no rows change.
  - While both stores are connected, a file missing from the one in use is read from the other, so switching either way loses nothing.
  - Nothing is deleted from Blob while R2 is in use.
  - Every rule stays: private files only through Porchbook's checked addresses; music by 2-hour signed links after the check; public files (flyers, public porch pictures, faces) served as before; church allowances; big files go straight from the phone to R2 by a 30-minute signed address with the type and exact size in the signature; the iLovePDF link is unchanged.
  - **Platform:** a new Cloudflare R2 card shows Blob and R2 side by side (files, MB, still to copy), with **Test an upload** (browser → R2 → removed), **Copy N files to R2** (asks first; skips files already copied; deletes nothing) and **Check 5 files** (byte for byte). The copy runs on Vercel because only Vercel can read the Blob store. Storage shows "of 10 GB (Cloudflare R2 free plan)" on R2 and "of 1 GB (Vercel Blob free plan)" on Blob.
  - **Set-up:** `R2-SETUP.md`, step by step for Cloudflare and Vercel. JT types the keys only into Vercel.
  - New package: `aws4fetch` (MIT, small) for R2's S3 signatures.
- **Tests:** two-church test **726 passed, 0 failed** (15 new): the newest comment, the count and the box/note/admin switch in each place (feed, porch page, single post, bell, Manage → Public page, the admin's view; no-church and non-follower notes on a porch page); a ministry admin in no church gets the bell line for comments and reports, sees its reports from the bell, and someone else naming that porch is refused; another porch's admin hears nothing; the bell shows while acting as the ministry; the username prompt shows once. **New `scripts/r2-check.mjs`: 18 passed, 0 failed**: a stand-in R2 on this computer checks every S3 signature as R2 does; store, read, pieces, size, totals, signed music link (and a changed link refused), direct upload (a bigger file or another type refused), the full three-step upload, delete, a wrong key reported, and the switch both ways.
- **After pictures:** `../after-comments2/` (phone, tablet and computer, Light and Dark).
- **Undo point:** tag `undo-24dec-r2`.

### 66. Fix: Porchbook was refusing to contact Cloudflare R2 (25 Dec 2026)
- **What happened:** Platform's R2 card said "Couldn't count the files". The live log showed the request never reached Cloudflare: Porchbook's outside-service guard (`src/lib/outside-guard.server.ts`, made 8 Dec to cut off services nobody agreed) still had R2's address, `r2.cloudflarestorage.com`, on its blocked list. #65 added R2 but didn't take it off. The local R2 check didn't catch it because it uses a stand-in R2 at a local address.
- **Fix:** R2's address moved to the agreed services. R2's public `r2.dev` address stays blocked (the bucket stays private). No settings changed in Vercel or Cloudflare.
- **Tests:** `scripts/r2-check.mjs` **20 passed, 0 failed** (2 new: the real R2 address is allowed; `r2.dev` is still refused). Two-church test 768 passed, 0 failed; npm test 44 + 2 pass; build and type check clean.
- **Undo point:** tag `undo-25dec-r2-guard`.

### 67. Clearer R2 errors: why "fetch failed" (30 Dec 2026)
- **Why:** after #66 the live log said only "[files] couldn't list Blob and R2: fetch failed": Porchbook couldn't connect to R2 at all, and the log didn't say why.
- **Now:** when R2 can't be reached, the error says why in plain words: the address wasn't found, the secure connection to the address failed (what happens when the address has extra parts), the connection was refused, timed out or cut, or the address isn't a valid web address. It also says whether **R2_ACCOUNT_ID looks like a 32-character ID** (yes, or no with its length and what else is in it: https://, a dot, a slash, a space, letters after f). **The value itself is never written**, and the inner error (which can hold the address) is never copied. File: `src/lib/porch/r2.server.ts` (every R2 request goes through one `send`).
- **Tests:** `scripts/r2-check.mjs` **25 passed, 0 failed** (5 new: a good ID is "yes"; a pasted whole address is "no" with the reasons and without the value; an empty one is reported; a refused connection says so; a broken address is explained without the value). Two-church test **768 passed, 0 failed**; npm test 44 + 2 pass; build and type check clean.
- **Undo point:** tag `undo-30dec-r2-errors`.

### 68. Porch Market (30 Dec 2026)
- **What it is:** an optional Tour door where members of ONE church support each other. It stays inside each church: other churches, including a church's branches and its main church, never see it (every Market table carries the church and is behind the database's church lock).
- **Switching it on:** Manage → Tour → Porch Market (Lead admin only). The Lead admin edits the church's **Market rules** (a default text: what's allowed, be honest, deal kindly) and **chooses one office** that handles Market problems. The door can't be switched on without an office, or with empty rules. Members tick **"I agree to the Market rules"** before their first post.
- **Four tabs, with search and categories:** **Who does what** (services or profession with a short description; never expire; also a "Services" section on the member's profile, for their church only), **For sale / offering** (price, free or make an offer, up to 4 photos kept small, condition, location), **Looking for** (what and by when), **Jobs** (type, location or remote, pay range or "discuss", description and requirements; posted by a member or by an office under its name; every job shows "Applicants never pay to apply"). Plus **My posts**, and **Reports** for the chosen office's team.
- **Every post:** the poster's full name, photo and "Member since [month year]"; **Message** (jobs: "I'm interested") opens a Porchbook chat that starts with a link to the post; no phone numbers needed; the line "Deals are between members. Porchbook and the church are not part of the deal; the [office] can help if something goes wrong."; no payments inside Porchbook. Posts (not services) end after **30 days** unless renewed, with a reminder (bell line) a few days before; **Sold / Found it / Filled** close a post. The poster edits or deletes their own; Moderators and the office's team can hide posts.
- **Reports:** "Report a problem with this post or deal", with one-tap reasons (including "Asked me to pay money to apply"), goes only to the chosen office: its requests inbox, the Market Reports tab, Manage → Reports and its bell. The office can message both people, hide the post and mark it settled.
- **Photos:** through the shared file layer (Blob or R2), count toward the church's storage allowance, and open only for that church's members (`/api/market-photo`). A 5th photo is refused, not silently dropped.
- **Manage and bell:** Overview shows new posts this week and open reports (counts only). Bell lines for the poster when someone messages about a post or it's about to end, and for the office on new reports.
- **Privacy page and Help:** one paragraph about Porch Market under "Who sees it"; two Help answers, "How does Porch Market work?" and "What if a deal goes wrong?".
- **Database (made at start-up, nothing removed):** `market_settings`, `market_agreed`, `market_posts`, `market_photos`, `market_contacts`, `market_reports`, `market_seen` (each with the church and the church lock).
- **Files:** `src/lib/porch/market.ts` (server), `src/routes/market.tsx`, `src/routes/api/market-photo.ts`, `src/screens/tour/market.tsx`, `market-data.ts`, `src/screens/manage/market-settings.tsx`, `site-origin.server.ts`; changes in file-links, church-storage, setup-all, office-desk, api, notes, bell, porch-look, tour, tour-doors, manage, profile, parts (same-site links open in the same window), faq, privacy, porch.css.
- **Tests:** two-church test **768 passed, 0 failed** (about 40 new): Market posts, services, jobs, photos and reports never cross churches (including main church ↔ branch, both ways, and with a query that forgets the church); someone in no church sees nothing; only the chosen office receives reports; no office, no switching on; the rules must be agreed before posting; only the poster edits or closes; expiry, renew and Sold. npm test 44 + 2; R2 check 25/0; build and type check clean.
- **After pictures:** `../after-market/`, `../after-market-report/` and `../after-market-2/` (phone, tablet and computer, Light and Dark).
- **Undo point:** tag `undo-30dec-market`.

### 69. The usual (Stage 8) calls removed (30 Dec 2026)
- **Why:** everyone has used the new calls (R7) since 22 Dec 2026, and JT had no call problems, so the way back is no longer needed.
- **Removed:** `src/lib/porch/line-call.ts` (the old call engine), `src/components/porch/call-screen.tsx`, `call-screen.css`, `call-tones.ts` and `call-icons.tsx` (its screen), the Platform page's **Calls** switch (Usual calls / New calls) with `src/lib/calls/choice-api.ts` and `choice.server.ts`, the switch in the message check, the `/calls?try=…` links (old links still open the Calls page; the word is ignored), and the "trying the new calls" note on the Calls page.
- **Kept:** the new calls (`src/lib/calls/`, `src/screens/calls/`), the shared call line on the server (`line-server.server.ts`, `/api/line-relay`, `/api/line-decline`, `/api/ring`), call history, and every table (`platform_flags` is now made by `src/lib/porch/platform-flags.server.ts`, because it also holds the update stamp). Nothing removed from the database. The calls script line in `public/porchbook-state.md` is untouched.
- **Tests:** two-church test **767 passed, 0 failed** (two old-calls checks retired, one added): a real call on the new calls connects and ending it closes both screens; a new check that the old calls code, the Platform switch and the message check's switch are gone; the mixed old/new call and the switch checks are retired. The Stage 8 call check now uses Ann's one tab, as on a phone (with two tabs open, a ring goes to whichever tab checks first). npm test 44 + 2; build and type check clean.
- **Undo point:** tag `undo-30dec-old-calls`.

### 70. Platform dashboard, church numbers, and calls ringing in every open place (31 Dec 2026)
- **Calls in more than one place:** when someone has Porchbook open in several places (phone and computer, or two tabs), an incoming call now rings in all of them. The first place to answer gets the call; the others stop ringing at once and are told it was taken. Declining in one place stops it everywhere, and the caller is told once. A call alert already showing on another phone is closed quietly ("Call answered", "Call declined" or "Missed call"). Files: `line-server.server.ts` (each screen's own mail, first answer wins), `calls/engine.ts`, `push.server.ts`, `public/sw.js`.
- **Daily activity counting (new, numbers only):** `activity.server.ts` counts, per day and per church: active people (once a day each), how many came back, new accounts, confirmed emails, joined a church, first posts, posts, reactions, comments, messages (how many only, never what they say), calls answered and call minutes, Porch Market posts, Brevo emails sent, and which Tour doors and Read were opened (once a day per phone). Finished days are stored once (table `activity_days`, locked to its own church like the others); today is counted live. Nothing goes to any outside analytics. The privacy page has one line saying so.
- **Platform → Dashboard (owners only):** growth (accounts, churches, ministries, new sign-ups per day or per week), activity (active today, this week, this month, and how many come back), the sign-up funnel (created → confirmed email → joined a church → first post, all time or the last 30 days), a table of every porch (members, active this week, posts, last activity, admin status), what gets used (Tour doors, Read, calls, Market, comments), and the free limits (Brevo emails today of 300, database size of 512 MB, R2 storage of 10 GB, call relay this month of 1,000 GB) with a warning at 80%. Simple charts that work on phone, tablet and desktop, in Light and Dark. The old Platform page is under the second tab, "Porches and tools".
- **Manage → Overview (a church's Lead admin):** a small version with only their own church's numbers. Anyone else is refused by the server.
- **Tests:** two-church test **785 passed, 0 failed**. New checks: the call rings in two places, answering or declining in one stops the other, and the caller gets one answer (on the call line and in two real browser tabs); only the owner gets the dashboard; it holds numbers only; each Lead admin's numbers are their own church's, and activity in Porch B never changes Porch A's; finished days are stored once. npm test 44; build and type check clean; R2 check 25/0.
- **Undo point:** tag `undo-31dec-dashboard`.

### 71. Connections: contacting Porchbook members in other churches (31 Dec 2026)
- **Dashboard checks (32–34):** JT's message had "[what you saw]" still in place of the results, so no problems were reported and nothing was changed for them.
- **Privacy page, where things are kept:** photos and uploads are now said to be kept in Cloudflare's private file storage (R2), which only Porchbook can open; Vercel runs the site in Frankfurt; copies of older photos stay in Vercel's private storage until the move is finished.
- **Who can use Connections:** only approved members of a church (a church, not a ministry) who have a username and are 18 or over. People without a church can't send or receive requests and don't appear in search; they see "Join a church to connect with others" with a link to Find porches. All of this is checked by the server (`connections.server.ts`: `connect_able`, `requestBlocker`).
- **Age:** Porchbook didn't know anyone's age, so Connections asks for a date of birth once. It is kept only for this check, can't be changed afterwards, and nobody sees it. Under 18: always "Nobody", can't be searched or sent a request.
- **Finding people and requests:** Your account → Connections → Find people (username, starting letters, church members only), or tap a @username on a Public porch comment or in the list of who reacted. Connect sends a request with an optional note (200 characters). The receiver sees Accept / Decline / Block; Decline is silent (the sender still sees "Request sent"); the sender can cancel. At most 10 new requests a day and 3 waiting for an answer.
- **Who can send me requests** (Your account → Privacy): Everyone in a church, People in churches I follow (the usual) or Nobody. "Share my full name with connections" (off at first: only the username and church show; phone and city never). "Video calls with connections" (on at first).
- **Once connected:** messages (words only) in Chat under a new "Connections" filter, with requests waiting shown at its top; connections with messages also appear in All. Calls open once both have sent a message, video only if both allow it; the call line itself refuses otherwise (`connect_may_call`). A ring and the call history show a connection's @username, never their church name for them.
- **Leaving a church:** connections pause (no new requests, messages or calls; others see "Unavailable for now") and come back by themselves on joining a church again.
- **Safety:** Block, Report and Remove connection on every connection (the ⋯ on their page). Blocking ends the connection, deletes the conversation and stops all contact, requests and calls, silently. Report reasons are one tap (scam or asking for money, unwanted romantic contact, harassment, fake account, other), with "Also block" ticked. Reports go only to the platform owner: Platform → Porches and tools → Connections reports, with Hide (out of search, no new requests), Warn (they see a notice), Block from Connections, and Dismiss.
- **Church separation:** Connections live in their own tables with no church in them (`connections`, `connect_requests`, `connect_messages`, `connect_reads`, `connect_blocks`, `connect_reports`, `connect_settings`, made at start-up like the other tables). A connection can't see any church's posts, offices, members, groups or Market; the one-church rule is unchanged. Deleting an account deletes its connections, requests, blocks and conversations.
- **FAQ:** a new "Connections" section with three questions (what they are, who can send requests, blocking and reporting). The privacy page has a paragraph on Connections.
- **Tests:** two-church test **802 passed, 0 failed**. New checks: no church means no sending, receiving or being found; under-18s are unreachable and fixed to Nobody; the three settings; a request shows only username, church and note; decline is silent; accepting, messages and the unread count; calls only after both have written, and video off; nothing inside a church leaks; full names only when shared; leaving pauses and rejoining restores; the 3-waiting and 10-a-day limits; reports reach the owner only; warn and block from Connections (a Lead admin can't); blocking stops everything; removing is silent; the screens open. npm test 44; build and type check clean; R2 check 25/0.
- **Pictures:** `after-connections/` (phone, tablet and desktop, Light and Dark).
- **Undo point:** tag `undo-31dec-connections`.

## Approved for the redesign stage

These were approved by the owner on 2026-11-18. Both went against `public/porchbook-state.md` (BUILD-BRIEF.md now wins).

- ✅ **Done in Stage 4a:** post cards have room, team and time on one line under the name.
- ✅ **Done in Stage 4a:** the posting box is one "Share with your porch…" line until tapped.

## Left alone on purpose

- **The calls script line** (`porchbook-calls.js`) is described in the rulebook but is not in the code. The owner will raise this with the creator. Not added.
- **The PorchGuy button** in the header was left alone on 18 Nov. Since 19 Nov it is hidden, because the PorchGuy is on hold (BUILD-BRIEF.md).
