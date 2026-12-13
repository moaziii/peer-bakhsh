# Deploying Peer Bakhsh Welfare (GitHub + Hostinger KVM 2 VPS)

## 1. Put the code on GitHub (on your computer)
1. Create a **private** repository on github.com, e.g. `peer-bakhsh-welfare` (no README, no .gitignore).
2. Extract the zip, open a terminal in the `peer-bakhsh` folder and run:
```
git init -b main
git add .
git commit -m "Peer Bakhsh Welfare: phases 1-3"
git remote add origin https://github.com/YOURNAME/peer-bakhsh-welfare.git
git push -u origin main
```
(`.gitignore` already keeps `data/` and passwords out of git. Never commit the `data` folder.)

## 2. Prepare the server
- In hPanel, VPS → OS: **Ubuntu 22.04 or 24.04**. Note the server IP and set a root password / SSH key.
- If you have a domain, add an **A record** pointing to the server IP (needed for HTTPS, the PWA install, camera and offline POS).
- A private repo needs a way for the server to clone it: create a GitHub **deploy key** (Settings → Deploy keys) or use a fine-grained token, and use that in the clone URL. A public repo needs nothing.

## 3. Install (one command on the server)
```
ssh root@SERVER_IP
curl -fsSL https://raw.githubusercontent.com/YOURNAME/peer-bakhsh-welfare/main/deploy/setup.sh -o setup.sh   # public repo
# private repo: copy deploy/setup.sh with scp instead
bash setup.sh https://github.com/YOURNAME/peer-bakhsh-welfare.git welfare.example.com
```
The script installs Node 20 and nginx, runs the app as a service, enables the firewall, gets a free HTTPS certificate (if you gave a domain), and sets nightly backups (14 days) in `/var/backups/peer-bakhsh`.
At the end it prints the staff logins. Copy them, then `rm /var/lib/peer-bakhsh/FIRST_RUN_CREDENTIALS.txt`.

## 4. Update later
Push to GitHub, then on the server: `bash /opt/peer-bakhsh/deploy/update.sh` (it backs up first).

## 5. Before real families use it
- `OTP_MODE=dev` shows login codes on screen. That is for testing only. For real use set `OTP_MODE=staff` in `/etc/systemd/system/peer-bakhsh.service`, then `systemctl daemon-reload && systemctl restart peer-bakhsh`. In staff mode applicant OTPs are relayed by helpline staff from the outbox. **Staff 2FA needs an authenticator-app (TOTP) step first** (next task), otherwise staff cannot receive their own code.
- Change all first-run passwords, delete the credentials file, and test restoring a backup once.
- Useful: `systemctl status peer-bakhsh`, `journalctl -u peer-bakhsh -f`, data in `/var/lib/peer-bakhsh`.
