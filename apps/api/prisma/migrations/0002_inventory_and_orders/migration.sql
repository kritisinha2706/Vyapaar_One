-- 0002_inventory_and_orders
-- PostgreSQL 14+ DDL for Database.md groups 03 (Operational stock & purchasing) and 04 (Commerce).
-- Uses built-in gen_random_uuid(), composite (company_id, parent_id) FKs to block cross-company links,
-- numeric(20,2) for INR, numeric(20,6) for rates/quantities, DATE for business dates, timestamptz for instants.

-- ---------------------------------------------------------------------------
-- 03 · Operational stock and purchasing
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS lots (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  variant_id    UUID NOT NULL,
  batch_code    TEXT NOT NULL,
  received_date DATE NOT NULL,
  expiry_date   DATE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  version       INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, variant_id, batch_code),
  CHECK (expiry_date IS NULL OR expiry_date >= received_date),
  FOREIGN KEY (company_id, variant_id) REFERENCES variants (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS balances (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  godown_id  UUID NOT NULL,
  variant_id UUID NOT NULL,
  physical   NUMERIC(20, 6) NOT NULL DEFAULT 0,
  damaged    NUMERIC(20, 6) NOT NULL DEFAULT 0,
  reserved   NUMERIC(20, 6) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version    INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, godown_id, variant_id),
  CHECK (physical >= damaged AND damaged >= 0 AND reserved >= 0),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, variant_id) REFERENCES variants (company_id, id) ON DELETE RESTRICT
);

