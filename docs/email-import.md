# Email import

Status: built in PR 10. Forwarding goes live once the email domain is bought and connected. The Outlook button works as soon as PR 10 is deployed. The Gmail button needs Google Workspace Marketplace review first (steps below).

Background and the options considered: [gmail-import-options.md](gmail-import-options.md). Prakhar chose forwarding plus a Send to Loopback button on 2026-12-17.

## How it works

1. A signed-in user opens **My applications → Import recruitment emails → Set up**, reads what Loopback reads and keeps, ticks the consent box and turns it on.
2. Loopback gives them a private address such as `lb-7k3m9q2x4p8w6r@loopbackjobs.com`. The random part is the only thing that links an email to the user.
3. The user creates a rule in their own email (Gmail filter, Outlook rule, iCloud rule) that forwards only recruitment emails to that address. Step-by-step guides for each provider are in the app. Yahoo, Zoho and Proton free plans cannot auto-forward, so those users forward emails by hand.
4. Cloudflare Email Routing hands each email to the Worker's `email()` handler (`worker/index.ts`). Emails to unknown addresses are rejected.
5. The Worker parses the email in memory (`postal-mime`), and `lib/email-import.ts` decides whether it is about the user's own application and extracts: type (application received, assessment, interview, offer, rejection), company, role, job portal, sender's domain, subject (200 characters), date, and whether a person or a system sent it (with the person's display name, which fills the entry's HR contact if empty). Applications the user sent themselves (from their account address, or a personal address with application wording and a CV) arrive by Bcc or by forwarding sent mail as attachments; for those the recipient's name and domain are kept, and only attachment file names are checked for a CV. Everything else, including the body, is discarded. Job alerts and personal mail are dropped without a trace.
6. Forwarding confirmations from Gmail, Outlook, Zoho and Proton are recognised and shown to the user in the app, so they can finish setup without access to the Loopback inbox. Links are shown only for those providers' own hosts, and the code is cleared after 48 hours.
7. Extracted facts wait in the user's **Email import** list. The user can correct the company and role, and choose which application to add it to (Loopback suggests a match by company). Only then does it change the tracker: new application, stage change, last contact date, and a timeline entry such as "Rejection · Imported from an email (Workday). 4 days after applying."
8. Imports not reviewed in 30 days are deleted. Turning email import off deletes the address and all waiting imports. Deleting the account deletes both.

## Setup screen and past emails (2026-12-17, after Prakhar's feedback)

Prakhar found the first setup screen too dense. It is now a step-by-step guide for the user's own provider (guessed from their sign-in email; Gmail by default), one step open at a time, each with one button and one line of help. Gmail: add the forwarding address, confirm it (Loopback waits and shows the Confirm button when Gmail's email arrives), create the filter from a pre-filled Gmail search. Outlook, iCloud and others have one step.

**Past emails.** Forwarding rules only act on new mail, so past emails come in as a batch: the app opens Gmail with last year's job emails already searched, and the user selects them, chooses **Forward as attachment** and sends them to their Loopback address. Outlook attaches emails when several are forwarded at once. The Worker reads each attached email separately (`lib/mail-parse.ts`), with the same rules as a single email. **Add all** then adds every import oldest first, so an application is created before its rejection updates it. Imports with no company found stay for the user to fill in.

Free-plan limit to watch: a Worker on the free plan gets about 10 ms of CPU per email received. Reading 50 attached emails took about 20 to 40 ms in a local test, and Cloudflare tolerates only occasional overruns. If a large batch fails, ask users to send smaller groups. The alternative, the Workers Paid plan ($5 a month), needs Prakhar's approval.

## Forward-all protection (PR 16)

Gmail's forwarding page also offers "Forward a copy of incoming mail", which sends every email. The setup tells users to keep **Disable forwarding** selected, with drawings of each Gmail screen (`components/loopback/gmail-pictures.tsx`). If someone forwards everything anyway, the Worker reads each email, keeps nothing from those that are not clearly about a job, and adds one to `import_addresses.ignored_count` for the day (migration 0016). From 15 ignored emails in a day the app shows a warning with the steps to switch it off. Weak words such as "unfortunately", "assignment" or "case study" only count when the email also mentions an application, role or candidate, or comes from a hiring system.

## Setup order (PR 21)

