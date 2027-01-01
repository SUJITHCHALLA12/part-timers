-- Coin purchasing plans (migration 0022).
--
-- A purchase row is created pending before checkout and only moves to
-- paid from the payment provider's signed webhook; coins are credited
-- in that same transaction (connect_ledger kind 'coin_purchase').
-- Creating an order never credits coins, and an unpaid/failed order
-- credits nothing. Idempotency: one order per (user, idempotency_key)
-- and one credit per provider_payment_id.
--
-- Idempotent: safe to re-run. Run on both databases (primary and
-- fallback Postgres) and record it in schema_migrations before
-- merging, so the table exists when the code deploys.

CREATE TABLE IF NOT EXISTS coin_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  plan_id TEXT NOT NULL,
  coins INTEGER NOT NULL CHECK (coins > 0),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'failed')),
  provider TEXT NOT NULL,
  provider_payment_id TEXT,
  idempotency_key TEXT NOT NULL,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((status = 'paid') = (paid_at IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS coin_purchases_user_idempotency_unique
  ON coin_purchases (user_id, idempotency_key);

CREATE UNIQUE INDEX IF NOT EXISTS coin_purchases_provider_payment_unique
  ON coin_purchases (provider_payment_id)
  WHERE provider_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS coin_purchases_user_created_idx
  ON coin_purchases (user_id, created_at DESC, id DESC);

-- Allow the coin_purchase ledger kind (recreate the kind check).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'connect_ledger_kind_check'
  ) THEN
    ALTER TABLE connect_ledger DROP CONSTRAINT connect_ledger_kind_check;
  END IF;
  ALTER TABLE connect_ledger ADD CONSTRAINT connect_ledger_kind_check
    CHECK (kind IN (
      'starter_grant', 'referral_referrer', 'referral_referee',
      'coin_exchange', 'connect_sent', 'connect_refund', 'coin_purchase'
    ));
END $$;
