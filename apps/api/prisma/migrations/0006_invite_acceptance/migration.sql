ALTER TABLE dealer_invites
  ADD COLUMN token_hash TEXT UNIQUE,
  ADD COLUMN expires_at TIMESTAMPTZ,
  ADD COLUMN accepted_at TIMESTAMPTZ;
ALTER TABLE dealer_invites DROP CONSTRAINT dealer_invites_status_check;
ALTER TABLE dealer_invites ADD CONSTRAINT dealer_invites_status_check
  CHECK (status IN ('PENDING', 'ACTIVE', 'REVOKED'));