-- Append-only stock movement ledger
CREATE TABLE IF NOT EXISTS movements (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  godown_id       UUID NOT NULL,
  variant_id      UUID NOT NULL,
  lot_id          UUID,
  physical_delta  NUMERIC(20, 6) NOT NULL DEFAULT 0,
  damaged_delta   NUMERIC(20, 6) NOT NULL DEFAULT 0,
  reserved_delta  NUMERIC(20, 6) NOT NULL DEFAULT 0,
  kind            TEXT NOT NULL,
  source_line_key TEXT NOT NULL,
  event_key       TEXT NOT NULL,
  leg_number      INTEGER NOT NULL CHECK (leg_number >= 1),
  reversal_of     UUID,
  occurred_at     TIMESTAMPTZ NOT NULL,
  actor_id        UUID NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, event_key, leg_number),
  CHECK (reversal_of IS NULL OR reversal_of <> id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, variant_id) REFERENCES variants (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, lot_id) REFERENCES lots (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, reversal_of) REFERENCES movements (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, actor_id) REFERENCES memberships (company_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_movements_position_time
  ON movements (company_id, godown_id, variant_id, occurred_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_movements_reversal_of
  ON movements (company_id, reversal_of)
  WHERE reversal_of IS NOT NULL;

CREATE OR REPLACE FUNCTION prevent_movement_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'movements is append-only; % is not permitted', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_movements_append_only ON movements;
CREATE TRIGGER trg_movements_append_only
  BEFORE UPDATE OR DELETE ON movements
  FOR EACH ROW
  EXECUTE FUNCTION prevent_movement_mutation();

DROP TRIGGER IF EXISTS trg_movements_no_truncate ON movements;
CREATE TRIGGER trg_movements_no_truncate
  BEFORE TRUNCATE ON movements
  FOR EACH STATEMENT
  EXECUTE FUNCTION prevent_movement_mutation();

CREATE TABLE IF NOT EXISTS purchase_orders (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  supplier_id    UUID NOT NULL,
  destination_id UUID NOT NULL,
  number         TEXT NOT NULL,
  expected_on    DATE NOT NULL,
  status         TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  version        INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, number),
  FOREIGN KEY (company_id, supplier_id) REFERENCES parties (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, destination_id) REFERENCES godowns (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS purchase_lines (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  po_id       UUID NOT NULL,
  variant_id  UUID NOT NULL,
  ordered_qty NUMERIC(20, 6) NOT NULL CHECK (ordered_qty > 0),
  rate        NUMERIC(20, 6) NOT NULL CHECK (rate >= 0),
  unit        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  version     INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, po_id) REFERENCES purchase_orders (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, variant_id) REFERENCES variants (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS receipts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  po_id        UUID NOT NULL,
  supplier_doc TEXT NOT NULL,
  received_by  UUID NOT NULL,
  received_at  TIMESTAMPTZ NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  version      INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, po_id) REFERENCES purchase_orders (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, received_by) REFERENCES memberships (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS receipt_lines (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  receipt_id       UUID NOT NULL,
  purchase_line_id UUID NOT NULL,
  accepted         NUMERIC(20, 6) NOT NULL,
  damaged          NUMERIC(20, 6) NOT NULL,
  rejected         NUMERIC(20, 6) NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  CHECK (accepted >= 0 AND damaged >= 0 AND damaged <= accepted AND rejected >= 0),
  FOREIGN KEY (company_id, receipt_id) REFERENCES receipts (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, purchase_line_id) REFERENCES purchase_lines (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS transfers (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  source_id      UUID NOT NULL,
  destination_id UUID NOT NULL,
  status         TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  version        INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  CHECK (source_id <> destination_id),
  FOREIGN KEY (company_id, source_id) REFERENCES godowns (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, destination_id) REFERENCES godowns (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS transfer_lines (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  transfer_id   UUID NOT NULL,
  variant_id    UUID NOT NULL,
  shipped       NUMERIC(20, 6) NOT NULL,
  received      NUMERIC(20, 6) NOT NULL DEFAULT 0,
  loss_approved NUMERIC(20, 6) NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  version       INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  CHECK (shipped > 0 AND received >= 0 AND loss_approved >= 0 AND (received + loss_approved) <= shipped),
  FOREIGN KEY (company_id, transfer_id) REFERENCES transfers (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, variant_id) REFERENCES variants (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS counts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  godown_id   UUID NOT NULL,
  cutoff      TIMESTAMPTZ NOT NULL,
  counted_by  UUID NOT NULL,
  approved_by UUID,
  status      TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  version     INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  CHECK (approved_by IS NULL OR approved_by <> counted_by),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, counted_by) REFERENCES memberships (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, approved_by) REFERENCES memberships (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS count_lines (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  count_id   UUID NOT NULL,
  variant_id UUID NOT NULL,
  expected   NUMERIC(20, 6) NOT NULL,
  counted    NUMERIC(20, 6) NOT NULL CHECK (counted >= 0),
  reason     TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version    INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, count_id, variant_id),
  FOREIGN KEY (company_id, count_id) REFERENCES counts (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, variant_id) REFERENCES variants (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS returns (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  kind        TEXT NOT NULL,
  party_id    UUID NOT NULL,
  origin_ref  TEXT NOT NULL,
  received_at TIMESTAMPTZ,
  approved_by UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  version     INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, approved_by) REFERENCES memberships (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS return_lines (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  return_id         UUID NOT NULL,
  variant_id        UUID NOT NULL,
  original_line_ref TEXT NOT NULL,
  quantity          NUMERIC(20, 6) NOT NULL CHECK (quantity > 0),
  condition         TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, return_id) REFERENCES returns (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, variant_id) REFERENCES variants (company_id, id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------------
-- 04 · Commerce
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS price_lists (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  code       TEXT NOT NULL,
  name       TEXT NOT NULL,
  currency   TEXT NOT NULL DEFAULT 'INR',
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version    INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, code)
);

CREATE TABLE IF NOT EXISTS dealer_terms (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  party_id       UUID NOT NULL,
  limit_inr      NUMERIC(20, 2) NOT NULL CHECK (limit_inr >= 0),
  credit_days    INTEGER NOT NULL CHECK (credit_days >= 0),
  price_list_id  UUID NOT NULL,
  effective_from DATE NOT NULL,
  effective_to   DATE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  version        INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  CHECK (effective_to IS NULL OR effective_to >= effective_from),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, price_list_id) REFERENCES price_lists (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS addresses (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  party_id      UUID NOT NULL,
  label         TEXT NOT NULL,
  address_lines TEXT NOT NULL,
  locality      TEXT NOT NULL,
  state         TEXT NOT NULL,
  postal_code   TEXT NOT NULL,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  version       INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS prices (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  price_list_id UUID NOT NULL,
  variant_id    UUID NOT NULL,
  unit          TEXT NOT NULL,
  rate          NUMERIC(20, 6) NOT NULL CHECK (rate >= 0),
  starts_at     TIMESTAMPTZ NOT NULL,
  ends_at       TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  version       INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  FOREIGN KEY (company_id, price_list_id) REFERENCES price_lists (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, variant_id) REFERENCES variants (company_id, id) ON DELETE RESTRICT
);

-- shortcut: non-overlapping effective intervals enforced in service layer under lock until btree_gist exclusion is enabled
CREATE INDEX IF NOT EXISTS idx_prices_lookup
  ON prices (company_id, price_list_id, variant_id, unit, starts_at);

CREATE TABLE IF NOT EXISTS orders (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  number           TEXT NOT NULL,
  party_id         UUID NOT NULL,
  revision         INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  submitted_by     UUID NOT NULL,
  channel          TEXT NOT NULL,
  ship_to_snapshot JSONB NOT NULL,
  requested_date   DATE NOT NULL,
  freight_payer    TEXT NOT NULL,
  status           TEXT NOT NULL,
  approved_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  version          INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, number),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, submitted_by) REFERENCES memberships (company_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_orders_company_party_created
  ON orders (company_id, party_id, created_at);

CREATE TABLE IF NOT EXISTS order_lines (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  order_id          UUID NOT NULL,
  position          INTEGER NOT NULL CHECK (position >= 1),
  variant_id        UUID NOT NULL,
  ordered_qty       NUMERIC(20, 6) NOT NULL,
  approved_qty      NUMERIC(20, 6) NOT NULL DEFAULT 0,
  cancelled_qty     NUMERIC(20, 6) NOT NULL DEFAULT 0,
  unit              TEXT NOT NULL,
  rate_snapshot     NUMERIC(20, 6) NOT NULL CHECK (rate_snapshot >= 0),
  price_ref         TEXT NOT NULL,
  estimated_charges NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (estimated_charges >= 0),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  version           INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, order_id, position),
  CHECK (ordered_qty > 0 AND approved_qty >= 0 AND cancelled_qty >= 0),
  FOREIGN KEY (company_id, order_id) REFERENCES orders (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, variant_id) REFERENCES variants (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS reservations (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  order_line_id UUID NOT NULL,
  godown_id     UUID NOT NULL,
  allocated     NUMERIC(20, 6) NOT NULL,
  consumed      NUMERIC(20, 6) NOT NULL DEFAULT 0,
  released      NUMERIC(20, 6) NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  version       INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  CHECK (allocated >= 0 AND consumed >= 0 AND released >= 0 AND (consumed + released) <= allocated),
  FOREIGN KEY (company_id, order_line_id) REFERENCES order_lines (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_reservations_company_order_line
  ON reservations (company_id, order_line_id);

CREATE TABLE IF NOT EXISTS decisions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  order_id     UUID NOT NULL,
  revision     INTEGER NOT NULL CHECK (revision >= 1),
  kind         TEXT NOT NULL,
  outcome      TEXT NOT NULL,
  reviewer_id  UUID NOT NULL,
  amount_limit NUMERIC(20, 2) CHECK (amount_limit IS NULL OR amount_limit >= 0),
  reason       TEXT NOT NULL,
  decided_at   TIMESTAMPTZ NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, order_id) REFERENCES orders (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, reviewer_id) REFERENCES memberships (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS trips (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  godown_id     UUID NOT NULL,
  vehicle_no    TEXT NOT NULL,
  driver_ref    TEXT,
  gross_kg      NUMERIC(20, 6) CHECK (gross_kg IS NULL OR gross_kg >= 0),
  tare_kg       NUMERIC(20, 6) CHECK (tare_kg IS NULL OR tare_kg >= 0),
  dispatched_at TIMESTAMPTZ NOT NULL,
  confirmed_by  UUID NOT NULL,
  status        TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  version       INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  CHECK (gross_kg IS NULL OR tare_kg IS NULL OR gross_kg >= tare_kg),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, confirmed_by) REFERENCES memberships (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS dispatch_lines (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  trip_id        UUID NOT NULL,
  reservation_id UUID NOT NULL,
  qty_base       NUMERIC(20, 6) NOT NULL CHECK (qty_base > 0),
  measured_kg    NUMERIC(20, 6) CHECK (measured_kg IS NULL OR measured_kg >= 0),
  unit           TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, trip_id) REFERENCES trips (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, reservation_id) REFERENCES reservations (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS proofs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  storage_key TEXT NOT NULL,
  digest      TEXT NOT NULL,
  media_type  TEXT NOT NULL,
  byte_length BIGINT NOT NULL CHECK (byte_length >= 0),
  uploader_id UUID NOT NULL,
  owner_kind  TEXT NOT NULL,
  owner_ref   TEXT NOT NULL,
  verified_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  version     INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  UNIQUE (company_id, storage_key),
  FOREIGN KEY (company_id, uploader_id) REFERENCES memberships (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS deliveries (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  trip_id       UUID NOT NULL,
  confirmed_at  TIMESTAMPTZ NOT NULL,
  recipient_ref TEXT NOT NULL,
  proof_id      UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  version       INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, trip_id) REFERENCES trips (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, proof_id) REFERENCES proofs (company_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS delivery_lines (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  delivery_id      UUID NOT NULL,
  dispatch_line_id UUID NOT NULL,
  accepted         NUMERIC(20, 6) NOT NULL CHECK (accepted >= 0),
  disputed         NUMERIC(20, 6) NOT NULL DEFAULT 0 CHECK (disputed >= 0),
  reason           TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, delivery_id) REFERENCES deliveries (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, dispatch_line_id) REFERENCES dispatch_lines (company_id, id) ON DELETE RESTRICT
);
