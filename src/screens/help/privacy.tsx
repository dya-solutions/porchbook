// R9 (22 Dec 2026): the privacy page, in plain English, matching how Porchbook works. JT confirmed every
// answer on 9 December 2026 (DEPLOY.md checklist, step 3). The words are unchanged; only the page around
// them is new (screens/help/, porch.css section 12).
import type { ReactNode } from "react";
import { HelpPage } from "./help-page";

const PRIVACY_EMAIL = "privacy@porchbook.app";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="hp-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function PrivacyPage() {
  return (
    <HelpPage title="Privacy">
      <p className="hp-quiet">Last changed: 23 December 2026.</p>
    <div className="hp-words">
      <p>
        Porchbook is a home for churches and ministries. Each church has its own private porch for its members, and churches and
        ministries can also post on the public porch. We don't sell your information, and there are no ads.
      </p>

      <Section title="What we collect">
        <p>From everyone with an account:</p>
        <ul className="hp-list">
          <li><strong>Your email address</strong>, to sign you in, to confirm it's yours, and to send you a code if you forget your password.</li>
          <li><strong>Your username</strong>, the name shown on the public porch.</li>
          <li><strong>Your password</strong>, kept only in a scrambled form (a "hash") that can't be turned back into the password.</li>
          <li>A <strong>profile picture</strong>, if you add one.</li>
          <li>What you <strong>post, react to, follow and send</strong> in Porchbook, and photos or files you upload.</li>
        </ul>
        <p>From church members, as well:</p>
        <ul className="hp-list">
          <li>
            Your <strong>full name, phone number and city</strong>, which your church asks for when you join. Phone numbers are saved
            with their country code (for example +256 700 000 103), so your church can call or WhatsApp you.
          </li>
          <li>A <strong>Serve form</strong>, if you fill one in to serve in a department.</li>
        </ul>
        <p>And while you use Porchbook:</p>
        <ul className="hp-list">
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
        <ul className="hp-list">
          <li>
            The church's or ministry's <strong>public page</strong>: its name, country, description and a <strong>photo</strong>, if its
            admins add one. These are public, so anyone can see them in Find porches.
          </li>
        </ul>
      </Section>

      <Section title="Who sees it">
        <ul className="hp-list">
          <li><strong>Your email address:</strong> only you. It's never shown to other members.</li>
          <li><strong>Your username:</strong> anyone on Porchbook, next to what you do on the public porch. You can choose to hide which church you belong to there.</li>
          <li>
            <strong>Your full name, phone and city:</strong> you, your church's Lead and Membership admins, and the head of a church office
            you've written to. Members of other churches never see them.
          </li>
          <li><strong>Inside your church's porch:</strong> the other members of your church see your full name and what you post there. Other churches can't see your church's porch at all.</li>
          <li><strong>Private messages:</strong> only the people in that conversation.</li>
          <li><strong>Public porch posts</strong> and a church's or ministry's public page and photo: anyone, including people without an account.</li>
          <li>
            <strong>Your comments on the public porch:</strong> anyone on Porchbook who opens that post, with your username and your church (unless you hide your
            church). You can delete your own comments at any time, and anyone can report a comment to the porch's admins and Porchbook.
          </li>
          <li>
            <strong>Porch Market:</strong> if your church switches it on, what you post there (with your full name, photo and when you joined)
            is seen only by your own church&apos;s members. Other churches, including your branches or main church, never see it. Photos open
            only for your church&apos;s members. A problem you report goes only to the office your church chose for the Market.
          </li>
          <li><strong>Your call history:</strong> only you (the person you called sees the same call in their own history).</li>
          <li>
            <strong>Connections</strong> (members of other churches): only for approved members of a church who are 18 or over. Your
            connections see your username and church, and your full name only if you choose to share it; never your phone or city, and never
            anything inside your church (its posts, offices, members, groups or Market). Your messages with a connection are seen only by the
            two of you. You choose who can send you requests (Your account → Privacy). To keep Connections for adults we ask your date of
            birth once; nobody sees it. If you leave your church, your connections pause until you join a church again. You can block anyone:
            it ends the connection and stops all contact. A report about someone goes only to Porchbook&apos;s owners, who see the reason you
            give, never your messages.
          </li>
          <li>
            <strong>Who runs Porchbook:</strong> JT (John Traver Ssali), who runs Porchbook. Only he can reach the database, and only to
            keep it working and safe. You can write to him at <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>.
          </li>
        </ul>
        <p>
          The database itself is locked so that one church's private information can't be handed to another church, even by a mistake in
          the app's code.
        </p>
      </Section>

      <Section title="Why we keep it">
        <ul className="hp-list">
          <li>To run your account and sign you in safely.</li>
          <li>So your church knows who its members are and how to reach them.</li>
          <li>To show what you share to the people you shared it with.</li>
          <li>To stop misuse, such as someone sending floods of emails or trying to see another church's information.</li>
          <li>
            To count how Porchbook is used: <strong>numbers only</strong>, per day and per church (for example how many people were active
            or how many posts, messages and calls there were). Never what anyone wrote or said, and no outside analytics companies.
          </li>
        </ul>
      </Section>

      <Section title="Where it's kept">
        <p>Porchbook uses four companies to run. They keep or pass on the information for us and may not use it for anything else:</p>
        <ul className="hp-list">
          <li><strong>Vercel</strong>: runs the site, in Frankfurt, Germany.</li>
          <li><strong>Neon</strong>: the database, in Frankfurt, Germany (Amazon Web Services, eu-central-1).</li>
          <li><strong>Brevo</strong>: sends the email codes.</li>
          <li>
            <strong>Cloudflare</strong>: keeps photos and uploads in its private file storage (Cloudflare R2), which only Porchbook can
            open; and relays calls when a direct connection isn&apos;t possible, without recording or hearing them. Until the move to
            Cloudflare is finished, copies of older photos and uploads are also still kept in Vercel&apos;s private file storage.
          </li>
        </ul>
      </Section>

      <Section title="How long we keep it">
        <ul className="hp-list">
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
          <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>.
        </p>
      </Section>

      <Section title="Children">
        <p>
          Porchbook is for people aged 13 and over. Younger children take part through a parent's account.
        </p>
      </Section>

    </div>
    </HelpPage>
  );
}
