import type { Metadata } from "next";
import DeleteAccount from "@/components/legal/delete-account";

export const metadata: Metadata = { title: "Privacy policy · Loopback" };

export default function Privacy() {
  return (
    <main className="legal">
      <a className="legal-back" href="/">
        ← Back to Loopback
      </a>
      <h1>Privacy policy</h1>
      <p className="legal-note">Last updated 27 December 2026</p>
      <p>
        Loopback is an independent, non-commercial community project by Prakhar Nema that helps job
        seekers track hiring processes and share their experiences. This page explains what Loopback
        stores and what it does with it.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <b>From Google sign-in:</b> your name, email address and Google account identifier. We
          don&apos;t receive your password, contacts or any other Google data.
        </li>
        <li>
          <b>What you enter:</b> applications, interview rounds, notes, dates and time logs in your
          private tracker, and any reviews or reports you choose to share.
        </li>
        <li>
          <b>Email import (only if you turn it on):</b> you get a private Loopback address and
          create a rule in your own email that forwards recruitment emails to it. Loopback never has
          access to your mailbox. Each forwarded email is read once, in memory, and only these facts
          are kept: the type of email (for example a rejection), company, recruitment agency (if
          any), role, job portal, sender&apos;s domain, subject line, date, whether a person or an
          automated system sent it and, when a person wrote it, their name (so it can show as your
          HR contact). For an application you emailed yourself, the recipient&apos;s name and domain
          are kept instead, and only attachment file names are looked at (to spot a CV), never the
          files. The email itself is not stored. Emails that are not about a job application are
          dropped. Facts you don&apos;t add to your tracker are deleted after 30 days, and turning
          email import off deletes them at once.
        </li>
        <li>
          <b>Voice notes (only if you use them):</b> your recording is sent to Cloudflare&apos;s AI
          service, turned into text and discarded. The text is used to fill in your private entry
          and, if you save it, kept in that entry&apos;s private notes. Neither is used to train AI
          models. To suggest LinkedIn profiles, the name and company of a person you mention may be
          sent to Brave Search, without anything about you. Only the profile you pick is saved, and
          an interviewer&apos;s profile link is never part of a shared review. We also count how
          many voice notes and searches your account uses each day.
        </li>
        <li>
          <b>Rating suggestions (only if you press the button):</b> your account of an interview,
          with the names of the people in it, is sent to Cloudflare&apos;s AI service to suggest
          answers. The suggestion is not stored unless you save it, and your words are not used to
          train AI models.
        </li>
        <li>
          <b>Usage counts:</b> which features are used each day, linked to a random browser ID and a
          one-way hash of your account. We don&apos;t use advertising or third-party tracking. Your
          browser&apos;s Do Not Track or Global Privacy Control setting turns this off.
        </li>
        <li>
          <b>A sign-in cookie</b> that keeps you signed in for up to 30 days.
        </li>
      </ul>

      <h2>Who can see it</h2>
      <ul>
        <li>Your tracker, notes, dates and time logs are private to you.</li>
        <li>
          <b>Company response times (automatic, you can turn it off):</b> your tracker stays
          private, but the time each company took to answer counts in public company averages. For
          each application we use only the company, the role, and the number of days until an
          automatic rejection or until a person first wrote. It starts when your tracker first shows
          you the notice about it. Turn it off there at any time and yours is removed at once. Your
          name, email, dates, notes and recruiter names are never part of it. If you are the only
          candidate for a company, the figure comes from you alone, so we round it and mark it
          &quot;1 candidate&quot;.
        </li>
        <li>
          Ratings are shared only after you preview them and confirm. Others see the company, the
          role, the people you rated and your answers, without your name, your email or anything you
          wrote. What you write stays in your private tracker, except the example in a direct
          report&apos;s manager review, which only the site moderator reads.
        </li>
        <li>
          A recruiter, interviewer or manager you rate is shown publicly with those ratings, from
          the first one. With few ratings, they may work out who gave them. We plan to show a person
          only after several different people have reviewed them, once there are enough reviews.
          Company-level scores and response times are public.
        </li>
        <li>
          The site moderator can see shared reviews, reports and feedback to keep the community
          fair. Loopback keeps a private link between a review and its author so you can edit or
          delete it, and so abuse can be handled.
        </li>
      </ul>

      <h2>What we don&apos;t do</h2>
      <ul>
        <li>We don&apos;t sell, rent or share your data with anyone for money or marketing.</li>
        <li>We don&apos;t show ads.</li>
        <li>
          We don&apos;t read or sign in to your email, LinkedIn, WhatsApp or job portal accounts.
        </li>
      </ul>

      <h2>Where it is stored</h2>
      <p>
        Data is stored on Cloudflare (Workers and D1), which hosts the site. Sign-in is handled by
        Google. Brave Search may look up people you name in a voice note. They act only as service
        providers.
      </p>

      <h2 id="delete">Deleting your data</h2>
      <p>
        You can edit or delete any entry or review inside Loopback at any time. To delete your whole
        account and everything linked to it, use the button below. Backups kept by the hosting
        provider expire within 30 days.
      </p>
      <DeleteAccount />

      <h2>Contact</h2>
      <p>
        Questions or requests: use the Feedback button on any Loopback page. If you&apos;re in
        India, you have rights under the Digital Personal Data Protection Act, 2023, including
        access, correction and erasure, and we&apos;ll honour them.
      </p>
    </main>
  );
}
