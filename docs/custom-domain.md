# Moving Loopback to loopbackjobs.com

Status (2026-12-17): code ready in a pull request. Not deployed yet.

Loopback's address becomes **https://loopbackjobs.com**. The old address `loopback.nemaprakhar97.workers.dev` and `www.loopbackjobs.com` stay on and send every visitor to the same page on `loopbackjobs.com` (a permanent 301 redirect, or 308 for form posts), so old links, bookmarks and the old chatgpt.site redirect keep working.

## What the code changes

- `wrangler.jsonc` attaches `loopbackjobs.com` and `www.loopbackjobs.com` to the `loopback` Worker as Custom Domains. Cloudflare creates the DNS records and the HTTPS certificate itself.
- `lib/canonical.ts` redirects requests on any `*.workers.dev` host, or on `www`, to `loopbackjobs.com`. Localhost is never redirected. Tests: `lib/canonical.test.mjs`.
- Google sign-in already builds its redirect URL from the address the visitor is on, so no code change is needed there, only the Google Cloud setting below.
- The Outlook add-in manifest, the Gmail add-on, the README and the Experiments project page link to the new address. The Outlook manifest still lists the old address as an allowed domain so copies installed before the move keep working.
- Email Routing is not touched. Mail records (MX, SPF) and web records (the Custom Domain) are separate, and the Worker's email handler is unchanged.

## What changes for users

- People signed in on the old address are signed out once, because a browser keeps sign-in cookies per address. They sign in again with Google on `loopbackjobs.com`.
- Tracker data, reviews and import addresses are in the database, not the browser, so nothing is lost.

## Steps for Prakhar, in this order

Do steps 1 to 3 before the deploy. If any screen looks different from what is written here, stop and send Claude a screenshot.

### 1. Google sign-in: allow the new address (about 3 minutes)

1. Open [Google Cloud → Clients for project loopback-518004](https://console.cloud.google.com/auth/clients?project=loopback-518004) and sign in with the Google account that owns the project.
2. Click the name of the client in the list (the Web client Loopback uses).
3. Under **Authorized JavaScript origins**, click **+ Add URI** and type `https://loopbackjobs.com`
4. Under **Authorized redirect URIs**, click **+ Add URI** and type `https://loopbackjobs.com/auth/callback`
5. Leave the existing workers.dev entries where they are. Click **Save** at the bottom. Google says it can take a few minutes to apply.
6. Open [Google Cloud → Branding](https://console.cloud.google.com/auth/branding?project=loopback-518004).
7. Under **Authorized domains**, click **+ Add domain** and type `loopbackjobs.com`.
8. Change **Application home page** to `https://loopbackjobs.com`, **Privacy policy link** to `https://loopbackjobs.com/privacy` and **Terms of service link** to `https://loopbackjobs.com/terms`. Click **Save**.
9. If Google asks you to verify ownership of the domain, don't continue: tell Claude, and the rest still works with steps 1 to 5 alone.

### 2. Cloudflare: attach the domain to the Worker (about 3 minutes)

1. Open [Cloudflare → Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) and click **loopback**.
2. Click the **Settings** tab, then find **Domains & Routes** and click **+ Add**.
3. Choose **Custom domain**, type `loopbackjobs.com` and click **Add domain**.
4. Click **+ Add** again, choose **Custom domain**, type `www.loopbackjobs.com` and click **Add domain**.
5. Wait 2 to 5 minutes, then open [https://loopbackjobs.com](https://loopbackjobs.com). You should see Loopback. If Cloudflare says a DNS record already exists, tell Claude instead of deleting anything.

### 3. Cloudflare: let GitHub keep the domain attached (about 2 minutes)

The deploy now also manages the domain, so the token GitHub uses needs two more permissions. Editing a token keeps its value, so nothing needs to be pasted into GitHub again.

1. Open [Cloudflare → My Profile → API Tokens](https://dash.cloudflare.com/profile/api-tokens).
2. On the token GitHub uses (the one you rolled today), click **⋯** then **Edit**.
3. Under **Permissions**, click **+ Add more** and choose **Zone**, **Workers Routes**, **Edit**.
4. Click **+ Add more** again and choose **Zone**, **DNS**, **Edit**.
5. Under **Zone Resources**, make sure it says **Include**, **Specific zone**, **loopbackjobs.com** (or **All zones from an account**). Add that line if it isn't there.
6. Click **Continue to summary**, then **Update token**.

### 4. Merge and deploy

1. Merge the pull request.
2. Open [Actions → Deploy to Cloudflare](https://github.com/nemaprakhar97-ops/Loopback/actions/workflows/deploy.yml), click **Run workflow**, then **Run workflow** again, and approve the `production` step when GitHub asks.

### 5. Check (Claude can do this)

- `https://loopbackjobs.com` opens Loopback, and **Sign in** with Google comes back signed in.
- `https://loopback.nemaprakhar97.workers.dev/privacy` lands on `https://loopbackjobs.com/privacy`.
- A test email to an import address still appears in the review list.

### Optional, later

- The old chatgpt.site redirect points at the workers.dev address, which now forwards again to loopbackjobs.com. It works as it is. To save one hop, ask ChatGPT to change that redirect's target to `https://loopbackjobs.com`.
- The Gmail add-on (`addons/gmail`) and Outlook add-in need to be installed from the new files if they were set up before the move.

## Undo

Remove the two Custom Domains in Cloudflare (Workers & Pages → loopback → Settings → Domains & Routes), and deploy the previous commit. The workers.dev address then serves the app directly again.
