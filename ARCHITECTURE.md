# Peer Bakhsh Welfare — System Architecture & Roadmap

Source of truth: `Peer_Bakhsh_Welfare_Digital_System_Urdu.pdf` (section numbers below refer to it).
Constraint added by the client: **no external API integrations** (no AI API, no SMS/WhatsApp API, no payment gateway). Everything below works with local logic, manual recording, or a service-layer slot that can be filled later.

## 1. Principles (enforced in code, not just in text)

| Principle | Where it is enforced |
|---|---|
| Software advises, humans decide (§1, §6, §16) | `server/screening.js` only returns score/priority/flags. Only `decide()` in `server/index.js` changes eligibility, and it requires role `approver`/`super_admin`, a written reason, and records who/when/why. |
| Verification before approval (§6) | Approval is refused (`verification_required`) until a call is logged as *verified* or a visit is recommended *verified*. A written override is allowed but is flagged in the decision log and audit log. |
| Two-person approval option (§6) | Setting `rules.twoPersonApproval`. First approver → `pending_second_approval`; the same user cannot give the second approval. |
| Dignity & privacy (§20) | No public list of beneficiaries exists in the API at all. Public stats are aggregate. Status lookup needs mobile + OTP and returns only a polite message. Store copy says “member price”. |
| Full audit (§14, §20) | Hash-chained append-only log (`store.audit`) of logins, views of files/documents, changes, approvals. `GET /api/admin/audit` re-verifies the chain. |
| Least privilege (§14) | `PERMS` map: verifiers see only assigned files; helpline sees no personal file; cashier/store/accountant/technical roles exist but have no Phase 1 access. |

## 2. Stack

| Layer | Phase 1 (what is in this repo) | Production target |
|---|---|---|
| Client | Vanilla ES-module PWA (no build step): hash router, bilingual i18n, IndexedDB, service worker | Same code can move to Next.js/React later; the API is framework-neutral |
| API | Node 18+ `http`, zero dependencies | Node (Fastify/Express) or FastAPI — same routes |
| Data | JSON file with atomic writes (`server/store.js`) | **PostgreSQL** — schema in `db/schema.sql`, every collection maps to a table |
| Files | `data/uploads/` (authenticated download only, no static URL) | Private object storage, same access rule |
| OTP | `services.otp` — demo code shown on screen (`OTP_MODE=dev`) or relayed by staff (`OTP_MODE=staff`) | Swap in an SMS gateway adapter |
| Messages | `services.notifier` — outbox; a person taps WhatsApp/SMS links and marks “sent” | Swap in a sender that drains the outbox |
| Scoring | Transparent rules in `screening.js` (`rules-v1`) | Optional local model later; must keep logged reasons |
| OCR | Not in Phase 1: applicant confirms typed CNIC against the photo (`docReader` slot exists) | Local/offline OCR or an API, if the organisation later allows it |
| Payments | Phase 4: manual recording + receipt | Gateway adapter if/when merchant accounts exist |

## 3. Roles & permissions (§14)

`super_admin` (all) · `approver` (decide, assign, people, audit, tickets, outbox) · `verifier` (assigned files only: call, visit) · `helpline` (limited list, tickets, outbox, assisted entry) · `cashier`, `store_manager`, `accountant`, `technical` (defined now, tools arrive in Phases 2–4). Login = password + second code (mandatory for all staff in Phase 1). Idle auto-lock 15 min. Session list with revoke (lost-device handling); disabling a user revokes all sessions.

## 4. Database overview (details: `db/schema.sql`)

Phase 1 tables: `users`, `sessions`, `applicants/applications`, `application_docs`, `calls`, `visits`, `decisions`, `timeline_events`, `outbox_messages`, `tickets`, `volunteers`, `audit_log`, `settings`.
Later phases add: `cards`, `items`, `stock_batches`, `stock_movements`, `sales`, `sale_lines`, `shifts`, `suppliers`, `purchase_orders`, `grn`, `funds`, `ledger_entries`, `donors`, `donations`, `ro_plants`, `plant_readings`, `wells`, `cleanup_drives`, `devices`, `sync_log` (names listed in the schema file).