Gmail setup starts with step 1, "Send your job emails to Loopback": open the job-email search, select all, ⋮ → Forward as attachment, paste the address, Send. Gmail asks for no verification for a manual forward, so this works whatever the Forwarding page looks like. The app checks every 5 seconds and shows the emails when they arrive. Automatic forwarding (add address, confirm, filter) follows as optional parts 1 to 3; any step can be opened by its title, and "Skip automatic setup" marks them done.

## Is automatic forwarding working? (PR 23)

A hand-forwarded email has no forwarding headers; one sent by a Gmail filter carries `X-Forwarded-To` and `X-Forwarded-For`, and Outlook redirects carry `Resent-From`/`Resent-To`. The Worker stores the time of the last such email in `import_addresses.auto_forward_at` (migration 0018) and the app shows "✓ Automatic forwarding works" or "Not automatic yet". If Gmail's Forwarding page shows a box after "Forward a copy of incoming mail to" but no "Add a forwarding address" button, an address is already added: leave that page alone and pick the address under "Forward it to" in the filter.

## Part 4: the Loopback script (PR 23)

When Gmail's forwarding is stuck, the user copies a script (`lib/gmail-script.ts`, with their address filled in) into script.new, runs `setup` once and allows it. A 15-minute trigger searches the job-email query for new messages and sends each one, as a plain-text "Fwd:" email starting with `[Sent by your Loopback script]`, to the Loopback address. The Worker treats that first line as automatic forwarding. Limits: 100 emails a day on personal Google accounts; copies appear in the user's Sent folder. Tested with fake Gmail objects (`lib/gmail-script.test.mjs`), not yet on a real Google account.

## Two-step Gmail setup (PR 24)

Step 1 sends past job emails once (Forward as attachment). Step 2 is the Loopback script (see "Part 4" above, now the standard step) for new emails every 15 minutes. The forwarding-address and filter steps were removed from the guide after they got stuck on Prakhar's account; the script worked there on 2026-12-22.

## Send to Loopback buttons

For one-off emails, and for providers that cannot forward automatically. Both send the open email to `POST /api/inbound` with the user's private key (shown in **Email import → Setup and address**). The result is the same as a forwarded email: it waits in the review list.

- **Outlook add-in** (`public/addins/outlook/`): a "Send to Loopback" button on an open email in Outlook on the web (including outlook.com), new Outlook, Windows and Mac. Permission `ReadItem`: it reads only the open email, only when pressed. Users install it from the manifest URL `https://<site>/addins/outlook/manifest.xml` (Outlook → Add-ins → My add-ins → Custom add-ins → Add from URL). The key is kept in the add-in's own browser storage. Listing it in Microsoft's AppSource store needs a free Microsoft Partner Center account; not done.
- **Gmail add-on** (`addons/gmail/`, Apps Script): a "Send to Loopback" card beside an open email, on the web and in the Gmail phone apps. Scope `gmail.addons.current.message.action` (Google class: non-sensitive) reads only the open email, only when the button is pressed, so no paid security assessment is needed. The key is kept in Apps Script user properties.

The Outlook taskpane was tested in a browser with a stand-in for Office.js: it sent a synthetic email to the review list without a Loopback session, and a second press reported "Already sent". The Gmail add-on has only been syntax-checked; it needs a real Gmail account to test.

### Publishing the Gmail add-on (Prakhar, when ready)

Free, but Google reviews it (usually several days) before anyone else can install it.

