#!/usr/bin/env bash
# One-time setup of BiteChez on a fresh Ubuntu 22.04 / 24.04 server.
#   git clone https://github.com/Rohitsengar02/New-Bitechez.git bitechez && cd bitechez && sudo ./deploy/install.sh
# Run it again any time to update to the latest code (your .env and data are kept).
set -euo pipefail
cd "$(dirname "$0")/.."

say() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mError: %s\033[0m\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "Run with sudo: sudo ./deploy/install.sh"

if ! command -v docker >/dev/null 2>&1; then
  say "Installing Docker"
  curl -fsSL https://get.docker.com | sh
fi
docker compose version >/dev/null 2>&1 || die "Docker Compose plugin is missing. Install docker-compose-plugin and run again."

if [ ! -f .env ]; then
  say "First-time setup"
  read -rp "Your domain for BiteChez (for example pos.yourbrand.in): " DOMAIN
  DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN%/}"
  [ -n "$DOMAIN" ] || die "A domain is needed for HTTPS."
  read -rp "Admin email (you sign in to the admin panel with this): " ADMIN_EMAIL
  [[ "$ADMIN_EMAIL" == *@* ]] || die "That email does not look right."
  ADMIN_PASSWORD="$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-16)"
  rnd() { openssl rand -hex "$1"; }
  umask 077
  cat > .env <<ENV
# BiteChez production settings. Keep this file secret and backed up.
DOMAIN=$DOMAIN
ADMIN_EMAIL=$ADMIN_EMAIL
ADMIN_PASSWORD=$ADMIN_PASSWORD
APP_SECRET=$(rnd 32)
POSTGRES_PASSWORD=$(rnd 24)
VALKEY_PASSWORD=$(rnd 24)
OPENWA_API_KEY=$(rnd 24)
OPENWA_WEBHOOK_SECRET=$(rnd 24)
OPENWA_PEPPER=$(rnd 24)
# OPENWA_ENGINE=baileys        # or whatsapp-web.js (heavier, about 300 MB per linked number)
# Cashfree Payments (Dashboard > Developers > API keys). sandbox for test keys, production for live:
CASHFREE_APP_ID=
CASHFREE_SECRET_KEY=
CASHFREE_ENV=production
# Cloudflare R2 for menu photos, the media library and desktop installers (R2 > Manage API tokens):
# R2_ACCOUNT_ID=
# R2_ACCESS_KEY_ID=
# R2_SECRET_ACCESS_KEY=
# R2_BUCKET_NAME=
# R2_PUBLIC_DOMAIN=https://media.example.com
# Only if the website is also hosted somewhere else (for example Vercel), its address:
# CORS_ORIGINS=https://your-site.vercel.app
ENV
  say "Saved settings to $(pwd)/.env"
  echo "    Admin panel sign-in:  $ADMIN_EMAIL  /  $ADMIN_PASSWORD"
  echo "    Write this password down now. Change it in Admin > Settings after signing in."
fi

# Instagram agent (mcp.<domain>): add its secrets to an existing .env once.
if ! grep -q '^IG_DASH_PASSWORD=' .env; then
  umask 077
  IG_DASH_PASSWORD="$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-16)"
  cat >> .env <<ENV
# Instagram agent at https://mcp.<domain>: dashboard password, MCP token, encryption key for the Instagram session.
IG_DASH_PASSWORD=$IG_DASH_PASSWORD
IG_MCP_TOKEN=$(openssl rand -hex 24)
IG_SECRET=$(openssl rand -hex 32)
ENV
  NEW_IG=1
fi

set -a; . ./.env; set +a
IP="$(curl -fsS https://api.ipify.org || true)"
DNS="$(getent ahostsv4 "$DOMAIN" | awk '{print $1; exit}' || true)"
if [ -n "$IP" ] && [ "$DNS" != "$IP" ]; then
  echo
  echo "Warning: $DOMAIN points to '${DNS:-nothing}', but this server is $IP."
  echo "Add an A record for $DOMAIN -> $IP at your domain provider, wait a few minutes, then run this again."
  read -rp "Continue anyway? [y/N] " yn
  [[ "$yn" =~ ^[Yy]$ ]] || exit 1
fi

if command -v ufw >/dev/null 2>&1 && ufw status | grep -q active; then
  ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; ufw allow 443/udp >/dev/null
fi

say "Building and starting BiteChez (first time takes 3 to 6 minutes)"
docker compose pull caddy postgres valkey openwa
docker compose up -d --build --remove-orphans
docker compose restart caddy >/dev/null 2>&1 || true   # pick up Caddyfile changes

say "Waiting for the API"
for i in $(seq 1 60); do
  if docker compose exec -T api wget -qO- http://127.0.0.1:8080/api/health 2>/dev/null | grep -q '"db":"ok"'; then ok=1; break; fi
  sleep 3
done
[ "${ok:-}" = 1 ] || { docker compose logs --tail 80 api; die "The API did not start. The log is above."; }

cat > /etc/cron.d/bitechez-backup <<CRON
# Daily database backup at 03:30, keeps 14 days.
30 3 * * * root cd $(pwd) && mkdir -p backups && docker compose exec -T postgres pg_dump -U bitechez -Fc bitechez > backups/bitechez-\$(date +\%F).dump && find backups -name '*.dump' -mtime +14 -delete
CRON

say "BiteChez is live"
echo "    Website and POS:  https://$DOMAIN"
echo "    Admin panel:      https://$DOMAIN/#/admin"
echo "    Instagram agent:  https://mcp.$DOMAIN   (password: IG_DASH_PASSWORD in $(pwd)/.env)"
if [ -n "${NEW_IG:-}" ]; then echo "    Instagram dashboard password (new): $IG_DASH_PASSWORD   Write it down."; fi
echo "    Next: sign in to the admin panel, open WhatsApp, and link the BiteChez number with the QR code."
