# Loopback: instructions for Claude

Loopback is Prakhar Nema's independent, non-commercial project for job seekers in India. Positioning: **"Know who's worth your time before you invest it."** The tracker gives people a reason to join, community reviews give them a reason to return, and individual accountability is the identity.

## Product rules

- Three review levels: **Company** (hiring experience, responsiveness, efficiency), **Recruiter and HR agency** (communication, ghosting, feedback, accountability), **Interviewer and reporting manager** (conduct, leadership, culture, mentorship).
- When an agency's recruiter was the HR contact, their rating belongs to them and the agency only. The company's own HR is rated separately, if at all, and only that feeds the company score.
- Company-level aggregates may be public. Launch phase (Prakhar, 2026-12-27): every shared review of a named person is public from the first one. Later this goes back to at least **5** independent reviews (`NAMED_MIN` in `lib/levels.ts`).
- Give value before asking: tracker, ghosting detection, follow-up reminders, portal analytics and company insights work with zero contributions.
- Shared reviews are ratings only (Prakhar, 2026-12-27). What a candidate writes stays in their private notes; it can be turned into suggested ratings on fixed questions, which they check, preview and approve. The server never stores or sends written text with a shared review. Ratings are open to everyone. Direct-report manager reviews still need one genuine contribution, and their written example is only for its author and the moderator.
- No sale of individual review data. Loopback must not become another Glassdoor.
- Manager leadership reviews require a self-declared direct report. Candidates may rate interview conduct only; the Managers page shows those ratings in a separate section, labelled as rated by candidates.
- Private by default; explicit preview and consent before anything is shared. Private notes, timelines, dates, time logs and account identifiers never appear in shared reviews.
- Company response times (ATS rejection and HR communication, kept as two separate numbers) use only company, role and day counts, and count automatically from every tracker once its owner has been shown the notice, until they turn it off (Prakhar, 2026-12-27; the one exception to "consent before sharing"). A figure from one candidate is rounded on the server. They are company-level: never attach them to a named person.
- Fictional examples stay clearly labelled and separate. Never add fabricated reviews to production.
- Don't present review volume, text similarity or an email address as proof of employment or independence.

## Engineering rules

- Identity comes only from `lib/auth.ts` sessions. Never trust request headers as identity.
- Migrations in `drizzle/` are append-only. Never edit or delete an applied migration.
- Run `npm run format:check`, `npm run typecheck`, `npm test` and `npm run build` before proposing a change.
- When changing features, test anonymous, signed-in non-contributor, contributor and moderator access at the API boundary in `scripts/check-backend.mjs`.
- Check narrow screens (320–390 px) for UI changes.
- Use pull requests for significant changes. Ask Prakhar before production deploys, destructive database operations or anything that costs money.
- Keep `docs/decisions.md`, `CHANGELOG.md` and `docs/monetisation.md` current: record every decision and change discussed with Prakhar in the same pull request or a follow-up.
- Report clearly what changed, what ran, what was only simulated and what is unresolved.