## 5. Screening rules (`rules-v1`, max 100, advisory)

Income per person vs. a configurable ceiling (35) · dependents: children+elderly (15) · vulnerability: widow/orphan/disability/chronic illness, capped (25) · earners (10) · rented home + debt (10) · urgency (5). Only household/economic facts are used — never religion, ethnicity, region or name. Each factor is stored with a bilingual explanation. Flags (not scored): same phone, same address, earlier CNIC, reference = applicant, inconsistent counts, missing documents, claim without proof.
Hard rule outside scoring: **one CNIC = one active application** (§5), enforced at submit; the response only reveals the old reference if the same verified mobile owns it (prevents probing other people's CNICs).

## 6. Offline & sync design (§4)

Phase 1 (built):
- Service worker caches the app shell (stale-while-revalidate) and `/api/public/*` (network-first). Personal API calls are never cached.
- IndexedDB `drafts`: the application wizard autosaves every field + step.
- IndexedDB `outbox`: writes that can happen offline (application submit, field visit, contact/volunteer/pledge forms) are queued with a UUID, replayed in order on `online`, on a 30 s timer, and on a Background Sync tick. 2xx → removed; network error → retry; 4xx → kept as “rejected” and shown to the user (never silently lost).
- Idempotency: field visits carry a `clientId`; a retry after a dropped response cannot duplicate.
- A fixed bar shows “offline” and the number of items waiting to sync.
- Needs internet (by design, §4): sending/receiving OTP.

Phase 2 (built) adds on top of the same outbox: per-device bill series (`A-0001`, `B-0001`), local encrypted store (WebCrypto AES-GCM key derived from the cashier PIN, auto-lock), server-side oversell detection → “negative stock” alert on sync, monthly-quota check against last synced state then re-verified on sync, remote wipe flag checked on every sync, daily-sync reminder (browser storage is limited).

## 7. Security checklist (§20)

Implemented: scrypt password hashes · 2-step staff login · login lockout (5 tries/15 min) · OTP rate limit + attempt limit · per-role permission checks on every route · documents served only through an authenticated endpoint with `no-store` · magic-byte check on uploads · size limits · CSP + nosniff headers · audit chain · session revoke · idle lock · output escaping (auto-escaping `html` tag).
Deploy-time: run behind HTTPS (reverse proxy), encrypted disk/backups, daily backup + restore test, retention policy, set `OTP_MODE`, delete `FIRST_RUN_CREDENTIALS.txt` after first login.

## 8. Phased plan

| Phase | Scope | Status |
|---|---|---|
| **1** | Public site (bilingual), apply + OTP + status, verification workflow, committee console, RBAC, audit, outbox, offline drafts/queue | **Built, tested** |
| **2** | QR card (signed token + photo + status + quota), POS sales, returns, shifts, stock, thermal-print receipts, offline POS | **Built, tested** |
| 3 | Purchasing, suppliers, GRN, accounts, fund segregation, reports, helpline ticket workflow (SLA, surveys, FAQ) | |
| 4 | Donation recording + PDF receipts, RO/wells/sanitation module, rule-based helpers (stock demand hints, report summaries, ticket routing), public transparency reports | |
| 5 | Pilot, staff training, data import, PostgreSQL cut-over, hardening | |

## 9. Items needed from the organisation (§26)

Logo/colours · helpline numbers & hours · store address/hours/discount rule and monthly limits · who verifies (volunteers/staff) and how many · eligibility criteria (to tune the income reference) · item list with prices (Excel) · donation account details · domain/hosting choice.

## 10. Phase 2 design notes (as built)

**Card.** `PB1.<cardNo>.<sig>`; `sig` = first 8 bytes of HMAC-SHA256(per-card secret, cardNo|memberId), base32 (13 chars). The QR holds only this token — no name, CNIC or phone. The manual fallback is cardNo + the first 6 chars of `sig` (printed as `ABC-DEF`). The card starts as *pending handover*; staff activate it after checking the original CNIC (last 4 digits) and taking a photo. Suspend / reactivate / lost / replace are **committee/admin decisions with a written reason**, audited; the member only ever sees a polite message. Store staff can only *raise a concern*, which becomes an alert for the committee.

**Offline verification.** `GET /api/pos/bootstrap` gives the device the item list and a card roster of `{cardNo, name, status, validUntil, sha256(sig), sha256(code6), monthly usage}` — hashes, never the secret or CNIC. The POS hashes what it scans and compares. Cards paused/renewed on the server reach a device on its next refresh (auto every 2 min when online and idle, or the ⟳ button). Cards are always re-validated at sync time using the card's *status history at the sale's timestamp*, so a sale made before a suspension is not flagged, one made after is.

**Device vault.** Items, roster and recent bills are stored in IndexedDB encrypted with AES-GCM; the key is PBKDF2(PIN, 150k iterations). Wrong-PIN attempts back off exponentially. Bill counter, shift totals and device id are non-personal and kept outside the vault so a remote wipe cannot cause duplicate bill numbers. 5 minutes idle locks the POS. Queued events in the outbox contain card number + member ID + item lines only (no names/CNIC) and are removed as soon as they sync.

**Sync.** One endpoint (`POST /api/pos/sync`) takes `sale | return | shift_open | shift_close` events, each with a client UUID (idempotent), processed in order. Invalid events return 422 and are kept on the device under *Needs attention* — never silently dropped. Sales are never blocked by the server; instead alerts are raised: `oversold`, `quota_exceeded`, `card_invalid`, `price_mismatch`, `duplicate_bill`, `cash_difference`, `return_review`, `shift_not_closed`, `card_concern`. Bill numbers are `<device series>-<seq>`, so two offline tablets can never collide.

**Stock.** Batches with optional expiry, FIFO consumption (earliest expiry first), movements ledger (receive / sale / return / correction / damaged). Corrections and write-offs require a note. Negative stock is allowed (a sale already happened) and shown as an alert + red quantity.

**Money.** Member price = item.memberPrice, else list price − store.discountPercent. Optional monthly spend cap and per-item monthly limits (enforced on the device from cached usage, re-verified on the server). Payment methods: cash, or “other (recorded manually)” — no gateway. Shift close compares counted cash with float + cash sales − cash refunds.

**Advisory only.** The daily report lists simple patterns (3+ purchases a day, 2+ counters, ≥90 % of cap). They are counts for a human to look at, never actions.

## 11. Phase 3 design notes (as built)
- **Funds ledger**: single-entry, append-only. Funds are separate; zakat and fitrana are *restricted* (no transfer out, no purchases unless the committee enables it). Expenses cannot overdraw a fund. Corrections are reversal entries (`voidOf`/`reversedBy`). `lockedUntil` closes a period. Transfers, voids and settings need `acct.approve`.
- **Purchasing**: PO draft → pending_approval (if total > threshold) → ordered → partial/received; the creator cannot approve. GRN adds only good quantity to stock at weighted-average cost, flags `damaged_goods` / `price_variance`, creates a supplier bill. Supplier returns create credit notes.
- **Helpline**: open/in_progress/waiting/resolved/closed; SLA from settings (half for high priority); resolving needs a public reply; the survey code goes to the outbox for a person to send; rating <=2 reopens as high priority. `suggest()` is rule-based advice only. Public lookup needs ticket no + phone, is throttled, and never shows internal notes.
- **No external APIs**: replies/surveys go to the outbox (WhatsApp/SMS links opened by staff). Payments are manual records.
- Next (Phase 4): donations & receipts, RO/wells/sanitation, transparency reports.
