# Moving data from ChatGPT Sites to Cloudflare

Status: plan only. Nothing has been exported, changed or deleted. The live chatgpt.site app stays on until Prakhar approves the switch.

## What exists today

The ChatGPT Sites project (`appgprj_6b1d1ffc…`, version 8, commit `2f142f7`) has one D1 database with these tables:

| Table             | Holds                                                   | Personal data                                            |
| ----------------- | ------------------------------------------------------- | -------------------------------------------------------- |
| `interviews`      | Private tracker entries (JSON payload per application)  | Yes: notes, timelines, named recruiters and interviewers |
| `reviews`         | Shared recruiter reviews (snapshot JSON), `hidden` flag | Named recruiters and interviewers                        |
| `reports`         | Reports against reviews and moderation status           | Report text                                              |
| `manager_reviews` | Direct-report manager reviews, `status`, `email_hash`   | Named managers; hash of reviewer email                   |
| `activity_daily`  | Hashed browser and account usage counts                 | Pseudonymous                                             |
| `beta_feedback`   | Feedback messages                                       | Free text                                                |

Every row is owned by a ChatGPT account ID (`owner_id` or `owner`). The tables store no email addresses or names for those accounts. Claude has no access to this database, and Prakhar cannot confirm whether friends have contributed.

## Step 1: Export (Prakhar, in ChatGPT, read-only)

Paste this into the ChatGPT project that manages the site:

> Using the Sites connector, read every row of every table in the Loopback site database (interviews, reviews, reports, manager_reviews, activity_daily, beta_feedback, and d1_migrations if present). Don't change anything. Give me one downloadable JSON file shaped as `{ "exported_at": ISO time, "site_version": 8, "tables": { "<table>": [rows...] } }`, with every column exactly as stored. Also tell me the row count per table and how many distinct owner IDs there are, and which owner ID is mine.

Store the file privately, for example in the project files. Never commit it to GitHub.

## Step 2: Audit (Claude, offline, read-only)

A script will classify every row without changing anything and produce a summary:

- **Demonstration or test**: `isDemo: true`, IDs starting with `demo-`, synthetic markers (`Synthetic`, `example.test`, `sites.test`), the Sites local test user `local_seedy`, and entries created during the earlier QA sessions.
- **Prakhar's own**: rows owned by the owner ID ChatGPT identifies as his.
- **Other contributors**: everything else. Treat these as real and valuable.

Output: counts per table and class, review samples with private fields redacted, and a list of anything ambiguous for Prakhar to decide.

## Step 3: Backup

1. Keep the raw export file unchanged, with a SHA-256 checksum recorded.
2. Before every import or migration on Cloudflare, the deploy workflow records a D1 Time Travel restore point. D1 keeps 7 days of point-in-time history on the free plan.
3. Before the import, also run `wrangler d1 export loopback --remote` once to capture a full SQL snapshot of the new database.

## Step 4: Import (needs Prakhar's approval)

- Import into the Cloudflare database with a new append-only migration path or a one-off script run against a staging database first.
- Keep record IDs. Rewrite owners to `legacy:<chatgpt-owner-id>`, so imported rows never collide with Google accounts.
- Demonstration and test rows are **not** imported. They stay in the export file.
- Shared reviews and approved manager reviews stay visible after the import, so community data isn't lost.
- Private tracker entries stay dormant until their owner claims them.
- Usage analytics (`activity_daily`) are imported for history only. Beta feedback is imported as-is.

## Step 5: Reclaiming accounts

Same email alone isn't proof of the same person, and the export has no emails, so there are two ways to claim:

1. **Prakhar**: after his first Google sign-in, a one-off SQL update reassigns `legacy:<his id>` rows to his new user ID.
2. **Friends**: they message Prakhar. He confirms who they are out-of-band, and a moderator action reassigns their legacy owner ID. Manager reviews can also be matched automatically, because `email_hash` = SHA-256 of profile plus email can be recomputed from their verified Google email.

Unclaimed private entries are kept for 90 days after launch. After that, Prakhar decides whether to keep or delete them. Shared reviews remain.

## Step 6: Switch-over (needs Prakhar's approval)

1. Deploy to Cloudflare and test with Prakhar's account.
2. Freeze writes on the old site. Ask ChatGPT to add a banner pointing to the new address, or accept that edits after the export won't move.
3. Export again, then import only the difference.
4. Point the GitHub Pages portfolio links to the new address.
5. Keep the old site read-only for at least 30 days, then switch it off only when Prakhar approves.
