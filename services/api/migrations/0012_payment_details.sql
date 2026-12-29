-- Payment details (pre-launch): masked display data only.
-- Full bank account / card numbers are never collected or stored here;
-- they will be entered on the payment provider's own screen when
-- payouts launch, and only a provider token will be kept then.
-- UPI ids are stored masked + hashed (duplicate detection), not in
-- full, so a database leak does not expose usable payment handles.

CREATE TABLE IF NOT EXISTS payout_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('upi', 'bank')),
  holder_name TEXT NOT NULL CHECK (char_length(holder_name) BETWEEN 2 AND 80),
  upi_masked TEXT,
  upi_hash TEXT,
  bank_last4 TEXT CHECK (bank_last4 ~ '^[0-9]{4}$'),
  ifsc TEXT CHECK (ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  is_default BOOLEAN NOT NULL DEFAULT false,
  verification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'failed')),
  provider_token TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (type = 'upi' AND upi_masked IS NOT NULL AND upi_hash IS NOT NULL
      AND bank_last4 IS NULL AND ifsc IS NULL)
    OR
    (type = 'bank' AND bank_last4 IS NOT NULL AND ifsc IS NOT NULL
      AND upi_masked IS NULL AND upi_hash IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS payout_methods_user_idx
  ON payout_methods (user_id, is_default DESC, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS payout_methods_one_default_idx
  ON payout_methods (user_id) WHERE is_default;
CREATE UNIQUE INDEX IF NOT EXISTS payout_methods_upi_hash_idx
  ON payout_methods (user_id, upi_hash) WHERE upi_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS employer_billing_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  billing_name TEXT NOT NULL CHECK (char_length(billing_name) BETWEEN 2 AND 120),
  gstin_masked TEXT,
  gstin_hash TEXT,
  verification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Idempotent: safe to run before merge / re-run. Still run on both
-- databases before merging so the tables exist when code deploys.
