-- 0004_integrity_hardening
-- Forward migration adding updated_at triggers on core mutable tables
-- and domain CHECK constraints on lifecycle status/state columns.

-- ---------------------------------------------------------------------------
-- 1. updated_at maintenance trigger
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_companies_set_updated_at ON companies;
CREATE TRIGGER trg_companies_set_updated_at
  BEFORE UPDATE ON companies
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_memberships_set_updated_at ON memberships;
CREATE TRIGGER trg_memberships_set_updated_at
  BEFORE UPDATE ON memberships
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_balances_set_updated_at ON balances;
CREATE TRIGGER trg_balances_set_updated_at
  BEFORE UPDATE ON balances
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_purchase_orders_set_updated_at ON purchase_orders;
CREATE TRIGGER trg_purchase_orders_set_updated_at
  BEFORE UPDATE ON purchase_orders
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_transfers_set_updated_at ON transfers;
CREATE TRIGGER trg_transfers_set_updated_at
  BEFORE UPDATE ON transfers
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_counts_set_updated_at ON counts;
CREATE TRIGGER trg_counts_set_updated_at
  BEFORE UPDATE ON counts
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_orders_set_updated_at ON orders;
CREATE TRIGGER trg_orders_set_updated_at
  BEFORE UPDATE ON orders
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_invoices_set_updated_at ON invoices;
CREATE TRIGGER trg_invoices_set_updated_at
  BEFORE UPDATE ON invoices
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_payments_set_updated_at ON payments;
CREATE TRIGGER trg_payments_set_updated_at
  BEFORE UPDATE ON payments
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_posting_jobs_set_updated_at ON posting_jobs;
CREATE TRIGGER trg_posting_jobs_set_updated_at
  BEFORE UPDATE ON posting_jobs
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Lifecycle status/state domain CHECK constraints
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  ALTER TABLE posting_jobs
    ADD CONSTRAINT chk_posting_jobs_state
    CHECK (state IN ('prepared', 'reviewed', 'submitted', 'confirmed', 'unknown', 'conflict', 'rejected'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE orders
    ADD CONSTRAINT chk_orders_status
    CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'PARTIAL', 'PARTIALLY_CANCELLED', 'DISPATCHED', 'CANCELLED', 'ON_HOLD'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE purchase_orders
    ADD CONSTRAINT chk_purchase_orders_status
    CHECK (status IN ('DRAFT', 'OPEN', 'PARTIAL', 'RECEIVED', 'CLOSED', 'CANCELLED'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE transfers
    ADD CONSTRAINT chk_transfers_status
    CHECK (status IN ('DRAFT', 'IN_TRANSIT', 'PARTIAL', 'RECEIVED', 'CANCELLED'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE counts
    ADD CONSTRAINT chk_counts_status
    CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE invoices
    ADD CONSTRAINT chk_invoices_state
    CHECK (state IN ('draft', 'issued', 'posted', 'void', 'cancelled'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE payments
    ADD CONSTRAINT chk_payments_state
    CHECK (state IN ('recorded', 'verified', 'allocated', 'reversed'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
