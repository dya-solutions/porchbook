# Porchbook UX rules

Agreed with JT on 10 December 2026. These rules apply to **every screen, pop-up, sheet and form**, now and in every future stage. They sit next to BUILD-BRIEF.md (what we build) and brand/BRAND.md (how it looks). A change that breaks one of these rules isn't finished.

## The seven rules

### 1. Back and Cancel
- Every screen that isn't one of the main tabs (Porch, Tour, Offices, Read, Chat) has a clear **Back arrow at the top left**. It goes to the **previous screen**, not all the way home.
- Every form, pop-up and sheet has a **Cancel** (or ✕). It also closes when you **tap outside it**, or **swipe it down** where that's natural (bottom sheets).
- The **phone's own Back button** and the **iPhone swipe-back** do exactly what the on-screen Back does: they close the top pop-up first, then go back one screen.
- A link opened **straight to a deep page** (from an alert, a shared link, or a fresh tab) still has a sensible Back. It goes to that page's parent (a conversation goes back to Chat, a profile to People, an office page to Offices), never out of the app.
- *How it's built:* the top bar shows the Back arrow on every non-tab screen and whenever a panel is open on a tab (a Tour door, an open book). Panels and sheets register a back step (`useBackLayer` in back-stack.ts), so the arrow, the phone's Back and swipe-back all close the same thing. Sheets use the shared `Sheet` component (Cancel, tap outside, swipe down, Back).

### 2. Nothing covers the bars
- Nothing sits on top of the **bottom menu bar** or the **top bar**: no buttons, cards, players, banners or toasts.
- The keyboard never covers the typing box: inside a conversation the menu bar steps aside and the typing box rides just above the keyboard.
- Every screen respects the **safe areas**: the iPhone notch and home bar, and Android's gesture bar (`env(safe-area-inset-*)`).
- Floating things (the update note, toasts, call cards, players) sit **above the menu bar**, never over it.

### 3. Scrolling
- Every page scrolls smoothly **to its very end**, and the **last item is fully visible above the menu bar**.
- **No scroll traps:** no box inside a page that grabs the scroll. The page itself scrolls; lists inside it simply grow. (A real full-screen view, such as a conversation or the Bible reader, has one scroller of its own.)
- No page stuck at a fixed height, and nothing wider than the phone (no sideways scrolling).

### 4. Every phone, Light and Dark, large text
- Every screen works in **Light and Dark**.
- It works on a **small phone (360 px wide)** and a **large phone (430 px)**.
- It works with **large text** turned on in the phone's settings: text wraps instead of being cut off; no fixed heights around text.

### 5. Finger-sized, never blank, always answers
- Every button and link you tap is at least **44 px** (finger-sized), with room between them.
- Every **empty screen explains what to do next** (for example: "No messages yet. Tap New message to start one").
- Every **action shows it worked**: "Saved", "Sent", a tick, the item appearing, or a clear error with what to do.
- **Loading** shows a gentle placeholder (grey shapes where the content will be), never a blank or jumping screen.

### 6. One look, one voice
- The same **headers, cards, buttons, icons and spacing** everywhere, from brand/BRAND.md and design-reference/.
- The same words for the same things (for example "Back", "Cancel", "Save", "Send"; "Lead admin", "Offices").
- No leftovers of the old Porchbook look (wooden book covers, old themes, old fonts) in the everyday screens.

### 7. Phone, tablet AND desktop, every time
*Added 11 December 2026, a permanent rule from JT.*
- **Every screen** is checked and must look right at **phone, tablet and desktop** widths, **every time** a change is made: a small phone (360 px), a large phone (430 px), a tablet (768 px) and a desktop (1440 px), in Light and Dark.
- On a tablet or desktop nothing is stretched across the whole width or squeezed into one half with the rest empty: reading screens sit in a comfortable column in the middle (about 680–720 px); lists with a detail (Chat) show both side by side.
- Every button has a **visible label at every width** (never an empty box), and nothing covers the menu bar at any width.
- *How it's checked:* the pictures (`ux-fix-pictures.mjs`) are taken at all four widths, and the two-church test checks the menu bar at tablet and desktop widths too, plus that every button on the main screens has a visible label.

## How it's checked
- `ux-fix-pictures.mjs` (in porchbook-code) takes a picture of every screen in Light and Dark, at 360 px, 430 px, 768 px (tablet) and 1440 px (desktop), and measures it. It checks for a Back, for anything covering the bars, whether the page reaches its end above the menu bar, scroll traps, sideways overflow and small buttons.
- The two-church test checks three of these on every run: every non-tab screen has a Back, nothing fixed covers the menu bar, and the chat typing box stays visible with the keyboard open.

## Screen audit

*Filled in on 10 December 2026, from the "before" pictures and measurements (before-ux-fix/), then after the work (after-ux-fix/). Ratings are out of 5; anything below 4 was rebuilt or fixed.*

