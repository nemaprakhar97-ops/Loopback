import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms of use · Loopback" };

export default function Terms() {
  return (
    <main className="legal">
      <a className="legal-back" href="/">
        ← Back to Loopback
      </a>
      <h1>Terms of use</h1>
      <p className="legal-note">Last updated 22 December 2026</p>
      <p>
        Loopback is a free, non-commercial community project by Prakhar Nema. By using it you agree
        to these terms.
      </p>

      <h2>Share honestly</h2>
      <ul>
        <li>Only review hiring processes you took part in, or managers you reported to.</li>
        <li>
          Describe what happened, not who someone is. Don&apos;t post insults, threats, personal
          details (phone numbers, addresses, family) or anything you know to be false.
        </li>
        <li>Don&apos;t write several reviews of the same person from different accounts.</li>
        <li>Don&apos;t share confidential information you agreed to keep private.</li>
        <li>
          Use the people suggestions in voice notes only to identify who you dealt with. Don&apos;t
          copy, store in bulk or resell search results.
        </li>
      </ul>

      <h2>Moderation</h2>
      <p>
        Reviews are self-reported, not verified. Anyone can report a review. The moderator may hide
        content that breaks these terms, and may suspend accounts that abuse the site. If you are
        named in a review and believe it is unfair or false, report it with the Report button or use
        the Feedback button, and it will be reviewed.
      </p>

      <h2>Your content</h2>
      <p>
        You keep ownership of what you write. By sharing a review you let Loopback display it,
        without your name, and use it in anonymous company-level scores. You can edit or delete it
        at any time.
      </p>

      <h2>No guarantees</h2>
      <p>
        Loopback is provided as is, without warranties. Reviews reflect individual experiences and
        aren&apos;t statements of fact by Loopback. Use your own judgement before making career
        decisions. The service may change or stop at any time.
      </p>

      <h2>Privacy</h2>
      <p>
        See the <a href="/privacy">privacy policy</a> for what we collect and how to delete your
        data.
      </p>
    </main>
  );
}
