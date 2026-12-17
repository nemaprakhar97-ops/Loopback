# Loopback

**Know who's worth your time before you invest it.**

Loopback helps job seekers in India track every hiring process in one place, spot when a recruiter has gone silent, and learn from other candidates' experiences of companies, recruiters, interviewers and managers. It is an independent, non-commercial community project by Prakhar Nema.

## What it does

- **Private tracker**: applications, rounds, interviewers, time invested, follow-up dates, CSV import/export.
- **Personal analytics**: time per company and which job portal converts best.
- **Email import**: forward recruitment emails to a private address and Loopback reads application confirmations, interview invites, rejections and offers into the tracker, after you review them.
- **Community reviews**: recruiter and HR agency communication, interviewer conduct, and direct-report manager reviews. Reviews are self-reported, previewed before publishing, and anonymous to readers.
- **Moderation and founder dashboard** for configured moderator accounts.

Example data in the app is fictional and always labelled as such.

## Stack

React 19 and TypeScript on [vinext](https://github.com/cloudflare/vinext) (Next.js App Router on Vite), deployed as a Cloudflare Worker with a Cloudflare D1 (SQLite) database. Sign-in is Google OpenID Connect implemented in `lib/auth.ts`, with sessions stored as hashed tokens in D1.

## Run it locally

Requires Node 22.13 or newer (Node 24 recommended).

```sh
npm ci
cp .dev.vars.example .dev.vars      # enables a localhost-only dev sign-in
npm run db:migrate:local            # applies drizzle/*.sql to a local D1
npm run build && npm run preview    # serves the built Worker on http://localhost:8787
```

Click **Sign in**: on localhost with `DEV_LOGIN=1` you are signed in as `dev@loopback.local` without Google. That shortcut is refused on any other host.

## Checks

```sh
npm run format:check
npm run typecheck
npm test            # validation tests + 246 backend assertions against in-memory SQLite
npm run test:load   # optional local load benchmark
npm run build
```

CI runs all of these on every pull request.

## Deploying

Deploys are manual and gated. In GitHub: **Actions → Deploy to Cloudflare → Run workflow**, then approve the `production` environment. The workflow tests, builds, finds or creates the `loopback` D1 database, prints a D1 Time Travel restore point, applies new migrations, deploys and sets runtime secrets.

Repository secrets it needs: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `MODERATOR_EMAILS` (comma-separated), and optionally `INBOUND_DOMAIN` (the domain that receives forwarded recruitment emails; see [docs/email-import.md](docs/email-import.md)).

Loopback is served at `loopbackjobs.com` (a Cloudflare Custom Domain set in `wrangler.jsonc`). The old `loopback.nemaprakhar97.workers.dev` address and `www` redirect there. The Cloudflare token needs **Zone → Workers Routes → Edit** and **Zone → DNS → Edit** on that domain, and Google sign-in needs `https://loopbackjobs.com/auth/callback` as a redirect URI. Details: [docs/custom-domain.md](docs/custom-domain.md).

## Data and privacy rules

- Private journal fields (notes, timeline, dates, time logs) never appear in shared reviews.
- Identity comes only from Loopback's own session cookie. Request headers are never trusted as identity.
- Schema changes are append-only files in `drizzle/`. Never edit an applied migration.
- Never add fabricated reviews to production. Tests use synthetic data only.

## Project docs

- [docs/decisions.md](docs/decisions.md): every product, privacy, hosting and business decision.
- [CHANGELOG.md](CHANGELOG.md): what changed, by pull request.
- [docs/monetisation.md](docs/monetisation.md): possible ways to make money, for discussion.
- [docs/data-migration.md](docs/data-migration.md): the completed move from ChatGPT Sites.

## History

Versions 1 to 8 were built with ChatGPT and hosted on ChatGPT Sites. Their commits are preserved at the start of this repository's history.
