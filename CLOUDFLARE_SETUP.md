# Tadko Chhayo (`tadkochhayo.com`) — Cloudflare Free Hosting Setup Guide

Your website uses **Cloudflare Workers + Static Assets + D1**. It does not require PHP hosting. Check current Cloudflare plan limits and usage before launch.

---

## Step 1: Deploy to Cloudflare Workers (Static Assets + API Worker)

This repository uses `worker.js` as the Worker entry point and serves the storefront from the `assets` binding configured in `wrangler.toml`. It is not a PHP application and does not need PHP hosting.

1. Install Node.js LTS on your computer.
2. Open a terminal in the project folder (`tadkochhayo`).
3. Log in: `npx wrangler login`.
4. Confirm `wrangler.toml` has the correct Worker name and your existing D1 `database_id`.
5. Deploy: `npx wrangler deploy`.
6. In Cloudflare Dashboard → Workers & Pages → your Worker → Settings → Domains & Routes, attach `tadkochhayo.com` and `www.tadkochhayo.com`.
7. Confirm the domain uses HTTPS and that the Worker has the D1 binding named `DB`.

For Git-based deployment, connect the repository using the Workers Git integration and keep `wrangler.toml` as the deployment configuration. Do not upload the `.git` folder or local `.dev.vars` file in a manual public asset upload.

## Step 2: Connect Free Cloudflare D1 Database (For Live Global Admin Panel)
Without D1, the site works in **Local Browser Mode**. Connecting free D1 takes 2 minutes and makes Admin changes + customer orders sync live globally:

1. In **Cloudflare Dashboard** → **Storage & Databases** → **D1 SQL Database** → **Create Database**:
   - Name: `tadkochhayo_db` (Free tier gives 5 GB storage, 5M reads/day, 100k writes/day).
2. Go to your **Worker (`tadkochhayo`)** → **Settings** → **Bindings** → **D1 database bindings**:
   - **Variable name**: `DB`
   - **D1 database**: `tadkochhayo_db`
3. Set the following under **Settings** → **Variables and Secrets** (Production):
   - `ADMIN_EMAIL` = your dedicated admin email ID.
   - `ADMIN_PASSWORD` = a unique password of at least 14 characters (no default password exists).
   - `TOKEN_SECRET` = a cryptographically random secret of at least 32 characters; use a different value for Preview and Production.
4. **Redeploy** the Worker once so bindings and secrets take effect.
   - On the first visit, `/api/store` automatically creates all tables (`categories`, `products`, `orders`, `settings`, `otp_rate_limits`) and seeds your Rajwadi catalog! (You can also run `schema.sql` via Wrangler if you prefer.)

---

## Pages & URLs
- **Storefront**: `/` (`index.html`)
- **Admin Panel**: `/admin.html`
- **Coming Soon Page**: `/coming-soon.html` (can also be toggled on/off for `/` inside Admin → **Settings & Backup** → **Coming Soon Mode**)


## Required Worker secrets before production

Set these under Workers & Pages → your project → Settings → Variables and Secrets (Production):

- `TOKEN_SECRET`: random 32+ character secret. Generate with a password manager or `openssl rand -base64 48`.
- `ADMIN_PASSWORD`: unique 14+ character admin password.
- `ADMIN_EMAIL`: the exact admin email used to sign in.
- `TWOFACTOR_API_KEY`: required for SMS OTP.
- `TWOFACTOR_OTP_TEMPLATE_NAME`: approved DLT template name configured with your SMS provider.
- Email provider secret (`BREVO_API_KEY`, `RESEND_API_KEY`, or configured email webhook variables) for email OTP.
- Razorpay keys only when enabling online payments.

Do not paste secrets into source files, GitHub, screenshots, or chat. After setting secrets, deploy and verify `/api/health`. Admin tokens expire after 8 hours.

## Security changes in this build

- No hard-coded admin password or token-signing fallback. Admin login is disabled until required secrets are configured.
- Admin login and OTP send endpoints have D1-backed request throttling.
- New customer passwords use PBKDF2-SHA256 with 310,000 iterations; existing 10,000-iteration hashes remain verifiable for compatibility.
- COD order prices, discounts, shipping and totals are recalculated from D1 product and store settings.
- OTP login supports SMS or email for existing customer accounts.
- Catalogue categories are consolidated into Ethnic Wear, Co-ord Sets and Kurtis.
