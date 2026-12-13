#!/usr/bin/env bash
# One-time server setup for Ubuntu 22.04 / 24.04 (Hostinger KVM VPS). Run as root:
#   bash setup.sh <github-repo-url> [domain]
# Example: bash setup.sh https://github.com/YOURNAME/peer-bakhsh-welfare.git welfare.example.com
set -euo pipefail
REPO="${1:?usage: setup.sh <repo-url> [domain]}"; DOMAIN="${2:-_}"
[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }

apt-get update -y
apt-get install -y curl git nginx ufw ca-certificates
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

id pbw >/dev/null 2>&1 || useradd --system --home /opt/peer-bakhsh --shell /usr/sbin/nologin pbw
mkdir -p /var/lib/peer-bakhsh /var/backups/peer-bakhsh
if [ -d /opt/peer-bakhsh/.git ]; then git -C /opt/peer-bakhsh pull --ff-only; else git clone "$REPO" /opt/peer-bakhsh; fi
chown -R pbw:pbw /var/lib/peer-bakhsh; chmod 700 /var/lib/peer-bakhsh

cp /opt/peer-bakhsh/deploy/peer-bakhsh.service /etc/systemd/system/peer-bakhsh.service
systemctl daemon-reload; systemctl enable --now peer-bakhsh

sed "s/__DOMAIN__/$DOMAIN/" /opt/peer-bakhsh/deploy/nginx.conf.template > /etc/nginx/sites-available/peer-bakhsh
ln -sf /etc/nginx/sites-available/peer-bakhsh /etc/nginx/sites-enabled/peer-bakhsh
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

ufw allow OpenSSH >/dev/null; ufw allow 'Nginx Full' >/dev/null; ufw --force enable

# HTTPS (needs the domain's A record to point at this server first)
if [ "$DOMAIN" != "_" ]; then
  apt-get install -y certbot python3-certbot-nginx
  certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect || echo "certbot failed: check that $DOMAIN points to this server, then run: certbot --nginx -d $DOMAIN"
fi

# nightly backup of the data folder, keep 14 days
cat > /etc/cron.d/peer-bakhsh-backup <<'CRON'
30 2 * * * root tar -czf /var/backups/peer-bakhsh/data-$(date +\%F).tgz -C /var/lib peer-bakhsh && find /var/backups/peer-bakhsh -name 'data-*.tgz' -mtime +14 -delete
CRON

sleep 2
echo; echo "=== STAFF LOGINS (copy them now, then delete the file) ==="
cat /var/lib/peer-bakhsh/FIRST_RUN_CREDENTIALS.txt 2>/dev/null || echo "not created yet: run  journalctl -u peer-bakhsh -n 20"
echo; echo "Site: http://$([ "$DOMAIN" = _ ] && curl -s ifconfig.me || echo $DOMAIN)"
