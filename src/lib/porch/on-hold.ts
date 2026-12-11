/**
 * Features on hold (BUILD-BRIEF.md, section 4). They are hidden, not deleted: all their code stays.
 * To bring one back, change its `true` to `false` here. Every place that shows the feature checks this list.
 *
 * RULE (BUILD-BRIEF.md decision 8): before switching ANY of these back on, its data must get church tags
 * and it must pass the two-church test (scripts/two-church-test.mjs). Until then it could leak between churches.
 */
export const ON_HOLD = {
  /** Porchbook Radio: the radio door, on-air bar, studio, control room, jingles, nuggets and listening. */
  // Before switching on: church tags + pass the two-church test (decision 8).
  radio: true,
  /** The PorchGuy (AI helper): the header button and his page. */
  // Before switching on: church tags + pass the two-church test (decision 8).
  porchGuy: true,
  /** PorchWay, the driving game (/city). */
  // Before switching on: church tags + pass the two-church test (decision 8).
  porchWay: true,
  /** Group calls of any size, including open porch calls: the Call door on the tour. One-to-one calls stay. */
  // Before switching on: church tags + pass the two-church test (decision 8).
  groupCalls: true,
  /** The Clinic door on the tour (Feedback takes its place again). */
  // Before switching on: church tags + pass the two-church test (decision 8).
  clinic: true,
  /** The devotional read aloud (ElevenLabs, Azure or Google voices) and the AI-credit warning strip. */
  // Before switching on: church tags + pass the two-church test (decision 8).
  devotionVoice: true,
  /** Machine translation of the devotional (Sunbird). Phaneroo's own Runyankore and Luganda still show. */
  // Before switching on: church tags + pass the two-church test (decision 8).
  machineTranslation: true,
  /** The Message (MSG) and Amplified Classic (AMPC) Bibles (uploaded versions and "Read in…" links), until JT confirms permission (decision 5). */
  permissionBibles: true,
  /** The old photo and texture settings (porch photo, header photo, call look, shelf, hide, door) and the old Themes menu (decisions 2 and 3). */
  oldLooks: true,
  /**
   * The six full church themes (Stage 4a), replaced by the Porchbook brand on 21 Nov (brand/BRAND.md):
   * olive frame, one accent colour per church, Light or Dark per member. Kept, switched off.
   */
  churchThemes: true,
  /**
   * One-to-one voice and video calls (7 Dec 2026, audit item A07). Today's calls run on the original
   * creator's call server (porchbook-calls.onrender.com) and Firebase, so they're switched off: no call
   * buttons, no Calls lobby, and no phone connects to that server. They come back in Stage 8 on our own
   * free setup (BUILD-BRIEF.md section 5).
   *
   * Stage 8 (8 Dec 2026): calls now run on Porchbook's own call line (line-server.server.ts) with
   * Cloudflare's relay. They come on only where the setting VITE_CALLS_ON is "1": JT adds it in Vercel
   * together with the Cloudflare relay key. Without it, calls stay off exactly as before.
   */
  calls: (import.meta.env.VITE_CALLS_ON as string | undefined) !== "1",
  /**
   * The Android app parts (7 Dec 2026, audit item A10): the /app page, "Keep Porchbook running", the
   * app-update card and the porch.apk download. That app (app.porch.team) is the original creator's.
   * Hidden until Porchbook has its own app. The apk file was moved out of public/ to kept-files/.
   */
  androidApp: true,
  // ---- Switched off by JT on 7 Dec 2026 after the feature audit (FEATURE-AUDIT.md). Kept, not deleted:
  // after a week with no problems, their code is deleted (with the unused code the audit found). ----
  /** A05: Admin tools → Delete events (one button that wiped every event video, flyer and announcement). */
  deleteAllEvents: true,
  /**
   * 9 Dec 2026: the old, scattered admin entries (in Your account: People waiting to join, Branches,
   * Admins, Porch settings, Admin tools, User's complaints, Edit words; the Admin tools panel on the
   * Porch page; and the old pages /roll, /waiting-to-join, /porch-settings, /porch-admins and
   * /porch-branches, which now open Manage). Everything is in the Manage dashboard instead.
   */
  oldAdminEntries: true,
  /** A06: Reset password on a member's page (the founder setting a member's password). */
  memberPasswordReset: true,
  /** A08: "You appear as" (Online / Do not disturb / Hidden). "Show me on the porch" stays; Do not disturb returns with calls. */
  appearAs: true,
  /** A09: the "Property of [church]" line at the bottom of screens. */
  propertyLine: true,
  /** A11: My Space in Chat (its notes were moved into each person's My notebook). */
  mySpace: true,
  /** R01: Admin tools → Import old Porchbook (members backup). */
  legacyImport: true,
  /** R02: the shelf decoration tools (Covers, Butterflies, Titles, Resize books). */
  shelfDecor: true,
  /** R03: the "Changed to Ministry on 26 November" notice in Porches waiting for approval. */
  ministryNotice: true,
  /** K49/K50 old look: the small "User's complaints" and "Edit words" links under pages (both are in Your account). */
  oldFooterLinks: true,
  /**
   * 8 Dec 2026: Feedback's AI helper sent what members typed to x.ai (Grok's AI service), which we
   * never agreed. Off: every problem report now goes straight to the church.
   */
  aiHelp: true,
  /**
   * 12 Dec 2026: the old My notebook (notebook-page.tsx: fonts, highlighter pens, Strong's study,
   * dictation, import), replaced by the new branded notebook that works fully offline
   * (notebook-view.tsx). Same notes table: every old note opens in the new notebook.
   */
  oldNotebook: true,
  /**
   * 12 Dec 2026 (JT, Part B, OFFICES.md): the old office functions, replaced by one clear office
   * experience (office-desk.ts): the old office page with its rooms, "Accountability" and "Official"
   * (office-holder messages), closed doors, office announcements on My porch, the office book
   * shelves with saved head-of-office copies, the H.O.O reports board and the hard-coded weekly
   * programme. Their saved data is kept in the database; switch this to false to bring them back.
   */
  oldOffices: true,
  /** The Porchbook Manual (its card on My porch and the book). Replaced by the FAQ on 21 Nov (decision 23). */
  manual: true,
} as const;

export type OnHoldFeature = keyof typeof ON_HOLD;

/** True when the feature is switched on (not on hold). */
export function shown(feature: OnHoldFeature): boolean {
  return !ON_HOLD[feature];
}

/** What an old office function answers while it's switched off (oldOffices). */
export const OLD_OFFICES_OFF = "This part of Offices has moved. Open Offices again.";
