# Loopback

A candidate-owned interview journal and community review prototype. Built as an independent passion project by Prakhar Nema.

Loopback helps candidates track hiring processes wherever the conversations happen, then choose whether to share a structured first-hand experience. It does not require a recruiter, agency, or job portal to participate.

## What the prototype does

- Track companies, roles, stages, coordinators, LinkedIn profile URLs, agencies, communication channels, dates, private notes, and a timeline.
- View upcoming and overdue updates, search records, switch views, and import/export CSV.
- Preview an optional community review before publishing. The review contains a deliberate snapshot, rather than exposing private notes or the whole journal.
- Separate communication ratings, feedback usefulness, and hiring outcome.
- Browse recruiter and company experiences; distinguish fictional examples from self-reported contributions.
- Sign in through the hosting platform to save real records to a user-scoped database. Anonymous visitors can explore the example workspace.
- Edit or remove your own contributions and report a review. A configured moderator can inspect reports and hide reported content.

## Important product boundaries

An entered name or LinkedIn URL identifies the intended contact; it is not proof of an interaction. Real reviews are marked **Self-reported**. The app does not scrape LinkedIn, read WhatsApp, sync inboxes, send recruiter messages, or claim to verify silence across channels.

The example workspace uses fictional people and organizations. Its records stay separate from real user records and are not evidence of product traction or real recruiting behavior.

The interview journal is private to the signed-in visitor. A published review can reveal an author's identity through its content even when their name is omitted. The preview asks contributors to check what they are sharing.

## Development

This project uses React, TypeScript, Vinext/Vite, a Cloudflare Worker, and Cloudflare D1. Hosted authentication is supplied by Sites; the app does not implement a second OAuth system.

```sh
npm ci
npm run dev -- --port 5173
```

For local authenticated testing, use the bundled loopback-only sign-in route `/signin-with-chatgpt?return_to=/`. Local identity is simulated by the development plugin, never the production Worker. Copy `.dev.vars.example` to `.dev.vars` for local moderator testing.

Build the app with `npm run build`. Apply schema-only migrations in `drizzle/` to your local D1 database before testing real persistence. Hosted publication applies those same migrations.

## Configuration

`.openai/hosting.json` binds the Site and its `DB` database. `MODERATOR_EMAILS` is a comma-separated runtime secret holding the native-authenticated emails allowed to manage reports. No moderator is created from a signup, and an absent secret grants nobody moderation rights.

Keep `.dev.vars`, `.env` files, `.wrangler` state, credentials, and user data out of source control and shared source archives.

## Portfolio and partner demonstration

The project explores whether a useful personal tracker can produce better community knowledge about hiring communication. A candidate can receive a rejection and still describe a respectful, timely process. The interface separates those concepts deliberately.

A sensible pilot would measure returning tracker users, processes kept up to date, voluntary review completion, contribution diversity, and moderator effort. The project currently makes no claims about adoption, partnerships, or measured impact. It is not affiliated with LinkedIn, Glassdoor, or any job portal.

Before operating a larger community, expand abuse controls, moderation operations, data lifecycle controls, accessibility testing, and scale testing based on actual pilot use.
