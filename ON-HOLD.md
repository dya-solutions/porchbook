# Features on hold

On 13 Dec 2026 JT decided to remove the code of the features below for good. When one comes back,
it is built fresh on the new foundations (church tags, the two-church test, the brand, UX-RULES.md),
not restored from old code. This page keeps a record of what each one did, so nothing is forgotten.

Their **saved data stays in the database** untouched (nothing was deleted). The last version of the
app that still had their code is the undo point `undo-13dec-phone-fixes` (commit ff8e4f3), if anyone
ever needs to look at how something was done.

The two switches that stay in `src/lib/porch/on-hold.ts`:

- **calls**: one-to-one voice and video calls on Porchbook's own call line. They come on when
  `VITE_CALLS_ON` is "1" in Vercel (with the Cloudflare relay key). Their code stays; it is live code.
- **permissionBibles**: The Message (MSG) and Amplified Classic (AMPC) Bibles. Hidden until JT
  confirms permission. Their data and code stay exactly as they are.

## Removed, to be rebuilt later

### Porchbook Radio
A church radio inside the app. A studio where admins uploaded songs and talks; a control room to
make the schedule ("what plays when"), with a mixer for volume, fades and crossfades; jingles
(short station sounds, made from recorded voice plus a music bed) and "nuggets" (short sermon
clips) played between songs; an on-air bar at the top of every page while the radio played; a
"radio news" strip; a Bible radio that read chapters aloud on a schedule; and listening on the
lock screen. Sound work (trimming, mixing, loudness) ran on a separate sound server
(porchbook-audio on Render). Saved data: radio tracks, schedules, jingles, nuggets, mixer settings.

### PorchGuy (the AI helper)
An animated character (happy, thinking, caring faces that blinked and talked) on his own page. He
answered questions about the app and the church using an AI service, showed event videos on "his
screen", and walked members through the tour's office doors with short films. The AI credit was
watched with a warning strip for the Lead admin. Feedback's "AI helper" (which sent what members
typed to x.ai) was part of this and is also gone: problem reports go straight to the church.

### PorchWay (the driving game, /city)
A 3D driving game: drive down an endless highway past church billboards (events, posters), with car
sounds and day and night skies. The radio stepped aside while it played.

### The Clinic
A door on the tour: "What are you believing God for?". Sermon cards grouped by what they answer
(healing, finances, family…), a monthly vote for which topic the senior pastor should preach on,
and "Ask a Pastor". Members saw only filled cards; the founder saw all to fill them.

### Devotional voice
The day's devotional read aloud by a computer voice (ElevenLabs, Azure or Google voices), with a
choice of voice, background music under the reading, and a credit warning when the voice service
ran low.

### Machine translation
The devotional translated by machine into Runyankore and Luganda (Sunbird AI). Phaneroo's own
human Runyankore and Luganda devotionals were separate and are not affected.

### Group calls
Calls with many people, including an "open porch call" anyone in the church could join from the
Call door on the tour. (One-to-one calls are separate and stay.)

### My 20 (removed 16 Dec 2026)
A Tour door built for Phaneroo Ministries Mbarara's "31st Night of Prayer". Each member wrote the
20 people they were reaching (a name and a phone number each, Uganda's code unless changed), could
paste a whole list at once, named their Manifest centre, and downloaded their own list as a PDF.
The church's admins downloaded everyone's lists as one PDF (and a "same people" PDF of names
listed by more than one member), and could reset every list after downloading "All before Delete".
The Missions office could text the people on the lists. Saved lists (the `my_twenty` table) are
kept in the database.

### Transport (removed 16 Dec 2026)
A Tour door built for Phaneroo: members asked for a free ride to a church event (their division,
pickup point, which venue, whether they needed a ride back, and a phone number if they wanted a
call). The Transport team saw the pickup points, grouped people into buses and stops, sent each
person their bus and pickup time ("ride news" popped up in the app), and downloaded driver sheets.
Members could ask to join the Transport team ("ask news" told the team). Saved data (the
`transport_*` tables and the Transport-team flag on profiles) is kept in the database. The
Transport team still sees the Events guest board, as Hospitality does.

To bring either back for every church, build it fresh on the new foundations (REBUILD-PLAN.md)
with church tags and the two-church test.

## Removed for good (replaced by something better)

- **Old offices**: the old office page with rooms, "Accountability" and "Official" (office-holder
  messages), closed doors, office announcements on My porch, office book shelves with saved
  head-of-office copies, the H.O.O reports board and the hard-coded weekly programme. Replaced by
  the new Offices (OFFICES.md). Saved data kept.
- **Old My notebook** (fonts, highlighter pens, Strong's study, dictation, import). Replaced by the
  new offline notebook; every old note opens there.
- **My Space** in Chat (notes to yourself). Its notes were moved into each person's notebook.
- **Old looks**: porch photo, header photo, call look, wooden shelves, leather Bible, "hide" and
  door textures, the butterfly on post cards, the six church themes and the old Themes menu.
  Replaced by the Porchbook brand.
- **Old admin entries**: the Admin tools panel on the Porch page and the old admin pages (/roll,
  /waiting-to-join, /porch-settings, /porch-admins, /porch-branches). Everything is in Manage; the
  old addresses now forward there.
- **Android app parts** (the /app page, "Keep Porchbook running", the app-update card). That app
  was the original creator's.
- **Delete all events**, **reset a member's password** (by the founder), **"You appear as"**,
  the **"Property of…" line**, **Import old Porchbook**, the **shelf decoration tools**, the
  **"Changed to Ministry" notice**, the small **footer links**, the **Porchbook Manual** (replaced
  by the FAQ), and the **tour office walk films**.
