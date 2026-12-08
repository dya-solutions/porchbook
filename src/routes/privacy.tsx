import { Link, createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
});

/**
 * "Ready for real members" (item 6): the privacy page in plain English, matching how Porchbook works
 * now. Anything marked with <Check> is something JT should confirm before launch (the "Before inviting
 * real members" checklist in DEPLOY.md says to remove the marks once checked).
 */
function Check({ children }: { children: ReactNode }) {
  return (
    <span style={{ background: "#fff3b0", color: "#3d3200", borderRadius: 4, padding: "0 4px", fontSize: "0.9em" }}>
      [JT, please check: {children}]
    </span>
  );
}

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
    <main className="mx-auto min-h-dvh max-w-2xl px-5 py-12">
      <Link to="/" search={{ room: "all" }} className="font-display text-2xl text-ink">
        Porchbook
      </Link>
      <h1 className="mt-8 font-display text-4xl text-ink">Privacy</h1>
      <p className="mt-2 text-sm text-muted">
        Last changed: 2 December 2026. <Check>the date, once you've read this page</Check>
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
            <li>What you <strong>post, comment, react to, follow and send</strong> in Porchbook, and photos or files you upload.</li>
          </ul>
          <p>From church members, as well:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>Your <strong>full name, phone number and city</strong>, which your church asks for when you join.</li>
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
              On a <strong>call</strong> (only with people in your own church), the phones on the call connect to each other. Porchbook
              only passes on the messages that set the call up, and keeps a short call history: who called whom, when, and for how long.
              It never records voices or video. When a phone's network blocks a direct connection, the call passes through Cloudflare's
              relay (Cloudflare Realtime TURN). The call stays encrypted, so Cloudflare can't hear or see it; it only handles the
              phones' internet addresses and the call times needed to pass it on.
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
            <li><strong>Public porch posts:</strong> anyone, including people without an account.</li>
            <li>
              <strong>The people who run Porchbook</strong> can reach the database to keep it working and safe, and only look at it for that.
              <Check>who that is (you only?), and say how members can contact you</Check>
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
          <p>
            Porchbook runs on Vercel, in Frankfurt, Germany. The database is at Neon, and photos and uploads are in Vercel's private file
            storage in Frankfurt. Email codes are sent through Brevo. Calls that need a relay pass through Cloudflare. These companies keep the information for us and may not use it for
            anything else. <Check>Neon's region (shown in the Neon console), and whether you want to name these companies</Check>
          </p>
        </Section>

        <Section title="How long we keep it">
          <ul className="list-disc space-y-2 pl-5">
            <li>Your account and details: until you delete your account, or your church removes you.</li>
            <li>When you leave a church, the details you gave it (full name, phone, city) and your Serve form are deleted straight away.</li>
            <li>Email codes stop working after 15 minutes. Device notes for the email limits are deleted after a day.</li>
            <li>
              Backups of the database are kept for a short time so we can recover from a mistake, then replaced.
              <Check>how long Neon keeps history on your plan (the free plan keeps a few hours to a day), and any named backups you keep</Check>
            </li>
          </ul>
        </Section>

        <Section title="How to delete it">
          <p>
            Go to <strong>Your account → My details → Delete my account</strong>. That deletes your email, username, profile picture, the
            details you gave your church, your Serve form, your follows and reactions, and any admin role, and signs you out everywhere.
            What you posted, commented or sent in your church's porch stays there, shown as "A former member", so conversations still make
            sense to others. If you want something you wrote removed too, delete it first (or ask your church's admins).
          </p>
          <p>
            You can also leave your church at any time (<strong>My details → Leave this church</strong>), which deletes the details you gave it.
          </p>
          <p>
            Questions about your information: <Check>add a contact email for privacy questions</Check>
          </p>
        </Section>

        <Section title="Children">
          <p>
            Porchbook is meant for people aged 13 and over. <Check>the minimum age you want, and what your churches do for younger members</Check>
          </p>
        </Section>

        <p className="text-sm text-muted">
          Credits: the plant in the porch guy's room is by Darmstadt Graphics Group, from the Khronos glTF sample models, used under{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/" className="underline">
            CC BY 4.0
          </a>
          . The flower vase is public domain (CC0).
        </p>
      </div>
    </main>
  );
}
