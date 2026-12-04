# Putting BiteChez live

One server runs everything: the website, the POS, the guest QR pages, the admin panel, the API,
PostgreSQL, the Valkey cache and the WhatsApp gateway (OpenWA). HTTPS is automatic.

## Option A: Render (no server to manage)

1. Push this repo to GitHub (already done) and sign in at render.com with GitHub.
2. Render dashboard → **New → Blueprint** → pick `New-Bitechez`. Render reads `render.yaml` and creates:
   the website + API (`bitechez`), the WhatsApp gateway (`bitechez-openwa`, with a 5 GB disk),
   a Key Value cache and a PostgreSQL database, all in Singapore.
3. When asked, type your **ADMIN_EMAIL** and an **ADMIN_PASSWORD** (10+ characters). Leave the Cashfree fields empty for now.
4. Click **Apply**. The first build takes about 8–10 minutes. Your site is `https://bitechez.onrender.com`
   (or similar), admin panel at `/#/admin`.
5. Your own domain: service `bitechez` → Settings → **Custom Domains** → add `pos.yourbrand.in` and create the CNAME it shows.
6. Then do steps 3–5 below (link WhatsApp, Cashfree keys in the `bitechez` service's Environment tab, plans).

Cost on Render (paid plans, needed so nothing sleeps or loses data): web $7, OpenWA $7 + disk $1.25,
Key Value $10, PostgreSQL $6, about **$31 / month (≈ ₹2,700)**. Upgrade OpenWA to Standard ($25) when many restaurants link WhatsApp.

## Option B: your own VPS (cheaper, one command)

## What you need (once)

| Item | Where | Cost |
| --- | --- | --- |
| A VPS with **Ubuntu 24.04, 2 vCPU, 4 GB RAM, 50 GB disk** | Hetzner, DigitalOcean (Bangalore), AWS Lightsail Mumbai, Hostinger VPS | about ₹800–1,500 / month |
| A domain or subdomain, for example `pos.yourbrand.in` | any registrar (GoDaddy, Namecheap, Hostinger) | you may already have one |
| A Cashfree Payments account with KYC done | cashfree.com | about 1.9% per payment |
| A spare phone number with WhatsApp (or WhatsApp Business) for BiteChez login codes | any SIM | — |

4 GB of RAM holds roughly 50–100 restaurants with their own linked WhatsApp numbers. Move to 8 GB when you pass that.

## Step 1. Point the domain at the server

At your domain provider add an **A record**: name `pos` (or `@` for the bare domain), value = your server's IP address.
Wait 5–10 minutes.

## Step 2. Run the installer

Log in to the server (`ssh root@YOUR_SERVER_IP`) and run:

```bash
git clone https://github.com/Rohitsengar02/New-Bitechez.git bitechez
cd bitechez
sudo ./deploy/install.sh
```

It asks for your domain and your admin email, creates strong random passwords in `.env`, installs Docker,
starts everything and prints your **admin password**. Write it down.

When it finishes:

- Website and POS: `https://YOUR_DOMAIN`
- Admin panel: `https://YOUR_DOMAIN/#/admin`

## Step 3. Link the BiteChez WhatsApp number

Admin panel → **WhatsApp** → **Link with QR**. On the BiteChez phone open WhatsApp → Settings → Linked devices →
Link a device, and scan. This number sends signup codes, login codes and password resets to restaurant owners.
Until it is linked, signups still work but mobile numbers are not verified.

## Step 4. Turn on payments (Cashfree)

1. Cashfree Merchant Dashboard → Payment Gateway → **Developers → API keys** → generate production keys (App ID and Secret key).
2. Cashfree Dashboard → Developers → **Webhooks** → add `https://YOUR_DOMAIN/api/billing/webhook` (webhook version 2023-08-01, payment events).
3. Set `CASHFREE_APP_ID` and `CASHFREE_SECRET_KEY` (and `CASHFREE_ENV=production`). On Render: service `bitechez` → Environment. On a VPS: `nano .env`, then `docker compose up -d`.
4. To test first, use the sandbox keys with `CASHFREE_ENV=sandbox`, then switch to production keys.

## Step 5. Check your plans and settings

Admin panel → **Plans & pricing**: set prices, outlet, staff and WhatsApp message limits.
Admin panel → **Settings**: trial length, support phone and email (shown to locked-out restaurants), announcement banner.

## Step 6. Restaurant websites

Every restaurant gets a free website at `<name>.yourdomain` and can connect its own domain from POS > More tools > Website.

1. **Wildcard DNS (once).** At your domain provider add an `A` record with name `*` pointing to the server IP (the same IP as `@`). This makes every `<name>.yourdomain` reach the server. Caddy gets an HTTPS certificate for each site on its own.
2. **Google reviews (once).** In Google Cloud Console create an API key, enable **Places API (New)** for it, and paste the key in Admin > Websites > Google reviews key. Restrict the key to the Places API. Reviews are cached for 6 hours per restaurant, so the free monthly credit goes a long way.
3. **Custom domains.** Nothing to do. The owner types the domain, adds the one DNS record shown to them, and BiteChez checks it every few minutes and switches it on with HTTPS. You can see and block any domain in Admin > Websites. Admin > Websites also lets you choose which plans may connect a custom domain.
4. **Payments.** Website orders are paid online only, through the restaurant's own Cashfree or Razorpay set up in More tools > Online payments. With Cashfree, the owner must add their website domain to the whitelist in the Cashfree dashboard (Developers > Whitelisting). Refunds for orders the restaurant rejects are made from the gateway dashboard.

## Step 7. BiteChez Field (sales team app)

The Field app (`field/`) is a separate Android app for the sales team. It uses this same server and database.

The same app also runs in a browser at `https://field.<your domain>` (for example https://field.bitechez.com). The server image builds it and serves it on that name, and Caddy gets its HTTPS certificate on the first visit. It only needs the wildcard `*` DNS record that the restaurant websites already use.

1. Add the Field admin login to `~/bitechez/.env` (keep the single quotes; never put it in the repository):

   ```
   FIELD_ADMIN_EMAIL=you@example.com
   FIELD_ADMIN_PASSWORD='your-password'
   ```

   Then run the update command below. On start the server creates that Field admin once. Your admin panel email and password also work in the Field app as admin.
2. Install the APK from the GitHub Release `field-v<version>` (built by the "Field APK" workflow).
3. Admin panel › Growth › **Field sales** › WhatsApp & Sheet: link the sales WhatsApp number with the QR code, edit the intro text, and connect the Google Sheet (service account key + sheet shared as Editor with the service account email).
4. Team members create an account in the app; approve them in the app's Team tab or in the admin panel.

## Step 8. Instagram agent (mcp.<your domain>)

A dashboard + MCP server for the BiteChez Instagram account, at `https://mcp.<your domain>`. The installer adds
`IG_DASH_PASSWORD`, `IG_MCP_TOKEN` and `IG_SECRET` to `.env` the first time it runs after this update and prints the
dashboard password. DNS: the wildcard `*` record from step 6 already covers `mcp`; without it, add an A record `mcp`.
Sign in with the dashboard password, open Settings, connect Instagram there (never in `.env`). Read the risk note in
`instagram/README.md` first: it uses the unofficial login, which can get an account locked.

## Updating to a new version

```bash
cd bitechez && git pull && sudo ./deploy/install.sh
```

Data and settings are kept. Counters pick up the new version on their next reload.

## The Windows app

The desktop app needs your server address. In GitHub: **Settings → Secrets and variables → Actions → Variables**,
add `BITECHEZ_API_URL` = `https://YOUR_DOMAIN`, then run the **Windows installer** workflow (or push a tag like `v1.1.0`).
Older installers ask for the server address once on the login screen.

## Vercel (optional)

The server already hosts the website, so Vercel is not needed. If you keep the Vercel site too, set the Vercel
environment variable `VITE_API_URL=https://YOUR_DOMAIN`, redeploy, and add the Vercel address to `CORS_ORIGINS` in `.env`.

## Backups

The installer adds a daily database backup at 03:30 to `bitechez/backups/` (kept 14 days).
Copy that folder off the server now and then (or enable your VPS provider's snapshot backups, about ₹100–200 / month).

Restore: `docker compose exec -T postgres pg_restore -U bitechez -d bitechez --clean < backups/bitechez-DATE.dump`

## Useful commands

```bash
docker compose ps                 # is everything running?
docker compose logs -f api        # API log
docker compose logs -f openwa     # WhatsApp gateway log
docker compose restart api        # restart the API
```

## WhatsApp: read this before running ads

OpenWA links a normal WhatsApp account the same way WhatsApp Web does. It is not Meta's official Business API, so
WhatsApp can ban a number that looks like spam. To keep numbers safe:

- Use a dedicated number for BiteChez login codes, not your personal one.
- Restaurants should send bills, order updates and offers only to their own customers who gave their number.
- New numbers: keep the daily cap in Admin → Settings → WhatsApp safety pacing (200 a day by default) for the first weeks.
- Bulk promotional blasts to people who never messaged the restaurant are the fastest way to get banned.
