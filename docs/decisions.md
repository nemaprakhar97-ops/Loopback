# Product decisions log

Every product, privacy, hosting and business decision, newest first. Dates are India time. Add an entry whenever a decision is made or changed, and say what it replaces. Code changes are listed in [CHANGELOG.md](../CHANGELOG.md); money ideas in [monetisation.md](monetisation.md).

## 2026-12-18

- **The tracker is organised by company, with a timeline scale** (PR 17). Prakhar found one company's entries cluttered: five HSBC confirmations piled into one entry. Each application confirmation is now its own application unless it names the same role. The default view groups applications by company (and, in a second view, by HR agency) and shows for each one the days from applying to the first reply, and whether that reply was automated or from a person. Replaces the flat table as the default; table and board remain.
- **Email import notes who sent each email.** Loopback marks each imported email as sent by a system or by a person, and keeps the person's display name to fill the HR contact. Private to the user like the rest of the tracker; the privacy policy says so.
- **Applications sent by the user's own email (CV attached) are not imported yet.** Gmail filters only act on incoming mail, so this needs its own flow. Open for discussion.

## 2026-12-17

- **Forward-all mail is dropped, not stored** (PR 16). Prakhar turned on Gmail's "Forward a copy of incoming mail", which sends every email. The Worker already stored nothing from emails it could not read as job emails; the reader is now stricter, so common words ("unfortunately", "assignment", "offer", "next round") only count with job context or from a hiring system. Loopback keeps only a daily count of ignored emails per address; 15 or more in a day shows the user a warning to turn forward-all off. Setup warns to keep "Disable forwarding" selected. Already-stored items can't be purged from here without production database access, so users clear them with ✕ or the new "Clear all".
- **Loopback's address is `loopbackjobs.com`** (PR 13, live since 2026-12-17). The domain bought for email import also becomes the website address, replacing `loopback.nemaprakhar97.workers.dev`, which now redirects there. Google sign-in needs the new address added first. After go-live, the Google consent screen's links move to the new address and its branding is verified through Search Console, which workers.dev could never pass. Steps in [custom-domain.md](custom-domain.md).
- **Top menu uses two dropdowns** (PR 12, live since 2026-12-17). Prakhar found the labels "Before joining · HR & interviewers" and "After joining · Managers" awkward. They are now short menu buttons that open a list: Before joining has Recruiter & interviewer reviews, Share an interview and Interview prep; After joining has Manager reviews and Review a manager. Interview prep moved from the top bar into Before joining. Tracker and Analytics stay as plain links.
- **Automatic import of recruitment emails: forwarding, not mailbox access** (PRs 10, 11, 14). Gmail's read scopes are restricted and need a paid yearly security audit ($675 to $3,000), and their consent screen says "read all your email". Instead, each user forwards only job emails to a private Loopback address at `loopbackjobs.com` (bought by Prakhar, about ₹900 a year). Loopback keeps only company, role, portal, outcome and date, never the email, and nothing reaches the tracker until the user checks it. Past emails come in by forwarding them as attachments. A "Send to Loopback" button exists for Outlook; the Gmail one needs Google's free review. Import timings stay private: using them in public recruiter stats needs a separate opt-in and a decision. Replaces "read only on refresh": emails now arrive as they come, but Loopback never has access to the mailbox. Details: `docs/email-import.md`, options: `docs/gmail-import-options.md`.
- **Signed-out visitors see ratings plus one review; sign-up unlocks the rest** (PR 8). Like Glassdoor and AmbitionBox: anyone sees stars, meters, basic facts and the newest review on each profile. Other written reviews are blurred until sign-up, and the server does not send their text. Signing up is enough; a contribution is no longer needed for recruiter, agency and company reviews. Manager reviews keep the contribution gate. Replaces the 2026-12-16 rule that one contribution unlocks detailed reviews.
- **Recruiter reviews are organised by Individual and HR agency** (PR 8). Each recruiter or agency shows a "% positive" score and four thumbs-up / thumbs-down meters: replies on time, tells you the outcome, shares feedback, feedback is useful. Clicking a name opens every candidate review. Fictional examples remain only while there are no real reviews, and stay labelled.
- **Sign-up pop-up for signed-out visitors** (PR 7). It opens on the first visit, comes back every 2 minutes on every page until the visitor signs up, and can always be closed. A "Sign up free" button stays on every page.
- **Selling HR responsiveness data to companies recruiting HRs: parked for discussion.** Not decided. Tracked in [monetisation.md](monetisation.md).
- **Prakhar's observations come first.** Claude holds its own suggestions until Prakhar asks for them.
- **Repo docs stay current.** Every decision and change discussed is recorded in this repository, including a list of money-making ideas.
- **Old ChatGPT Sites app retired.** Its database held no content (only 19 anonymous page-view rows from 14 to 16 December), so nothing was migrated. The old chatgpt.site address now redirects to Loopback on Cloudflare, and its database was wiped. The plan used is in [data-migration.md](data-migration.md).
- **Portfolio is a case study, code stays private.** The public `Experiments` repository was recreated with a case study only, published on GitHub Pages. Loopback's source stays in this private repository.
- **Google sign-in is public.** The Google OAuth app was published, so anyone with a Google account can sign in. Privacy policy and terms pages, with self-serve account deletion, were added for this (PR 6).
- **Live on Cloudflare.** First production deploy at `loopback.nemaprakhar97.workers.dev`. Deploys run only from the manual "Deploy to Cloudflare" workflow and need Prakhar's approval.

## 2026-12-16

- **Positioning:** "Know who's worth your time before you invest it."
- **Hosting:** Cloudflare Workers and D1 on Prakhar's personal account, free tier, with Loopback's own Google sign-in, database and CI (PR 1). The old site stayed live until Prakhar approved the move.
- **Code:** a new private GitHub repository, `nemaprakhar97-ops/Loopback`.
- **Three review levels:** company (hiring experience, responsiveness, efficiency); recruiter and HR agency (communication, ghosting, feedback, accountability); interviewer and reporting manager (conduct, leadership, culture, mentorship) (PR 3).
- **Named people need 5 reviews.** Company scores can be public. A named individual's ratings are public only after at least 5 credible, independent reviews. Provisional threshold.
- **Manager leadership reviews** need a self-declared direct report. Candidates rate interview conduct only.
- **Value first.** Tracker, ghosting detection, follow-up reminders, portal analytics and company insights work for free with no contribution. (Review access changed on 2026-12-17, above.)
- **Privacy by default.** Explicit preview and consent before anything is shared. Private notes, timelines, dates, time logs and account identifiers never appear in shared reviews.
- **No sale of individual review data.** Loopback must not become another Glassdoor.
- **Existing data is treated as real.** Audit, separate genuine from demo data, and back up before any change.
- **Goals:** usefulness, credibility, adoption, and a portfolio piece.