| Screen | Back / Cancel OK? (before → after) | Covers a bar? (before → after) | Scrolls to the end? | Old look or neglected? | Rating before → after | Fixed |
|---|---|---|---|---|---|---|
| Porch feed | Main tab | "Show your church…" question floated over the posts → sits in the page | Yes | No | 3 → 4 | Question moved into the page |
| Post box | Cancel ✓ | No | Yes | No | 4 → 4 | — |
| Single post (from a notification) | Back button only → Back + phone Back | No | Yes | No | 3 → 4 | Phone Back closes it |
| Notifications | Close ✓, no phone Back → both | Covered the menu bar → stops above it | Yes | No | 3 → 4 | Back step; stops above the menu bar; a tab tap closes it |
| Public porch | Main tab | No | Yes | No | 4 → 4 | — |
| Who is on the porch | Own Back ✓ | No | Yes | No | 4 → 4 | — |
| Tour | Main tab | No | Yes | No | 4 → 4 | — |
| Tour doors (Events, Serve, Groups, Pray) | No Back at the top → top-bar Back | No | Yes | Events was a long list of big cards | 2 → 4 | Top-bar Back; `?door=` links open the door again |
| Events | — → Back to the list | No | Yes | One long column of full cards | 2 → 4 | Rebuilt: Upcoming/Past tabs, cards (flyer, date, time, place, going), full event page (big flyer, Open in Maps, I'm going, Add to calendar, Share) |
| Feedback | Cancel ✓, no tap-outside → both | Modal (dims everything, on purpose) | Yes | No | 3 → 4 | Tap outside closes it |
| Offices | Main tab | No | Yes | No | 4 → 4 | — |
| Office page and request chats | Own Back ✓ | No | Yes | Status was a small tag | 3 → 4 | Sent → Confirmed → Answered bar at the top |
| Read | Main tab | No | Yes | Shelf of covers, no sections | 3 → 4 | Sections: Bible, Today's devotional, Church books, My notebook; helpful empty notes |
| Bible | "Library" link only → top-bar Back | Covered both bars → inside the app, optional full screen | Yes | 38 small buttons | 2 → 5 | Rebuilt reader (see CHANGES 40) |
| Today's devotional | "Back to the library" → top-bar Back | Covered both bars → inside the app | Yes | Language tabs for every church | 3 → 4 | Size A−/A+, Share, full screen; language tabs only for a linked devotional |
| My notebook and notes | Own Back → top-bar Back | Covered both bars → inside the app | Yes | Duplicate Bible/Devotional/Notes switch | 3 → 4 | Sits between the bars; full screen button |
| Church books (PDF, typed) | Own Close → top-bar Back too | Covered both bars → inside the app | Yes | No | 3 → 4 | Same as the notebook |
| Chat list | Main tab | No | Yes | Alerts card always shown, long | 3 → 4 | Alerts card small, closable, shown once |
| Chat conversation | Back ✓ | Two headers (app bar + chat bar); typing box could hide behind the keyboard | Yes | Inline menu bar, no Copy, no photos, no ticks | 2 → 5 | Rebuilt (see CHANGES 40) |
| Group (Chat → Groups) | No Back → Back | No | Yes | Only a member list, no conversation | 2 → 4 | Group conversation + Group info page |
| Groups list | No Back → top-bar Back | No | Yes | No | 3 → 4 | Top-bar Back |
| People | No Back → top-bar Back | No | Yes | Video button touched the card edge | 3 → 4 | Back; spacing |
| A person's page | No Back → top-bar Back | No | Yes | No | 3 → 4 | Back |
| Your account | No Back → top-bar Back | No | Yes | No | 3 → 4 | Back |
| My details | No Back → top-bar Back | No | Yes | No | 3 → 4 | Back |
| Invite | No Back → top-bar Back | No | Yes | No | 3 → 4 | Back |
| Help and FAQ | Own Back ✓ | No | Yes | No subtitle | 4 → 4 | "Help" under the church name |
| Start a porch | Own Back ✓ | No | Yes | No | 4 → 4 | Subtitle |
| Find porches, a porch's public page | No Back → top-bar Back | No | Yes | No | 3 → 4 | Back; subtitle |
| Calls | No Back → top-bar Back | No | Yes | No | 3 → 4 | Back |
| Privacy | No Back → Back | No (own page) | Yes | No | 3 → 4 | Back (or Porchbook's start, from a link) |
| Manage (all sections) | No Back → top-bar Back | No | Yes | Tour arrows too small | 3 → 4 | Back; 44 px arrows |
| Platform | No Back → top-bar Back | No | Yes | No | 3 → 4 | Back |
| Log in / sign up | Starting point (nothing to go back to) | No | Yes | No | 4 → 4 | — |
| Forgot password | Only "Cancel" at the end → Back to Log in at the top + phone Back | No | Yes | No | 3 → 4 | Back |
| Join link, waiting screens | Starting point | No | Yes | No | 4 → 4 | — |

The chat typing box, the Back on non-tab screens and the clear menu bar are checked on every two-church test run.
