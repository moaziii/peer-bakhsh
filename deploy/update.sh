#!/usr/bin/env bash
# Update the live site after you push new code to GitHub. Run as root on the server:  bash /opt/peer-bakhsh/deploy/update.sh
set -euo pipefail
tar -czf /var/backups/peer-bakhsh/pre-update-$(date +%F-%H%M).tgz -C /var/lib peer-bakhsh
git -C /opt/peer-bakhsh pull --ff-only
cp /opt/peer-bakhsh/deploy/peer-bakhsh.service /etc/systemd/system/peer-bakhsh.service && systemctl daemon-reload
systemctl restart peer-bakhsh; sleep 1; systemctl --no-pager status peer-bakhsh | head -5
