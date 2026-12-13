# Peer Bakhsh Welfare — Phases 1 + 2

**Phase 1:** public bilingual website (Urdu RTL / English LTR) · online application with OTP · status lookup · verification workflow · committee/admin console · RBAC · audit log · offline-capable PWA.
**Phase 2:** digital member card (signed QR) · offline-first POS · items & stock (batches/expiry, CSV import) · returns · shifts & cash count · alerts · devices (pairing, revoke, remote wipe) · daily report · thermal receipts.
**No external APIs, no npm dependencies.** Needs only Node 18+.

```bash
npm start                 # http://localhost:3000
```
On first start, staff accounts are created and their random passwords are printed once and saved to `data/FIRST_RUN_CREDENTIALS.txt` (delete that file after you have signed in and changed passwords in *Users & devices*).

Staff sign-in is `#/admin` (link in the footer). Roles created: `admin` (super admin), `committee1`, `committee2` (approvers), `verifier1`, `helpline1`.

## OTP / messages without any gateway
- `OTP_MODE=dev` (default): the code is shown on screen in a clearly labelled demo box — for testing.
- `OTP_MODE=staff`: the code is *not* shown; it appears in **Messages to send** so staff can read it to the caller. Use this when real people use the site and no SMS gateway exists yet.
- Every notification (received / approved / rejected / more info) goes to **Messages to send**: tap *WhatsApp* or *SMS* to open it on your phone, then *Mark sent*.

## Try the whole flow (5 minutes)
1. `#/apply` → enter a mobile, use the demo code → fill the 8 steps → submit (or switch the browser offline before submitting to see the queue).
2. `#/admin` as `committee1` → *Applications* → open it → see the advisory score, factors and flags.
3. Approval is refused until a call/visit is logged. Sign in as `verifier1` (private window) → log a verified call. Then approve as `committee1`.
4. *Settings* → turn on “two different approvers” and repeat; the same person cannot approve twice.
5. *Audit log* → every view/decision is there; the badge verifies the hash chain.

## Phase 2 quick tour (10 minutes)
1. Approve an application (see above). A **member card** is issued automatically (*pending handover*). The applicant sees it on `#/status` after OTP.
2. Sign in as `admin` → *Users* → create a `store_manager` and a `cashier` (password ≥ 10 chars). Sign in as the manager:
   - *Items & stock* → add items or **Import CSV** (columns: `sku,nameEn,nameUr,category,unit,cost,price,memberPrice,minStock,monthlyLimit,qty`).
   - *POS devices* → add a device (e.g. series `A`) → a one-time **pairing code** is shown.
   - *Member cards* → open the card → **Hand over**: enter the last 4 digits of the CNIC shown on the person's original ID, take a photo → card becomes *Active*. *Print card* gives a CR80 card.
   - *Settings* → monthly spend limit, receipt footer, member discount %.
3. Sign in as the cashier → **Open POS** (`#/pos`) → enter the pairing code → choose a 6-digit **device PIN** → open a shift → *Member card*: scan the QR with the camera (Chrome/Android), paste the code, or type card number + 6-letter code → sell → print receipt.
4. Turn off Wi-Fi and keep selling; the top bar shows “waiting to sync”. When the internet is back everything uploads in order. Stock, quotas and card validity are re-checked on the server; anything odd becomes an **Alert** (never a silent drop).
5. Close the shift with the counted cash; the manager sees expected vs counted in *Shifts & cash*, and the *Daily report*.
Committee/admin can **pause / reactivate / replace** a card (reason required; the member only sees a polite message).

## Phase 3 quick tour (10 minutes)
Sign in as `admin`, then:
1. **Suppliers → Purchase orders**: create an order. Above the approval threshold (Accounts → settings) a *different* person must approve.
2. **Receive goods**: good items go into stock (weighted-average cost), damaged items are flagged, a supplier bill is created.
3. **Payables**: record a payment from a fund. Zakat/fitrana are restricted and refused. Credit notes from supplier returns can be applied.
4. **Accounts / Ledger**: fund balances, entries, transfers (committee only), reversals (never edits), period lock, CSV export, post a closed POS shift into a fund.
5. **Helpline inbox**: SLA, assignment, public reply (queued in the outbox), resolve → feedback code; a low rating reopens the ticket for a human call-back. FAQ editor.
6. Public: `#/faq`, `#/ticket` (number + phone), `#/feedback`.

## Brand
Official logo and slogan ("Serving Humanity · خدمتِ انسانیت عبادت ہے · Care · Support · Empower") are used on the header, footer, hero, admin console, login screens, member card, receipts, browser tab icon (favicon), app icon (PWA) and link previews. Files: `public/img/logo-*.png`, `icon-*.png`, `favicon.ico`, original PDF in `public/img/logo-original.pdf`. Colours follow the logo: deep green `#0f5c3a`, gold `#d29a38`.
To change the slogan edit `tagline`, `slogan.line` and `top.msg` in `public/js/dict5.js`.

## Design (public site)
Water palette, Bricolage Grotesque + Instrument Sans (English) and Noto Nastaliq Urdu headings (needs internet once for Google Fonts, then the browser caches them).
The hero is a pointer-driven 3D water scene; programme cards tilt under the pointer; the member card flips on hover/tap. All motion switches off for people who prefer reduced motion.
Styles: `public/css/design.css` (on top of `app.css`), scenes: `public/js/art.js`, 3D: `public/js/fx.js`.
Photos: drop `ro.jpg`, `wells.jpg`, `safai.jpg`, `store.jpg` into `public/img/` (see the README there).

## Tests
Phase 3: `node tests/p3.test.js` (API) and `python3 tests/e2e_p3.py` (browser), alongside the earlier suites.
```bash
PORT=3111 DATA_DIR=/tmp/pb node server/index.js &
BASE=http://localhost:3111 CREDS=/tmp/pb/FIRST_RUN_CREDENTIALS.txt node tests/api.test.js          # Phase 1 API assertions
BASE=http://localhost:3111 CREDS=/tmp/pb/FIRST_RUN_CREDENTIALS.txt node tests/pos.test.js          # Phase 2 API assertions
BASE=http://localhost:3111 CREDS=/tmp/pb/FIRST_RUN_CREDENTIALS.txt python3 tests/e2e_browser.py     # needs playwright + Chrome (Phase 1)
BASE=http://localhost:3111 CREDS=/tmp/pb/FIRST_RUN_CREDENTIALS.txt python3 tests/e2e_pos.py         # Phase 2 (also needs opencv-python to decode the QR)
```

## Layout
```
server/   index.js (routes, RBAC, workflow) · pos.js (cards, items/stock, POS sync, shifts, alerts, reports) · screening.js (advisory rules) · store.js (data + audit chain) · services.js (OTP/notifier adapters) · validate.js
public/   (Phase 2: pos.js store_admin.js card.js qr.js receipt.js dict4.js)  index.html · css/app.css · sw.js · js/ app.js (router) public.js wizard.js admin.js util.js i18n.js dict*.js (Urdu+English text)
db/       schema.sql (PostgreSQL target)     docs: ARCHITECTURE.md
```
Content (helpline, store address/hours, discount %, impact figures, donation instructions) is edited in **Settings**; until set, the site shows “To be announced” instead of invented facts.
