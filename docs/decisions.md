# Product decisions log

Every product, privacy, hosting and business decision, newest first. Dates are India time. Add an entry whenever a decision is made or changed, and say what it replaces. Code changes are listed in [CHANGELOG.md](../CHANGELOG.md); money ideas in [monetisation.md](monetisation.md).

## 2026-12-17

- **Loopback's address is `loopbackjobs.com`** (PR 13, in review). The domain bought for email import also becomes the website address, replacing `loopback.nemaprakhar97.workers.dev`, which now redirects there. Google sign-in needs the new address added first. After go-live, the Google consent screen's links move to the new address and its branding is verified through Search Console, which workers.dev could never pass. Steps in [custom-domain.md](custom-domain.md).
- **Automatic import of recruitment emails: under research.** Copy-pasting every application would hurt adoption. The idea: with explicit consent, Loopback reads only recruitment emails (application confirmations, rejections, interview invites, follow-ups) and fills in the tracker and recruiter timings automatically, for example "Yes Bank, applied on Workday, rejected in 4 days". The consent screen must say that no other email is read or stored. Mail is read only when the user presses refresh, with no standing access to the mailbox. Open questions: Google treats Gmail read access as a restricted scope that needs extra verification; how to recognise recruitment emails reliably; what gets stored. Nothing built yet.
- **Signed-out visitors see ratings plus one review; sign-up unlocks the rest** (PR 8, in review). Like Glassdoor and AmbitionBox: anyone sees stars, meters, basic facts and the newest review on each profile. Other written reviews are blurred until sign-up, and the server does not send their text. Signing up is enough; a contribution is no longer needed for recruiter, agency and company reviews. Manager reviews keep the contribution gate. Replaces the 2026-12-16 rule that one contribution unlocks detailed reviews.
- **Recruiter reviews are organised by Individual and HR agency** (PR 8, in review). Each recruiter or agency shows a "% positive" score and four thumbs-up / thumbs-down meters: replies on time, tells you the outcome, shares feedback, feedback is useful. Clicking a name opens every candidate review. Fictional examples remain only while there are no real reviews, and stay labelled.
- **Sign-up pop-up for signed-out visitors** (PR 7, in review). It opens on the first visit, comes back every 2 minutes on every page until the visitor signs up, and can always be closed. A "Sign up free" button stays on every page.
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