1. Create a separate Google Cloud project for the add-on (keeps sign-in's verified project untouched).
2. At [script.google.com](https://script.google.com) create a project named "Loopback for Gmail", paste `Code.gs` and `appsscript.json` (Project Settings → show the manifest), and link it to that Cloud project.
3. Deploy → Test deployments → Install, and try it in your own Gmail.
4. In the Cloud project: OAuth consent screen (External, privacy policy `https://<site>/privacy`), enable the Google Workspace Marketplace SDK, fill in the store listing, submit for OAuth verification and Marketplace review.

Claude can prepare the listing text and walk through each screen.

## Privacy rules (keep these when changing the feature)

- Loopback never requests mailbox access (no Gmail or Microsoft mail API scopes).
- Never store an email body, attachment, full sender address or recipient list.
- Nothing from an email reaches the tracker without the user pressing **Add to tracker**.
- Nothing from an email is shared or used in public statistics. Using import timings in company or recruiter statistics needs a separate, explicit opt-in and a decision from Prakhar.
- The private key (the address's random part) can only add items to that user's review list. It cannot read, change or delete anything.
- Limits: 500 emails per address per day, 500 waiting imports, 25 MB per email, 50 attached emails per forwarded batch.

## Company and role guardrails (PR 32)

The company is looked for in this order, and the first name that passes the checks is used:

1. Wording in the subject, then the body ("Thank you for applying to …").
2. The sender's display name, without words such as "Careers", "Do Not Reply" or "Workday".
3. The name in the address (`examplebank@myworkday.com`, or the sender's own domain), spelled the way the email spells it ("Example Bank").
4. The sign-off ("Talent Acquisition Team, Example Bank"), then the copyright line.
5. The address as it is. On a hiring system, a code shorter than five letters is not used.

`isJunkCompany` and `isJunkRole` reject template fields, mailbox names, hiring systems' domains, places, links and sentence fragments. If nothing passes, the field stays empty and the user fills it in. `checkedDraft` applies the same checks to imports that were already waiting. To block a new bad name, add it there and add a made-up sample to `lib/email-samples.test.mjs`.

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

Domain: **`loopbackjobs.com`**, bought by Prakhar on Cloudflare Registrar on 2026-12-17.

### 1. Buy the domain (done)

1. Open [Cloudflare → Domain Registration → Register Domains](https://dash.cloudflare.com/?to=/:account/domains/register) and sign in.
2. Type a name in the search box, for example `loopbackhq`, `getloopback` or `loopbackjobs`, and press Search. Pick an available `.com`.
3. Click **Purchase**, fill in the contact details (they are kept private by Cloudflare's WHOIS redaction) and pay with a card or PayPal. Turn on **Auto-renew** so the address never lapses, because users' forwarding rules depend on it.
4. Tell Claude the domain name.

### 2. After the email import PR is merged and deployed

1. GitHub: [Repository → Settings → Secrets and variables → Actions](https://github.com/nemaprakhar97-ops/Loopback/settings/secrets/actions) → **New repository secret**. Name `INBOUND_DOMAIN`, value `loopbackjobs.com`. Save.
2. Run **Actions → Deploy to Cloudflare → Run workflow** and approve it.
3. Cloudflare: open [Websites](https://dash.cloudflare.com/?to=/:account/home/domains), click the new domain, then in the left menu **Email → Email Routing**. Click **Get started** (or **Enable Email Routing**) and accept **Add records and enable**. Cloudflare adds the mail records itself.
4. Still in Email Routing, open the **Routing rules** tab. Under **Catch-all address**, click **Edit**, set **Action** to **Send to a Worker**, choose **loopback**, click **Save**, then switch the catch-all to **Active**.
5. Tell Claude. Claude will send a test email and check that it appears in the review list.

The website moves to the same domain: see [custom-domain.md](custom-domain.md).

## What each email becomes

| Email says                                               | Tracker step                                     | Stage                           |
| -------------------------------------------------------- | ------------------------------------------------ | ------------------------------- |
| Application received / sent                              | Application received                             | Applied                         |
| Under review                                             | Application under review                         | unchanged                       |
| Recruiter or agency reaching out                         | Recruiter reached out (agency recorded)          | Screening, only for a new entry |
| Test or assignment                                       | Assessment or assignment                         | Assignment                      |
| Interview invite, any round                              | Interview invitation                             | Interviewing                    |
| Interview moved                                          | Interview rescheduled                            | Interviewing                    |
| Role on hold, hiring freeze                              | On hold (result "On hold")                       | unchanged                       |
| Offer, appointment letter, joining date                  | Offer                                            | Offer                           |
| Rejection at any stage, or offer rescinded               | Rejection, marked automatic (ATS) or by a person | Rejected                        |
| Withdrawal confirmed, or the user's own withdrawal email | Withdrawn                                        | Withdrawn                       |

Replies are read from the newest message only. Wording that also appears in ordinary mail ("unfortunately", "reschedule", "on hold", "notice period") counts only with job wording or from a hiring system, and only when nothing clearer matched. `lib/email-samples.test.mjs` holds the synthetic test emails.
