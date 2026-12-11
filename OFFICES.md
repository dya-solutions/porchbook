# Offices: audit and the new picture (12 Dec 2026)

JT asked for one clear office experience with no ambiguity. Step 1 was an audit of every office
function that existed. Each one is marked KEEP (and where it lives now), MERGE (into which part), or
SWITCH OFF (why).

**No saved data is deleted.** Anything switched off is hidden with the `oldOffices` switch in
`src/lib/porch/on-hold.ts`. Its saved conversations, books, PDFs, reports and announcements stay in
the database, and changing that one switch to `false` brings it all back.

## The audit

| # | Function today | What it does, in one sentence | Who sees it today | Decision | Where it lives now |
|---|---|---|---|---|---|
| 1 | Offices list | Lists the church's offices, each with its name and short description. | Everyone in the church | **KEEP** | Offices tab. Each office now shows its head's name and photo too. |
| 2 | Office page with its "rooms" | One page per office, with a tile for each action it offers. | Everyone | **KEEP** (rebuilt) | The office page, with Back: name, description, team names (head first), the plain actions, and "Your requests". |
| 3 | Thank God with me | A member sends a testimony or prayer request; the office marks it Received or Answered. | Members send; the head and admins read | **KEEP**, renamed | "Share a testimony". |
| 4 | Contact the office / Contact the pastor | A private conversation between a member and the office's head. | The member, the head and **every admin** | **KEEP**, renamed | "Send a message". Only the office team reads it now, not every admin. Shown in Chat → Offices. |
| 5 | Appointments | A member asks for an appointment in free text. | The member, the head and admins | **KEEP**, improved | "Book an appointment": a preferred day and time, plus a reason. The office confirms the time or suggests another, and the member can accept the suggestion. |
| 6 | Weekly programme (calendar) | The office's weekly timetable. For Phaneroo's pastor it was a fixed, hard-coded table. | Everyone | **KEEP** | "Weekly programme": read-only for members, written by the head in Settings. The hard-coded Phaneroo table is switched off. |
| 7 | Accountability | Office holders report back on assignments to the office. | Office holders | **SWITCH OFF** | Internal reporting, not a member action. The team uses Requests, Team chat and Documents instead. |
| 8 | Official | Messages from one office's head to other office holders, plus a list of office holders. | Heads of offices | **SWITCH OFF** | An office-to-leaders broadcast, not a member's letter request. "Request a letter or document" is new and is what members use. |
| 9 | Statuses Sent / Confirmed / Answered | Each request's progress. | The member and the head | **KEEP**, made the same everywhere | Sent → Seen → Confirmed / Answered. "Seen" is new: it shows when the team opens the request. |
| 10 | Closed door | The head silently holds one member's messages ("Not sent") until reopened. | The head | **SWITCH OFF** | Ambiguous for members. Held messages stay saved. |
| 11 | Office announcements | One pinned announcement per office at the top of My porch. | Everyone (posted by heads) | **SWITCH OFF** | Not part of the picture; church-wide news goes in posts. Saved announcements are kept. |
| 12 | Office book pages (written books and named page slots, e.g. "Daily Report", "Procurement") | The head writes report pages inside office "books" on a shelf. | The head, admins and the H.O.O | **MERGE** | Into **Office documents** (one private folder per office). The old shelves are hidden and their saved pages are kept. |
| 13 | Office PDFs (on book pages) | A PDF attached to an office book page. | The head, admins and the H.O.O | **MERGE** | Into **Office documents**: the same storage table (`office_pdfs`), now for PDF, Word and pictures, counted in the church's storage. |
| 14 | Saved head-of-office copies | When the head replaced a PDF or page, the earlier version was kept for the H.O.O to compare. | The H.O.O | **SWITCH OFF** | Part of the H.O.O reporting below. The saved copies are kept and still listed on the Storage page. |
| 15 | H.O.O reports board (Phaneroo only) | The Head of Operations' desk: folders (Need urgency, Pending approval…), office reports, and Yes / Not yet decisions. | The H.O.O, heads and admins of Phaneroo | **SWITCH OFF** | Phaneroo-only internal reporting that doesn't fit one clear office for every church. Notes and decisions are kept. |
| 16 | Missions bulk SMS (Phaneroo only) | The missions head texts a list of numbers. | The missions head | **SWITCH OFF** | Phaneroo-only, and it never belonged to the office picture. |
| 17 | Admins read every office conversation | Any admin could open every member's conversation with any office. | Admins | **SWITCH OFF** | Privacy. Only the office's team sees its inbox. Admins see each office's team and its number of open requests. |
| 18 | Office head (one person) | Each office had one head, chosen by an admin. | Admins choose | **KEEP**, extended | **Office team**: Head, Deputy, Secretary and Member, with the names changeable per office. Existing heads became their office's Head automatically. |
| 19 | Manage → Offices (create, edit, remove) | Admins create an office (name, description, actions), set its head, edit or remove it. | Lead admins | **KEEP**, extended | Manage → Offices now adds templates (Pastor's office, Prayer, Welcome, Counselling, Finance, Custom), reordering, and each office's team and open requests at a glance. |
| 20 | Office conversations in Chat | Chat → Offices listed your own conversations and those sent to an office you head. | Members and heads | **KEEP** | Chat → Offices lists your own requests (with their status) and each office team chat you're in, marked "Team". |
| 21 | Push alerts | The head was told about new messages, and the member about answers. | Heads and members | **KEEP** | The whole team is alerted to new requests; the assigned person to updates on their requests; members to answers and confirmations. |
| 22 | The office "tour" page (/tour-offices) | An old picture of doors leading to the offices. | Nobody (it already redirected to /offices) | Already off | Nothing to change. |

## The new picture

**Members (the front desk).**
- The Offices tab lists every office with its name, one line and its head's name and photo.
- An office page has Back, then:
  - the office's name and description;
  - the team's names, head first;
  - at most these actions, as the office chooses: Send a message, Book an appointment, Share a testimony, Request a letter or document, and Weekly programme (read only);
  - "Your requests", each with one status: Sent → Seen → Confirmed / Answered.
- A member only ever sees their own requests, and never an internal note.

**The office team (only them).** In the "Office team" section of the office page:
- **Requests**: one shared inbox with New, Assigned to me, All open and Done.
  - The Head or Deputy assigns a request ("Grace is handling this").
  - Answering updates the member's status. Internal notes are only for the team.
- **Documents**: the office's one private folder (PDF, Word or pictures). Only the team can see, open and comment. Head, Deputy and Secretary upload. Files count in the church's storage.
- **Team chat**: a private chat for the team, also in Chat → Offices, marked "Team".
- **The team** and **Settings** (Head only): what the office offers, the weekly programme, the description and the position names.

**What each position can do**

| Position | Team, settings, actions | Answer requests | Assign requests | Upload documents | Delete documents | See requests, documents, team chat |
|---|---|---|---|---|---|---|
| Head | Yes | Yes | Yes | Yes | Any | Yes |
| Deputy | No | Yes | Yes | Yes | Their own | Yes |
| Secretary | No | Yes | No | Yes | Their own | Yes |
| Member | No | Only if assigned | No | No | No | Yes |
| Lead admin (not on the team) | Sets the team only | No | No | No | No | **No** |
| Anyone else | No | No | No | No | No | **No** |

**Admins (Manage → Offices).**
- Create an office from a template, then edit, reorder or remove it.
- See each office's team and its number of open requests. The requests themselves stay the team's.

## Where the code is

- `src/lib/porch/office-desk.ts`: the server side (every check above).
- `src/components/porch/office-desk-view.tsx`: the screens.
- `src/routes/api/office-doc.ts`: documents (open and upload).
- Tables: `offices` (plus position names), `office_threads` (plus assigned person, Seen, reason, preferred and suggested time), `office_messages` (plus internal), `office_calendar`, `office_pdfs` (now documents), and the new `office_team`, `office_team_chat` and `office_doc_comments`.
- Tested in `scripts/two-church-test.mjs`, section "Offices (12 Dec)".

## Added 13 Dec 2026: Church leaders chat

With "Official" switched off, leaders across offices talk in one **Church leaders** group chat per church: every office Head plus the Lead admin(s). Nobody is added by hand; it follows the office teams and the admin list by itself. It shows in Chat → Groups marked "Leaders" and opens at /leaders. Code: `leadersOf`, `leadersChat` and `myLeadersChat` in `src/lib/porch/office-desk.ts`; `LeadersChat` in `src/components/porch/office-desk-view.tsx`.
