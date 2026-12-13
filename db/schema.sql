-- Peer Bakhsh Welfare — PostgreSQL schema (target for the Phase 1 JSON store; same shapes).
-- Phase 1 tables are complete. Later-phase tables are listed at the bottom as the agreed design.

CREATE TYPE role_t AS ENUM ('super_admin','approver','verifier','cashier','store_manager','accountant','helpline','technical');
CREATE TYPE app_status_t AS ENUM ('received','under_review','info_required','scheduled','pending_second_approval','approved','rejected');

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text UNIQUE NOT NULL, name text NOT NULL, role role_t NOT NULL,
  mobile text, password_hash text NOT NULL, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
  id text PRIMARY KEY,                       -- sha256 of bearer token
  kind text NOT NULL CHECK (kind IN ('admin','applicant')),
  user_id uuid REFERENCES users, mobile text, device text, ip inet,
  created_at timestamptz DEFAULT now(), expires_at timestamptz NOT NULL, revoked boolean DEFAULT false
);

CREATE TABLE applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text UNIQUE NOT NULL,                  -- PB-A-000001
  status app_status_t NOT NULL DEFAULT 'received',
  channel text NOT NULL CHECK (channel IN ('online','staff')), created_by uuid REFERENCES users,
  -- applicant
  full_name text NOT NULL, guardian_name text NOT NULL, cnic char(13) NOT NULL, dob date NOT NULL,
  mobile text NOT NULL, marital_status text NOT NULL,
  -- address
  address_text text NOT NULL, area text NOT NULL, lat double precision, lng double precision,
  -- family
  family_size int NOT NULL, children int NOT NULL, elderly int NOT NULL, widows int NOT NULL,
  orphans int NOT NULL, disabled int NOT NULL, chronic_illness boolean NOT NULL,
  -- economy / needs
  monthly_income int NOT NULL, earners int NOT NULL, income_source text, housing text NOT NULL, debt bigint NOT NULL,
  need_items text[] NOT NULL, need_emergency boolean NOT NULL, need_note text,
  references_json jsonb NOT NULL,            -- 1–2 {name, phone, relation}
  consent_at timestamptz NOT NULL, consent_taken_by uuid REFERENCES users,
  -- advisory screening (never decisive)
  screening jsonb NOT NULL,                  -- {version, score, priority, factors[], flags[]}
  assignee_id uuid REFERENCES users, pending_approval jsonb, info_request jsonb,
  reapplication boolean DEFAULT false,
  beneficiary_id text UNIQUE, card_status text, next_review_at timestamptz,
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
);
-- one CNIC = one active application
CREATE UNIQUE INDEX one_active_application_per_cnic ON applications (cnic) WHERE status <> 'rejected';
CREATE INDEX ON applications (mobile); CREATE INDEX ON applications (status, created_at); CREATE INDEX ON applications (assignee_id);

CREATE TABLE application_docs (
  id uuid PRIMARY KEY, application_id uuid NOT NULL REFERENCES applications,
  type text NOT NULL, mime text NOT NULL, size int NOT NULL, storage_key text NOT NULL,
  verified boolean DEFAULT false, uploaded_at timestamptz DEFAULT now()
);
CREATE TABLE calls (
  id uuid PRIMARY KEY, application_id uuid NOT NULL REFERENCES applications, by_user uuid NOT NULL REFERENCES users,
  at timestamptz DEFAULT now(), with_party text NOT NULL, outcome text NOT NULL, duration_sec int, notes text, checklist jsonb
);
CREATE TABLE visits (
  id uuid PRIMARY KEY, client_id text UNIQUE,   -- idempotency key for offline retries
  application_id uuid NOT NULL REFERENCES applications, by_user uuid NOT NULL REFERENCES users,
  captured_at timestamptz, at timestamptz DEFAULT now(), gps jsonb, checklist jsonb, notes text,
  recommendation text NOT NULL CHECK (recommendation IN ('verified','suspicious','reject')), photo_doc_ids uuid[]
);
CREATE TABLE decisions (
  id uuid PRIMARY KEY, application_id uuid NOT NULL REFERENCES applications, by_user uuid NOT NULL REFERENCES users,
  action text NOT NULL, stage text, reason text NOT NULL, category text, override boolean DEFAULT false, at timestamptz DEFAULT now()
);
CREATE TABLE timeline_events (id bigserial PRIMARY KEY, application_id uuid NOT NULL REFERENCES applications, at timestamptz DEFAULT now(), type text, by_user uuid REFERENCES users, text text);

CREATE TABLE outbox_messages (   -- notifications waiting for a person (or later a gateway) to send
  id uuid PRIMARY KEY, at timestamptz DEFAULT now(), to_number text, channel text, template text, ref text,
  body_ur text, body_en text, status text DEFAULT 'queued', sent_by text, sent_at timestamptz
);
CREATE TABLE tickets (
  id uuid PRIMARY KEY, no text UNIQUE, at timestamptz DEFAULT now(), type text, name text, phone text, message text,
  status text DEFAULT 'open', priority text DEFAULT 'normal', assignee uuid REFERENCES users, notes jsonb DEFAULT '[]'
);
CREATE TABLE volunteers (id uuid PRIMARY KEY, at timestamptz DEFAULT now(), name text, phone text, area text, skills text, status text DEFAULT 'new');
CREATE TABLE settings (key text PRIMARY KEY, value jsonb NOT NULL);

-- tamper-evident log: each row hashes the previous one
CREATE TABLE audit_log (
  seq bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid, actor_name text, actor_role text, action text NOT NULL, entity text, entity_id text,
  meta jsonb, ip inet, prev_hash text NOT NULL, hash text NOT NULL
);
REVOKE UPDATE, DELETE ON audit_log FROM PUBLIC;   -- append-only for the app role

