# Tadko Chhayo (`tadkochhayo.com`) — Cloudflare Free Hosting Setup Guide

Your website is built to run **100% on Cloudflare's Free Tier** (Cloudflare Pages + Cloudflare Pages Functions + Cloudflare D1 Free Database).

---

## Step 1: Deploy to Cloudflare Pages (Free)

### Option A — GitHub / Git Integration (Recommended, enables Functions + D1)
1. Push `c:\ayush\tadkochhayo` to a GitHub repository.
2. Open **Cloudflare Dashboard** → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Select your repository:
   - **Framework preset**: `None`
   - **Build command**: *(leave empty)*
   - **Build output directory**: `.` (or `/`)
4. Click **Save and Deploy**.
5. Under **Custom domains**, add `tadkochhayo.com` and `www.tadkochhayo.com`.

*(Note: Direct drag-and-drop upload also works for the storefront immediately, though GitHub/Wrangler deployment is required by Cloudflare to activate `functions/` + D1 live database).*

---

## Step 2: Connect Free Cloudflare D1 Database (For Live Global Admin Panel)
Without D1, the site works in **Local Browser Mode**. Connecting free D1 takes 2 minutes and makes Admin changes + customer orders sync live globally:

1. In **Cloudflare Dashboard** → **Storage & Databases** → **D1 SQL Database** → **Create Database**:
   - Name: `tadkochhayo_db` (Free tier gives 5 GB storage, 5M reads/day, 100k writes/day).
2. Go to your **Pages Project (`tadkochhayo`)** → **Settings** → **Bindings** (or **Functions** → **D1 database bindings**):
   - **Variable name**: `DB`
   - **D1 database**: `tadkochhayo_db`
3. Under **Settings** → **Environment variables** (Production & Preview), add:
   - `ADMIN_EMAIL` = *(your admin email ID; default is `tadkochhayo123@gmail.com`)*
   - `ADMIN_PASSWORD` = *(your secret admin password; default before setting is `tadko2026`)*
4. **Redeploy** the latest deployment once so bindings take effect.
   - On the first visit, `/api/store` automatically creates all tables (`categories`, `products`, `orders`, `settings`) and seeds your Rajwadi catalog! (You can also run `schema.sql` via Wrangler if you prefer.)

---

## Pages & URLs
- **Storefront**: `/` (`index.html`)
- **Admin Panel**: `/admin.html`
- **Coming Soon Page**: `/coming-soon.html` (can also be toggled on/off for `/` inside Admin → **Settings & Backup** → **Coming Soon Mode**)
