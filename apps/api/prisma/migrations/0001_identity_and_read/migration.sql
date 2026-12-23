-- 0001_identity_and_read
-- PostgreSQL 14+ DDL for Database.md groups 01 (Identity & access) and 02 (Read model).
-- Uses built-in gen_random_uuid(), composite (company_id, parent_id) FKs to block cross-company links,
-- numeric(20,2) for INR, numeric(20,6) for quantities, DATE for business dates, timestamptz for instants.

DO $$
BEGIN
  CREATE TYPE role_kind AS ENUM ('OWNER', 'ADMIN', 'ACCOUNTANT', 'YARD', 'SALES', 'DEALER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- ---------------------------------------------------------------------------
-- 01 · Identity and access
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS companies (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code         TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  time_zone    TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  currency     TEXT NOT NULL DEFAULT 'INR',
  active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  version      INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1)
);

CREATE TABLE IF NOT EXISTS users (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_subject TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  disabled_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  version      INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1)
);

CREATE TABLE IF NOT EXISTS memberships (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  user_id       UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  role          role_kind NOT NULL,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  all_locations BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  version       INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, user_id, role)
);

CREATE TABLE IF NOT EXISTS branches (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  code       TEXT NOT NULL,
  name       TEXT NOT NULL,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version    INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, code)
);

CREATE TABLE IF NOT EXISTS godowns (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  branch_id  UUID NOT NULL,
  code       TEXT NOT NULL,
  name       TEXT NOT NULL,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version    INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, code),
  FOREIGN KEY (company_id, branch_id) REFERENCES branches (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS membership_godowns (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  membership_id UUID NOT NULL,
  godown_id     UUID NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, membership_id, godown_id),
  FOREIGN KEY (company_id, membership_id) REFERENCES memberships (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------------
-- 02 · Read model (parties defined before party_access per Database.md)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS parties (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  code       TEXT NOT NULL,
  legal_name TEXT NOT NULL,
  kind       TEXT NOT NULL,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version    INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, code)
);

CREATE TABLE IF NOT EXISTS party_access (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  membership_id UUID NOT NULL,
  party_id      UUID NOT NULL,
  relationship  TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, membership_id, party_id, relationship),
  FOREIGN KEY (company_id, membership_id) REFERENCES memberships (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id) ON DELETE RESTRICT
);

-- Append-only audit log
CREATE TABLE IF NOT EXISTS audit_events (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  actor_kind     TEXT NOT NULL,
  actor_ref      TEXT NOT NULL,
  action         TEXT NOT NULL,
  target_type    TEXT NOT NULL,
  target_id      TEXT NOT NULL,
  request_id     TEXT NOT NULL,
  reason         TEXT,
  redacted_delta JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);

CREATE INDEX IF NOT EXISTS idx_audit_events_company_target_time
  ON audit_events (company_id, target_type, target_id, created_at);

CREATE OR REPLACE FUNCTION prevent_audit_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only; % is not permitted', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_events_append_only ON audit_events;
CREATE TRIGGER trg_audit_events_append_only
  BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_event_mutation();

DROP TRIGGER IF EXISTS trg_audit_events_no_truncate ON audit_events;
CREATE TRIGGER trg_audit_events_no_truncate
  BEFORE TRUNCATE ON audit_events
  FOR EACH STATEMENT
  EXECUTE FUNCTION prevent_audit_event_mutation();

