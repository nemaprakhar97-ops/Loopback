# Moving Loopback to loopbackjobs.com

Status (2026-12-17): live. PR 13 is merged and deployed, and Experiments PR 1 is merged. Steps 1 to 5 are done. Step 6 (Google branding verification) is still to do.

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
6. Open [Google Cloud → Branding](https://console.cloud.google.com/auth/branding?project=loopback-518004). Under **Authorized domains**, click **+ Add domain**, type `loopbackjobs.com` and click **Save**. (Done 2026-12-17.) Leave the home page, privacy and terms links on workers.dev until after go-live (step 6 below).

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

### 6. After go-live: Google branding (about 10 minutes)

After step 1, Google's Branding page shows "Your branding needs to be verified before it can be shown to users". Sign-in still works meanwhile. Until branding is verified, Google's sign-in screen shows the address instead of the Loopback name and logo. Google can't verify `workers.dev` because nobody owns it, but it can verify `loopbackjobs.com`. Do this only once `https://loopbackjobs.com` opens Loopback.

**a. Prove to Google you own the domain**

1. Open [Google Search Console](https://search.google.com/search-console/welcome) with the **same Google account** that owns the Cloud project.
2. In the left box, **Domain**, type `loopbackjobs.com` and click **Continue**.
3. Google shows a TXT record starting with `google-site-verification=`. Click **Copy**. Leave this tab open.
4. In a new tab, open [Cloudflare → Websites](https://dash.cloudflare.com/?to=/:account/home/domains), click **loopbackjobs.com**, then **DNS → Records** in the left menu.
5. Click **+ Add record**. Set **Type** to `TXT`, **Name** to `@`, and paste the copied text into **Content**. Click **Save**. Don't change or delete any other record, because the existing MX and TXT records run email import.
6. Back in Search Console, click **Verify**. If it says not found, wait 5 minutes and click **Verify** again.

**b. Switch the links and ask Google to verify**

1. Open [Google Cloud → Branding](https://console.cloud.google.com/auth/branding?project=loopback-518004).
2. Change **Application home page** to `https://loopbackjobs.com`, **Application privacy policy link** to `https://loopbackjobs.com/privacy`, and **Application Terms of Service link** to `https://loopbackjobs.com/terms`.
3. Click **Save** at the bottom.
4. On the right, under **Verification status**, click **Verify branding** and follow the prompts. Google usually takes a few working days and may email the project owner.
5. Optional, after verification: remove `nemaprakhar97.workers.dev` from **Authorized domains**, and the workers.dev entries from the OAuth client in step 1. Keep them until then. They do no harm, and they let old sign-in links finish.

### Optional, later

- The old chatgpt.site redirect points at the workers.dev address, which now forwards again to loopbackjobs.com. It works as it is. To save one hop, ask ChatGPT to change that redirect's target to `https://loopbackjobs.com`.
- The Gmail add-on (`addons/gmail`) and Outlook add-in need to be installed from the new files if they were set up before the move.

## Undo

Remove the two Custom Domains in Cloudflare (Workers & Pages → loopback → Settings → Domains & Routes), and deploy the previous commit. The workers.dev address then serves the app directly again.
