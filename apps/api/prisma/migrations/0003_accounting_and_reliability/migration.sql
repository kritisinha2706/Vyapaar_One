-- 0003_accounting_and_reliability
-- PostgreSQL 14+ DDL for Database.md group 05 (Accounting and reliability).
-- Uses built-in gen_random_uuid(), composite (company_id, parent_id) FKs to block cross-company links,
-- numeric(20,2) for INR, numeric(20,6) for rates/quantities, DATE for business dates, timestamptz for instants.

-- ---------------------------------------------------------------------------
-- 05 · Accounting and reliability
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS invoices (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id           UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  party_id             UUID NOT NULL,
  number               TEXT NOT NULL,
  currency             TEXT NOT NULL DEFAULT 'INR',
  total                NUMERIC(20, 2) NOT NULL CHECK (total > 0),
  state                TEXT NOT NULL,
  external_voucher_key TEXT,
  issued_on            DATE NOT NULL,
  due_on               DATE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  version              INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, number),
  CHECK (due_on IS NULL OR due_on >= issued_on),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_external_voucher_key
  ON invoices (company_id, external_voucher_key)
  WHERE external_voucher_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS invoice_lines (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  invoice_id UUID NOT NULL,
  variant_id UUID NOT NULL,
  quantity   NUMERIC(20, 6) NOT NULL CHECK (quantity > 0),
  unit       TEXT NOT NULL,
  rate       NUMERIC(20, 6) NOT NULL CHECK (rate >= 0),
  amount     NUMERIC(20, 2) NOT NULL CHECK (amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, invoice_id) REFERENCES invoices (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, variant_id) REFERENCES variants (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS invoice_links (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  invoice_line_id  UUID NOT NULL,
  dispatch_line_id UUID NOT NULL,
  allocated_qty    NUMERIC(20, 6) NOT NULL CHECK (allocated_qty > 0),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, invoice_line_id) REFERENCES invoice_lines (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, dispatch_line_id) REFERENCES dispatch_lines (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS payments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  party_id     UUID NOT NULL,
  amount       NUMERIC(20, 2) NOT NULL CHECK (amount > 0),
  method       TEXT NOT NULL,
  received_on  DATE NOT NULL,
  external_ref TEXT,
  state        TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  version      INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_external_ref
  ON payments (company_id, external_ref)
  WHERE external_ref IS NOT NULL;

CREATE TABLE IF NOT EXISTS payment_allocations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  payment_id  UUID NOT NULL,
  invoice_id  UUID NOT NULL,
  amount      NUMERIC(20, 2) NOT NULL CHECK (amount > 0),
  reversal_of UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  CHECK (reversal_of IS NULL OR reversal_of <> id),
  FOREIGN KEY (company_id, payment_id) REFERENCES payments (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, invoice_id) REFERENCES invoices (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, reversal_of) REFERENCES payment_allocations (company_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_allocations_reversal_of
  ON payment_allocations (company_id, reversal_of)
  WHERE reversal_of IS NOT NULL;

CREATE OR REPLACE FUNCTION prevent_payment_allocation_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'payment_allocations is append-only; % is not permitted', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_payment_allocations_append_only ON payment_allocations;
CREATE TRIGGER trg_payment_allocations_append_only
  BEFORE UPDATE OR DELETE ON payment_allocations
  FOR EACH ROW
  EXECUTE FUNCTION prevent_payment_allocation_mutation();

DROP TRIGGER IF EXISTS trg_payment_allocations_no_truncate ON payment_allocations;
CREATE TRIGGER trg_payment_allocations_no_truncate
  BEFORE TRUNCATE ON payment_allocations
  FOR EACH STATEMENT
  EXECUTE FUNCTION prevent_payment_allocation_mutation();

CREATE TABLE IF NOT EXISTS posting_jobs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  entity_kind       TEXT NOT NULL,
  entity_id         UUID NOT NULL,
  revision          INTEGER NOT NULL CHECK (revision >= 1),
  correlation_ref   TEXT NOT NULL,
  immutable_payload JSONB NOT NULL,
  digest            TEXT NOT NULL,
  state             TEXT NOT NULL,
  attempts          INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  lease_until       TIMESTAMPTZ,
  confirmed_ref     TEXT,
  prepared_by       UUID NOT NULL,
  approved_by       UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  version           INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, entity_kind, entity_id, revision),
  UNIQUE (company_id, correlation_ref),
  CHECK (approved_by IS NULL OR approved_by <> prepared_by),
  FOREIGN KEY (company_id, prepared_by) REFERENCES memberships (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, approved_by) REFERENCES memberships (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS command_results (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  actor_ref      TEXT NOT NULL,
  operation      TEXT NOT NULL,
  command_key    TEXT NOT NULL,
  request_digest TEXT NOT NULL,
  response_code  INTEGER NOT NULL,
  response_body  JSONB NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, actor_ref, operation, command_key)
);

CREATE TABLE IF NOT EXISTS outbox (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  event_key    TEXT NOT NULL,
  topic        TEXT NOT NULL,
  entity_id    UUID NOT NULL,
  revision     INTEGER NOT NULL CHECK (revision >= 1),
  available_at TIMESTAMPTZ NOT NULL,
  processed_at TIMESTAMPTZ,
  attempts     INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, event_key)
);

CREATE INDEX IF NOT EXISTS idx_outbox_pending_available
  ON outbox (company_id, available_at)
  WHERE processed_at IS NULL;