CREATE TABLE IF NOT EXISTS connectors (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id           UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  external_company_key TEXT NOT NULL,
  device_label         TEXT NOT NULL,
  credential_ref       TEXT NOT NULL,
  mode                 TEXT NOT NULL,
  last_seen_at         TIMESTAMPTZ,
  revoked_at           TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  version              INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_connectors_active_binding
  ON connectors (company_id, external_company_key, device_label)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS import_batches (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id         UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  external_batch_key TEXT NOT NULL,
  digest             TEXT NOT NULL,
  source_cutoff      TIMESTAMPTZ NOT NULL,
  business_date      DATE NOT NULL,
  status             TEXT NOT NULL CHECK (status IN ('pending', 'published', 'rejected')),
  connector_id       UUID,
  failure_code       TEXT,
  published_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  version            INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, external_batch_key),
  FOREIGN KEY (company_id, connector_id) REFERENCES connectors (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS current_snapshots (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL UNIQUE REFERENCES companies (id) ON DELETE RESTRICT,
  batch_id   UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version    INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, batch_id) REFERENCES import_batches (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS variants (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  sku          TEXT NOT NULL,
  brand        TEXT NOT NULL,
  category     TEXT NOT NULL,
  grade        TEXT,
  diameter_mm  NUMERIC(20, 6),
  length_mm    NUMERIC(20, 6),
  thickness_mm NUMERIC(20, 6),
  base_unit    TEXT NOT NULL,
  active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  version      INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, sku)
);

CREATE TABLE IF NOT EXISTS external_maps (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  entity_kind  TEXT NOT NULL,
  external_key TEXT NOT NULL,
  local_id     UUID NOT NULL,
  verified_by  TEXT,
  verified_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  version      INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, entity_kind, external_key)
);

CREATE TABLE IF NOT EXISTS snapshot_stock (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  batch_id     UUID NOT NULL,
  godown_id    UUID NOT NULL,
  variant_id   UUID NOT NULL,
  quantity     NUMERIC(20, 6) NOT NULL,
  unit         TEXT NOT NULL,
  source_label TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, batch_id, godown_id, variant_id),
  FOREIGN KEY (company_id, batch_id) REFERENCES import_batches (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, variant_id) REFERENCES variants (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS snapshot_bills (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  batch_id     UUID NOT NULL,
  party_id     UUID NOT NULL,
  bill_key     TEXT NOT NULL,
  reference    TEXT NOT NULL,
  invoice_date DATE NOT NULL,
  due_date     DATE,
  open_amount  NUMERIC(20, 2) NOT NULL CHECK (open_amount >= 0),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, batch_id, party_id, bill_key),
  FOREIGN KEY (company_id, batch_id) REFERENCES import_batches (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_snapshot_bills_aging
  ON snapshot_bills (company_id, batch_id, party_id, due_date);

CREATE TABLE IF NOT EXISTS snapshot_totals (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  batch_id     UUID NOT NULL,
  sales        NUMERIC(20, 2) NOT NULL CHECK (sales >= 0),
  purchases    NUMERIC(20, 2) NOT NULL CHECK (purchases >= 0),
  period_start DATE NOT NULL,
  period_end   DATE NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, batch_id),
  CHECK (period_end >= period_start),
  FOREIGN KEY (company_id, batch_id) REFERENCES import_batches (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS statement_rows (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id         UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  batch_id           UUID NOT NULL,
  party_id           UUID NOT NULL,
  external_entry_key TEXT NOT NULL,
  posted_date        DATE NOT NULL,
  sequence           INTEGER NOT NULL,
  debit              NUMERIC(20, 2) NOT NULL DEFAULT 0,
  credit             NUMERIC(20, 2) NOT NULL DEFAULT 0,
  reference          TEXT NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, batch_id, party_id, posted_date, sequence, external_entry_key),
  CHECK (debit >= 0 AND credit >= 0),
  FOREIGN KEY (company_id, batch_id) REFERENCES import_batches (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS statement_openings (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  batch_id       UUID NOT NULL,
  party_id       UUID NOT NULL,
  as_of          DATE NOT NULL,
  signed_balance NUMERIC(20, 2) NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, batch_id, party_id, as_of),
  FOREIGN KEY (company_id, batch_id) REFERENCES import_batches (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS import_issues (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  batch_id     UUID,
  kind         TEXT NOT NULL,
  external_key TEXT,
  field        TEXT,
  code         TEXT NOT NULL,
  safe_detail  TEXT NOT NULL,
  resolved_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, batch_id) REFERENCES import_batches (company_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_import_issues_company_batch_code
  ON import_issues (company_id, batch_id, code);
