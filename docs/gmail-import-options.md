# Automatic import of recruitment emails: options

Status: **research, awaiting Prakhar's decision** (2026-12-17). Nothing is built yet.

## What Prakhar asked for

Job seekers will not copy and paste every application email, so manual entry limits adoption. Loopback should pick up recruitment emails automatically (application confirmations, rejections, interview invites, offers, follow-ups) and use them to:

- fill in the user's private tracker (company, portal such as Workday, applied date, outcome date), and
- feed company and recruiter timing stats, for example "Yes Bank, applied on Workday, rejection in 4 days".

Conditions he set:

1. Explicit consent, with a plain statement that only recruitment emails are read and nothing else is fetched or stored.
2. No permanent mailbox access. Ideally Loopback looks only when the user asks it to refresh.
3. It must not cost the user effort every time, or it fails the adoption goal.

## The constraint

Reading Gmail through Google's API needs a Gmail scope. Google classifies them ([Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)):

| Scope                                              | What it allows                                   | Class             |
| -------------------------------------------------- | ------------------------------------------------ | ----------------- |
| `gmail.readonly`, `gmail.metadata`, `gmail.modify` | Search and read the mailbox                      | **Restricted**    |
| `gmail.settings.basic`                             | Create filters for the user                      | **Restricted**    |
| `gmail.addons.current.message.readonly`            | Read the one email open in a Gmail add-on        | Sensitive         |
| `gmail.addons.current.message.action`              | Read the one email the user acts on in an add-on | **Non-sensitive** |

There is no restricted scope that means "only recruitment emails". Any API route that searches the mailbox asks the user for read access to **all** their email, even if Loopback then only looks at a filtered search. That consent screen alone undercuts promise 1.

A restricted scope used from a server (Loopback is one) needs Google's restricted scope verification plus a **CASA security assessment** by a Google-approved lab, renewed **every 12 months** ([Google: restricted scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)). Google charges nothing itself; labs do. Published prices for the entry level (AL1, formerly Tier 2) in December 2026: TAC Security from **$675** (roughly ₹60,000), Eydle **$1,000 to $3,000**, each year ([summary of lab prices](https://www.stingrai.io/blog/google-casa-assessment-2026)). Google estimates about 6 weeks for the review. Until verified, an app with restricted scopes shows an "unverified app" warning and is capped at **100 new users for the life of the project** ([Google OAuth FAQ](https://support.google.com/cloud/answer/13463817)).

Two more consequences of the API route:

- Data obtained through Google APIs falls under Google's Limited Use rules, which forbid selling or transferring it. The parked monetisation idea (selling HR data) would be off the table for anything derived from those emails.
- Adding a restricted scope to the existing published OAuth project (`loopback-518004`) would put sign-in itself back under review. It would need a separate project.

## Options compared

