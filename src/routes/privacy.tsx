import { Link, createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
});

/**
 * "Ready for real members" (item 6): the privacy page in plain English, matching how Porchbook works
 * now. JT confirmed every answer on 9 December 2026 (DEPLOY.md checklist, step 3).
 */
const PRIVACY_EMAIL = "privacy@porchbook.app";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-2xl text-ink">{title}</h2>
      {children}
    </section>
  );
}

function PrivacyPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-2xl px-5 pb-12 pt-[calc(1rem+env(safe-area-inset-top))]">
      {/* 10 Dec 2026 (UX rules): Back to where you came from (or Porchbook's start when opened from a link). */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Back"
          className="grid size-11 place-items-center rounded-full text-ink"
          onClick={() => {
            const at = (window.history.state as { __TSR_index?: number } | null)?.__TSR_index ?? 0;
            if (at > 0) window.history.back();
            else window.location.assign("/");
          }}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <Link to="/" search={{ room: "all" }} className="font-display text-2xl text-ink">
          Porchbook
        </Link>
      </div>
      <h1 className="mt-8 font-display text-4xl text-ink">Privacy</h1>
      <p className="mt-2 text-sm text-muted">
        Last changed: 9 December 2026.
      </p>
      <div className="mt-6 space-y-8 text-ink">
        <p>
          Porchbook is a home for churches and ministries. Each church has its own private porch for its members, and churches and
          ministries can also post on the public porch. We don't sell your information, and there are no ads.
        </p>

        <Section title="What we collect">
          <p>From everyone with an account:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li><strong>Your email address</strong>, to sign you in, to confirm it's yours, and to send you a code if you forget your password.</li>
            <li><strong>Your username</strong>, the name shown on the public porch.</li>
            <li><strong>Your password</strong>, kept only in a scrambled form (a "hash") that can't be turned back into the password.</li>
            <li>A <strong>profile picture</strong>, if you add one.</li>
            <li>What you <strong>post, react to, follow and send</strong> in Porchbook, and photos or files you upload.</li>
          </ul>
          <p>From church members, as well:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              Your <strong>full name, phone number and city</strong>, which your church asks for when you join. Phone numbers are saved
              with their country code (for example +256 700 000 103), so your church can call or WhatsApp you.
            </li>
            <li>A <strong>Serve form</strong>, if you fill one in to serve in a department.</li>
          </ul>
          <p>And while you use Porchbook:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>Whether you're <strong>online</strong> right now (unless you choose to hide it).</li>
            <li>
              The <strong>internet address</strong> of your phone or computer when you sign up or ask for an email code, so one device can't
              send hundreds of emails. We delete these notes after a day.
            </li>
            <li>If you turn on <strong>alerts</strong>, an address your phone gives us so we can send them. Alerts say that something arrived, not what it says.</li>
            <li>
              <strong>Calls</strong> (voice or video) are only between people in the same church. The phones on the call connect to each
              other; Porchbook only passes on the messages that set the call up. Calls are <strong>never recorded</strong>, and nobody at
              Porchbook can hear or see them. When a phone's network blocks a direct connection, the call is relayed through Cloudflare.
              The call stays encrypted, so Cloudflare can't hear or see it either; it only handles the phones' internet addresses and the
              times needed to pass it on.
            </li>
            <li>
              Your <strong>call history</strong>: who you called or who called you, when, whether it was answered, and for how long. Each
              person sees only their own last calls, on the Calls page.
            </li>
          </ul>
          <p>From churches and ministries:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              The church's or ministry's <strong>public page</strong>: its name, country, description and a <strong>photo</strong>, if its
              admins add one. These are public, so anyone can see them in Find porches.
            </li>
          </ul>
        </Section>

        <Section title="Who sees it">
          <ul className="list-disc space-y-2 pl-5">
            <li><strong>Your email address:</strong> only you. It's never shown to other members.</li>
            <li><strong>Your username:</strong> anyone on Porchbook, next to what you do on the public porch. You can choose to hide which church you belong to there.</li>
            <li>
              <strong>Your full name, phone and city:</strong> you, your church's Lead and Membership admins, and the head of a church office
              you've written to. Members of other churches never see them.
            </li>
            <li><strong>Inside your church's porch:</strong> the other members of your church see your full name and what you post there. Other churches can't see your church's porch at all.</li>
            <li><strong>Private messages:</strong> only the people in that conversation.</li>
            <li><strong>Public porch posts</strong> and a church's or ministry's public page and photo: anyone, including people without an account.</li>
            <li><strong>Your call history:</strong> only you (the person you called sees the same call in their own history).</li>
            <li>
              <strong>Who runs Porchbook:</strong> JT (John Traver Ssali), who runs Porchbook. Only he can reach the database, and only to
              keep it working and safe. You can write to him at <a href={`mailto:${PRIVACY_EMAIL}`} className="underline">{PRIVACY_EMAIL}</a>.
            </li>
          </ul>
          <p>
            The database itself is locked so that one church's private information can't be handed to another church, even by a mistake in
            the app's code.
          </p>
        </Section>

        <Section title="Why we keep it">
          <ul className="list-disc space-y-2 pl-5">
            <li>To run your account and sign you in safely.</li>
            <li>So your church knows who its members are and how to reach them.</li>
            <li>To show what you share to the people you shared it with.</li>
            <li>To stop misuse, such as someone sending floods of emails or trying to see another church's information.</li>
          </ul>
        </Section>

        <Section title="Where it's kept">
          <p>Porchbook uses four companies to run. They keep or pass on the information for us and may not use it for anything else:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li><strong>Vercel</strong>: runs the site and keeps photos and uploads in its private file storage, in Frankfurt, Germany.</li>
            <li><strong>Neon</strong>: the database, in Frankfurt, Germany (Amazon Web Services, eu-central-1).</li>
            <li><strong>Brevo</strong>: sends the email codes.</li>
            <li><strong>Cloudflare</strong>: relays calls when a direct connection isn't possible, without recording or hearing them.</li>
          </ul>
        </Section>

        <Section title="How long we keep it">
          <ul className="list-disc space-y-2 pl-5">
            <li>Your account and details: until you delete your account, or your church removes you.</li>
            <li>When you leave a church, the details you gave it (full name, phone, city) and your Serve form are deleted straight away.</li>
            <li>Email codes stop working after 15 minutes. Device notes for the email limits are deleted after a day.</li>
            <li>Your call history: while your account exists. After you delete it, the other person's history shows "A former member".</li>
            <li>
              The database keeps its own history for <strong>6 hours</strong>, so a mistake can be undone; older history is replaced. Before
              a big change to Porchbook we also make a <strong>named backup</strong> (a full copy of the database at that moment). These are
              kept only until the change has settled, then deleted.
            </li>
          </ul>
        </Section>

        <Section title="How to delete it">
          <p>
            Go to <strong>Your account → My details → Delete my account</strong>. That deletes your email, username, profile picture, the
            details you gave your church, your Serve form, your follows and reactions, and any admin role, and signs you out everywhere.
            What you posted or sent in your church's porch stays there, shown as "A former member", so conversations still make
            sense to others. If you want something you wrote removed too, delete it first (or ask your church's admins).
          </p>
          <p>
            You can also leave your church at any time (<strong>My details → Leave this church</strong>), which deletes the details you gave it.
          </p>
          <p>
            Questions about your information, or want something removed: write to{" "}
            <a href={`mailto:${PRIVACY_EMAIL}`} className="underline">{PRIVACY_EMAIL}</a>.
          </p>
        </Section>

        <Section title="Children">
          <p>
            Porchbook is for people aged 13 and over. Younger children take part through a parent's account.
          </p>
        </Section>

      </div>
    </main>
  );
}
