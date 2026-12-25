CREATE TABLE IF NOT EXISTS dealer_invites (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  party_code TEXT NOT NULL,
  subject    TEXT,
  status     TEXT NOT NULL CHECK (status IN ('ACTIVE', 'REVOKED')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  UNIQUE (company_id, id)
);
