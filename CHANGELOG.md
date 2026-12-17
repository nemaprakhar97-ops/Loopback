# Changelog

Changes to Loopback by pull request, newest first. Dates are India time. Why each change was made is in [docs/decisions.md](docs/decisions.md).

## In review

- **PR 8:** Recruiter reviews redesigned: Individual / HR agency switch, "% positive" scorecards with four meters, a detail page per recruiter or agency. Signed-out visitors see ratings and one review; signing in unlocks the rest.
- **PR 12:** Top menu simplified. "Before joining" and "After joining" are now dropdowns (recruiter and interviewer reviews, share an interview, interview prep; manager reviews, review a manager). Tracker and Analytics stay as plain links. One shared menu for every page.

## 2026-12-17

- **PR 9:** This changelog, the product decisions log and the money ideas list.
- **PR 7:** Closable sign-up pop-up for signed-out visitors, every 2 minutes on every page, plus a fixed "Sign up free" button and sign-up funnel events on the founder dashboard.
- **Deployed** to `loopback.nemaprakhar97.workers.dev` (first production deploy). Old chatgpt.site address now redirects here.
- **PR 6:** Privacy policy, terms of use, and self-serve account deletion.
- **PR 5:** GitHub Actions updated to v7 (Node 24 runtime).
- **PR 4:** "Did they reply?" check-in when a promised update date passes; the answer records ghosting.
- **PR 3:** Three review levels, public company scores, and a 5-review floor before a named person is shown.
- **PR 2:** Ghosting recorded as its own stage; interview counts no longer inflated.
- **PR 1:** Loopback moved to Cloudflare Workers and D1 with its own Google sign-in, CI and a gated deploy workflow. Data backup and migration plan added.

## Before 2026-12-16

- Versions 1 to 8 were built with ChatGPT and hosted on ChatGPT Sites. Their commits are at the start of this repository's history.
