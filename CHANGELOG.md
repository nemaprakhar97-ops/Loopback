# Changelog

Changes to Loopback by pull request, newest first. Dates are India time. Why each change was made is in [docs/decisions.md](docs/decisions.md).

## In review

- **PR 21:** Gmail setup starts with a 1-minute step that needs no Gmail settings: open your job emails, select them, **Forward as attachment** to your Loopback address. Loopback shows them as soon as they arrive. Automatic forwarding becomes optional parts 1 to 3, every step can be opened directly, and there is a "Skip automatic setup" link for when Gmail looks different.
- **PR 20:** Email import reads every common hiring status. New statuses: **under review**, **recruiter reached out** (including agencies, with the agency and its client), **interview rescheduled**, **on hold** (hiring freeze, role paused), **withdrawn** (confirmed by the company, or the user's own "I'd like to withdraw" email) and **offer rescinded** (counts as a rejection). Far more wording for acknowledgements, interviews (phone, video, HR, managerial, final and panel rounds; "share your availability"; "shortlisted"), tests (HackerRank, Mettl, TestGorilla, iMocha, SHL…), offers ("offer of appointment", "date of joining") and rejections at every stage ("moved forward with other candidates", "profile does not match", "position filled"…). Replies in a thread are read from the newest message only, and "Re:" is ignored. Words that also appear in ordinary mail count only when the email is clearly about a job and nothing clearer matched; 40 realistic synthetic emails, including job alerts, shop and bank mail, are tested. More hiring systems and job sites (Workable, Jobvite, Oracle, Teamtailor, PeopleStrong, TurboHire, Zwayam, Shine, apna, Internshala…). The Gmail filter covers them; an existing filter must be re-created to use it. The tracker labels rejections **Auto-rejected (ATS)** or **Rejected by a person**, counts them per company, and shows how fast a person first replied.
- **PR 19:** Easier Gmail setup. Step 1 also says how to reach the Forwarding page by hand (⚙ → See all settings → Forwarding and POP/IMAP) and to check the Google account. Step 2 puts the confirmation code first, says where the Verify box is, shows a drawing of it, and keeps Google's link as an alternative. Step 3 explains that "Forward it to" only shows "Add forwarding address" until the address is confirmed, with a button back to step 2.
- **PR 18:** Applications you email yourself are imported. Put your Loopback address in Bcc when you send an application, or forward past sent emails as attachments (a Gmail link finds the ones with a CV). Loopback recognises them by your own address, the wording and a CV file name, keeps the recipient as your HR contact and marks the step "You" on the timeline. Your other sent mail is ignored.
- **PR 17:** The tracker is organised by company. A new **Companies** view (now the default) shows each company once, with every role applied for, the HR contacts and a day-by-day scale per application: applied, first reply, and each step after, marked "Automated" or "Person", with the days in between. An **Agencies** view groups the same way by HR agency. Email import: the waiting list is grouped by company with "Add" per company, "Rename" for a whole company, and "Add all" always visible (it was hidden until the setup steps were ticked off); setup counts as done once job emails arrive. Several application confirmations from one company now become separate applications instead of piling onto one. LinkedIn ("Your application was sent to…"), Indeed and Naukri application emails are recognised. The detail panel drops empty fields and shows the scale.
- **PR 16:** Email import is safe when someone forwards all their mail. Loopback now only accepts emails that are clearly about a job (words like "unfortunately" or "assignment" alone no longer count), keeps nothing from the rest, and shows a warning with the steps to turn forward-all off when it sees many non-job emails in a day. The Gmail setup spells out every click, shows small drawings of each Gmail screen and warns to keep "Disable forwarding" selected. New "Clear all" button for waiting imports.

## 2026-12-17

- **Deployed** to `loopbackjobs.com`. The old `loopback.nemaprakhar97.workers.dev` address and `www` now redirect there (checked: 301 to the same page; Google sign-in accepts the new address).
- **PR 13:** Loopback moves to `loopbackjobs.com`. The old workers.dev address and `www` redirect to the same page there. The add-ins and links point at the new address. Steps in [docs/custom-domain.md](docs/custom-domain.md).
- **PR 12:** Top menu simplified. "Before joining" and "After joining" are now dropdowns (recruiter and interviewer reviews, share an interview, interview prep; manager reviews, review a manager). Tracker and Analytics stay as plain links. One shared menu for every page.
- **PR 14:** Simpler email import setup (step-by-step guide for the user's own email provider), importing past emails by forwarding them as attachments, compact review rows and an "Add all" button.
- **PR 8:** Recruiter reviews redesigned: Individual / HR agency switch, "% positive" scorecards with four meters, a detail page per recruiter or agency. Signed-out visitors see ratings and one review; signing in unlocks the rest.
- **PR 9:** This changelog, the product decisions log and the money ideas list.
- **PR 7:** Closable sign-up pop-up for signed-out visitors, every 2 minutes on every page, plus a fixed "Sign up free" button and sign-up funnel events on the founder dashboard.
- **PR 11:** The email import box shows on the Tracker page even while the example workspace is showing.
- **PR 10:** Email import. Users forward recruitment emails to a private address at `loopbackjobs.com`; Loopback keeps only company, role, portal, outcome and date, and adds them to the tracker after the user checks them. Includes the Outlook "Send to Loopback" add-in and the Gmail add-on code (awaiting Google review). Options research in `docs/gmail-import-options.md`.
- **Bought `loopbackjobs.com`** on Cloudflare Registrar and connected Email Routing to the Loopback Worker.
- **Deployed** to `loopback.nemaprakhar97.workers.dev` (first production deploy). Old chatgpt.site address now redirects here.
- **PR 6:** Privacy policy, terms of use, and self-serve account deletion.
- **PR 5:** GitHub Actions updated to v7 (Node 24 runtime).
- **PR 4:** "Did they reply?" check-in when a promised update date passes; the answer records ghosting.
- **PR 3:** Three review levels, public company scores, and a 5-review floor before a named person is shown.
- **PR 2:** Ghosting recorded as its own stage; interview counts no longer inflated.
- **PR 1:** Loopback moved to Cloudflare Workers and D1 with its own Google sign-in, CI and a gated deploy workflow. Data backup and migration plan added.

## Before 2026-12-16

- Versions 1 to 8 were built with ChatGPT and hosted on ChatGPT Sites. Their commits are at the start of this repository's history.