|                               | A. Gmail API + CASA                          | B. Gmail filter forwards to Loopback inbox                                                                                                        | C. Chrome extension                                                                                    | D. Apps Script the user installs                                                                        | E. Gmail add-on button                                | F. Forward to a Gmail inbox Prakhar owns                                       |
| ----------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------ |
| **Money**                     | $675 to $3,000 a year, plus about 6 weeks    | Domain, about $10 to $11 a year at cost on Cloudflare. Everything else free                                                                       | $5 once (Chrome Web Store developer fee)                                                               | Free                                                                                                    | Free                                                  | Free                                                                           |
| **User effort**               | One consent click, then a Refresh button     | One-time setup, about 2 minutes: paste a ready-made search, create a filter, confirm forwarding. Then nothing                                     | Install extension, open Gmail on a computer, click Scan                                                | Copy a script, click through two "unverified app" warnings, set a trigger. Too technical for most users | Click "Add to Loopback" on each email. Not automatic  | Same as B                                                                      |
| **Automatic?**                | Yes, on refresh                              | Yes, as emails arrive                                                                                                                             | Only when the user scans, desktop Chrome only                                                          | Yes                                                                                                     | No                                                    | Yes                                                                            |
| **Works on phone-only users** | Yes                                          | Yes (setup needs Gmail on the web once)                                                                                                           | **No**                                                                                                 | Setup needs a computer                                                                                  | Yes, in the Gmail app                                 | Setup needs Gmail on the web once                                              |
| **What Loopback can see**     | Whole mailbox, by Google's consent screen    | Only emails matching the user's filter. Loopback never gets mailbox access                                                                        | Whatever the Gmail page shows while scanning                                                           | Only what the script sends                                                                              | Only the email the user clicks                        | Only filtered emails, but they sit in a human-readable inbox                   |
| **"Refresh only" promise**    | Yes                                          | No, matching emails arrive continuously. Covered instead by: user can see and delete the filter any time, and Loopback keeps only parsed facts    | Yes                                                                                                    | Partly                                                                                                  | Yes                                                   | No                                                                             |
| **Google approval risk**      | High effort, annual re-audit, can be refused | None: no Google API, no review                                                                                                                    | Chrome Web Store review. Gmail page access gets longer review, and Gmail's page changes break scrapers | Scary warnings every install                                                                            | Workspace Marketplace listing and verification (free) | Grey area: a personal Gmail used as a processing inbox for other people's mail |
| **Free-tier fit**             | Fits, but the audit is paid                  | Fits: Email Routing to Workers is free with unlimited inbound mail ([pricing](https://developers.cloudflare.com/email-service/platform/pricing/)) | Fits                                                                                                   | Fits                                                                                                    | Fits                                                  | Fits                                                                           |

Notes on B:

- Cloudflare Email Routing receives mail only for a domain on Cloudflare's DNS, so `workers.dev` cannot receive email. A domain bought from [Cloudflare Registrar](https://developers.cloudflare.com/registrar/faq/) is sold at cost; a `.com` is about $10 to $11 a year. The same domain can replace the `workers.dev` web address, which also looks more trustworthy.
- Gmail sends a confirmation to a new forwarding address before it can be used ([Gmail help](https://support.google.com/mail/answer/10957)). Each user gets a private address such as `u-7f3k9q@in.<domain>`, so Loopback's Worker receives that confirmation and shows the user the link or code on screen.
- Loopback cannot create the filter for the user (that needs the restricted `gmail.settings.basic` scope), so the user creates it from a step-by-step guide with a prefilled search covering common senders and phrases (Workday, Greenhouse, Lever, Naukri, LinkedIn, iCIMS, SuccessFactors, "thank you for applying", "application received", "not moving forward", "interview", "offer").
- Individual HR replies from company domains may not match keyword filters. Users can forward those by hand to the same address, and the guide can suggest adding a recruiter's domain to the filter.
- Privacy design: the Worker parses each email straight away, keeps only extracted facts (company, role, portal, event type, date, sender domain), discards the body, and drops anything that does not look like a recruitment email without storing it. Parsed events wait in a "Review imports" list and enter the tracker only when the user accepts them, which keeps Loopback's preview-before-anything-is-shared rule. Turning it off is "delete the filter" plus a Loopback switch that deletes the address.

## Recommendation

**B: Gmail filter forwarding to a Loopback inbound address on a custom domain**, with E (Gmail add-on button) as a later extra for one-off emails.

Why: it is the only option that is automatic, works for phone-first users, needs no Google audit, and never gives Loopback access to the rest of the mailbox, which is a stronger privacy promise than "we only look at recruitment emails" under a full-mailbox consent screen. Its only cost is a domain at about $10 to $11 a year, which needs Prakhar's approval.

What it changes in Prakhar's spec: emails arrive as they come instead of only on Refresh. The privacy guarantee moves from "we only look when you ask" to "we only ever receive what your own filter sends, you can see and delete that filter in Gmail, and we keep only the facts, not the email".

Revisit A only if Loopback outgrows forwarding and has funding for the yearly audit.

## Decision log

- 2026-12-17: options researched; waiting for Prakhar's choice. Nothing purchased or built.
