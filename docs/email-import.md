# Email import

Status: forwarding and review queue built (PR "Email import"). Send to Loopback buttons for Gmail and Outlook follow in a separate PR. Goes live once the email domain is bought and connected (steps below).

Background and the options considered: [gmail-import-options.md](gmail-import-options.md). Prakhar chose forwarding plus a Send to Loopback button on 2026-12-17.

## How it works

1. A signed-in user opens **My applications → Import recruitment emails → Set up**, reads what Loopback reads and keeps, ticks the consent box and turns it on.
2. Loopback gives them a private address such as `lb-7k3m9q2x4p8w6r@<domain>`. The random part is the only thing that links an email to the user.
3. The user creates a rule in their own email (Gmail filter, Outlook rule, iCloud rule) that forwards only recruitment emails to that address. Step-by-step guides for each provider are in the app. Yahoo, Zoho and Proton free plans cannot auto-forward, so those users forward emails by hand.
4. Cloudflare Email Routing hands each email to the Worker's `email()` handler (`worker/index.ts`). Emails to unknown addresses are rejected.
5. The Worker parses the email in memory (`postal-mime`), and `lib/email-import.ts` decides whether it is about the user's own application and extracts: type (application received, assessment, interview, offer, rejection), company, role, job portal, sender's domain, subject (200 characters) and date. Everything else, including the body, is discarded. Job alerts and personal mail are dropped without a trace.
6. Forwarding confirmations from Gmail, Outlook, Zoho and Proton are recognised and shown to the user in the app, so they can finish setup without access to the Loopback inbox. Links are shown only for those providers' own hosts, and the code is cleared after 48 hours.
7. Extracted facts wait in the user's **Email import** list. The user can correct the company and role, and choose which application to add it to (Loopback suggests a match by company). Only then does it change the tracker: new application, stage change, last contact date, and a timeline entry such as "Rejection · Imported from an email (Workday). 4 days after applying."
8. Imports not reviewed in 30 days are deleted. Turning email import off deletes the address and all waiting imports. Deleting the account deletes both.

## Privacy rules (keep these when changing the feature)

- Loopback never requests mailbox access (no Gmail or Microsoft mail API scopes).
- Never store an email body, attachment, full sender address or recipient list.
- Nothing from an email reaches the tracker without the user pressing **Add to tracker**.
- Nothing from an email is shared or used in public statistics. Using import timings in company or recruiter statistics needs a separate, explicit opt-in and a decision from Prakhar.
- The private key (the address's random part) can only add items to that user's review list. It cannot read, change or delete anything.
- Limits: 200 emails per address per day, 300 waiting imports, 2 MB per email.

## Code

| File                                                     | What it does                                                                                                                                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `lib/email-import.ts`                                    | Pure functions: classify an email, find company, role and portal, recognise forwarding confirmations, apply an import to an application. Gmail search and Outlook phrases live here. |
| `lib/imports.ts`                                         | Server: addresses, review queue, accept and dismiss, and `ingest()` shared by email and the buttons.                                                                                 |
| `worker/index.ts`                                        | Adds the `email()` handler next to the web app.                                                                                                                                      |
| `app/api/imports/*`, `app/api/inbound`                   | API routes. `/api/inbound` is for the Send to Loopback buttons.                                                                                                                      |
| `components/loopback/email-import.tsx`                   | Setup, consent, provider guides and the review list.                                                                                                                                 |
| `drizzle/0015_email_import.sql`                          | `import_addresses` and `email_imports` tables.                                                                                                                                       |
| `lib/email-import.test.mjs`, `scripts/check-backend.mjs` | Tests with synthetic emails, and access checks for anonymous, signed-in, contributor and moderator users.                                                                            |

Local test of the email handler, with `npm run preview` running and `INBOUND_DOMAIN` set in `.dev.vars`:

```sh
curl -X POST "http://localhost:8787/cdn-cgi/handler/email?from=a@example.test&to=<key>@<domain>" --data-binary @email.eml
```

The `.eml` file needs a `Message-ID` header.

## Going live: steps for Prakhar

Cost: one domain, about ₹900 a year for a `.com` (Cloudflare charges the registry price with no markup). Everything else stays on the free plan.

### 1. Buy the domain

1. Open [Cloudflare → Domain Registration → Register Domains](https://dash.cloudflare.com/?to=/:account/domains/register) and sign in.
2. Type a name in the search box, for example `loopbackhq`, `getloopback` or `loopbackjobs`, and press Search. Pick an available `.com`.
3. Click **Purchase**, fill in the contact details (they are kept private by Cloudflare's WHOIS redaction) and pay with a card or PayPal. Turn on **Auto-renew** so the address never lapses, because users' forwarding rules depend on it.
4. Tell Claude the domain name.

### 2. After the email import PR is merged and deployed

1. GitHub: [Repository → Settings → Secrets and variables → Actions](https://github.com/nemaprakhar97-ops/Loopback/settings/secrets/actions) → **New repository secret**. Name `INBOUND_DOMAIN`, value the domain (for example `loopbackhq.com`). Save.
2. Run **Actions → Deploy to Cloudflare → Run workflow** and approve it.
3. Cloudflare: open [Websites](https://dash.cloudflare.com/?to=/:account/home/domains), click the new domain, then in the left menu **Email → Email Routing**. Click **Get started** (or **Enable Email Routing**) and accept **Add records and enable**. Cloudflare adds the mail records itself.
4. Still in Email Routing, open the **Routing rules** tab. Under **Catch-all address**, click **Edit**, set **Action** to **Send to a Worker**, choose **loopback**, click **Save**, then switch the catch-all to **Active**.
5. Tell Claude. Claude will send a test email and check that it appears in the review list.

Optional later: point the domain at the website too, so Loopback is at `https://<domain>` instead of `workers.dev`. That needs a Google sign-in redirect URL update, so do it as its own step.