-- ===== Phase 2 (built; JSON collections cards, items, batches, movements, sales, returns, shifts, devices, alerts) =====
CREATE TABLE cards (no text PRIMARY KEY, beneficiary_id text NOT NULL REFERENCES applications(beneficiary_id), secret bytea NOT NULL,
  status text NOT NULL CHECK (status IN ('pending_handover','active','suspended','lost','replaced')), issued_at timestamptz, valid_until timestamptz,
  handover_at timestamptz, handover_by uuid REFERENCES users, photo_doc_id uuid);
CREATE TABLE card_history (id bigserial PRIMARY KEY, card_no text REFERENCES cards, at timestamptz DEFAULT now(), action text, to_status text, by_user uuid, reason text);
CREATE TABLE items (id uuid PRIMARY KEY, sku text UNIQUE, barcode text UNIQUE, name_en text NOT NULL, name_ur text, category text, unit text, cost numeric(12,2), price numeric(12,2) NOT NULL,
  member_price numeric(12,2), min_stock numeric(12,3) DEFAULT 0, monthly_limit_qty numeric(12,3) DEFAULT 0, qty numeric(12,3) DEFAULT 0, active boolean DEFAULT true);
CREATE TABLE stock_batches (id uuid PRIMARY KEY, item_id uuid REFERENCES items, qty numeric(12,3), remaining numeric(12,3), expiry date, cost numeric(12,2), at timestamptz DEFAULT now());
CREATE TABLE stock_movements (id uuid PRIMARY KEY, item_id uuid REFERENCES items, qty numeric(12,3), reason text, note text, by_name text, at timestamptz DEFAULT now());
CREATE TABLE devices (id uuid PRIMARY KEY, name text, series char(2) UNIQUE NOT NULL, active boolean DEFAULT true, paired boolean DEFAULT false, pair_hash text, last_sync timestamptz, wipe boolean DEFAULT false);
CREATE TABLE shifts (id uuid PRIMARY KEY, client_id text UNIQUE, device_id uuid REFERENCES devices, cashier uuid REFERENCES users, opened_at timestamptz, opening_float numeric(12,2),
  status text, closed_at timestamptz, counted_cash numeric(12,2), expected_cash numeric(12,2), difference numeric(12,2), totals jsonb);
CREATE TABLE sales (id uuid PRIMARY KEY, client_id text UNIQUE NOT NULL, bill_no text NOT NULL, device_id uuid REFERENCES devices, shift_client_id text, cashier uuid REFERENCES users,
  at timestamptz NOT NULL, synced_at timestamptz DEFAULT now(), customer_type text CHECK (customer_type IN ('member','public')), card_no text REFERENCES cards, beneficiary_id text,
  subtotal numeric(12,2), discount numeric(12,2), total numeric(12,2), payment jsonb, flags text[]);
CREATE INDEX ON sales (bill_no); CREATE INDEX ON sales (card_no, at);
CREATE TABLE sale_lines (sale_id uuid REFERENCES sales, item_id uuid REFERENCES items, qty numeric(12,3), unit_price numeric(12,2), list_price numeric(12,2));
CREATE TABLE returns (id uuid PRIMARY KEY, client_id text UNIQUE, bill_no text, card_no text, at timestamptz, refund numeric(12,2), reason text, restock text, lines jsonb, by_user uuid REFERENCES users);
CREATE TABLE alerts (id uuid PRIMARY KEY, at timestamptz DEFAULT now(), type text, severity text, ref_type text, ref_id text, detail jsonb, status text DEFAULT 'open', resolved_by text, resolved_at timestamptz, note text);

-- ===== Later phases (design only) =====
-- Phase 2: cards(id, beneficiary_id, qr_secret, status, issued_at, expires_at, pin_hash) ·
--   items(id, barcode, name_ur, name_en, category, unit, cost, price, member_price, essential bool, min_stock) ·
--   stock_batches(item_id, qty, expiry) · stock_movements(item_id, qty, reason, ref, by, at) ·
--   sales(id, bill_no, device_series, branch, counter, cashier, customer_type, beneficiary_id, subtotal, discount, subsidy_cost, status) ·
--   sale_lines · payments(sale_id, method, amount) · shifts(open/close, expected, counted, diff) · devices(id, series, last_sync, wiped)
-- Phase 3 (BUILT, see server/accounts.js + helpline.js; JSON collections map 1:1): suppliers · purchase_orders · grn(+lines: ordered, received, damaged) · purchase_returns · funds(zakat,sadaqah,fitrana,general,project) · ledger_entries(fund, account, debit, credit, receipt_doc)
-- Phase 4: donors · donations(fund, amount, method, recorded_by, receipt_no) · ro_plants · plant_readings(tds, liters, served) · wells · cleanup_drives · faq

-- Phase 3 tables (as built):
--   supplier_bills(no, supplier_id, type bill|credit, po_no, grn_no, invoice_no, amount, paid, status open|partial|settled) · bill_payments(bill, ledger_entry, amount)
--   ledger(no, date, fund, kind income|expense|transfer_in|transfer_out, category, amount>0, voucher, note, by, ref(type,id), transfer_id, void_of, reversed_by)  -- append-only
--   settings.accounts(lockedUntil, purchaseApprovalAbove, allowRestrictedForPurchases, funds[key,nameEn,nameUr,restricted])
--   tickets(+ history[], public_replies[], notes[], survey(code,rating,comment), channel, hint) · faq(q/a en+ur, keywords, published, order)
