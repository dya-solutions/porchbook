/**
 * Switches for features that are off (BUILD-BRIEF.md, section 4).
 *
 * 13 Dec 2026 (stabilisation): the on-hold features' old code (radio, PorchGuy, PorchWay, Clinic,
 * devotional voice, translation, old group calls) and everything switched off in the audits was removed
 * for good. What each did is written down in ON-HOLD.md; they'll be built fresh when they come back.
 * Only these switches remain.
 */
export const ON_HOLD = {
  /** The Message (MSG) and Amplified Classic (AMPC) Bibles (uploaded versions and "Read in…" links), until JT confirms permission (decision 5). */
  permissionBibles: true,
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
   * 12 Dec 2026 (JT, Part B, OFFICES.md): the old office functions, replaced by one clear office
   * experience (office-desk.ts): the old office page with its rooms, "Accountability" and "Official"
   * (office-holder messages), closed doors, office announcements on My porch, the office book
   * shelves with saved head-of-office copies, the H.O.O reports board and the hard-coded weekly
   * programme. Their saved data is kept in the database; switch this to false to bring them back.
   */
  oldOffices: true,
} as const;

export type OnHoldFeature = keyof typeof ON_HOLD;

/** True when the feature is switched on (not on hold). */
export function shown(feature: OnHoldFeature): boolean {
  return !ON_HOLD[feature];
}

/** What an old office function answers while it's switched off (oldOffices). */
export const OLD_OFFICES_OFF = "This part of Offices has moved. Open Offices again.";
