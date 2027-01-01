-- Connects + referral coins.
--
-- Rules (enforced in src/modules/connects/repository.ts, mirrored by
-- the checks below where the database can enforce them):
--   * every user has one referral_code; a user may redeem a code
--     once ever (referral_redemptions.referee_id is the PK), which
--     awards 50 coins to the referrer and 20 coins to the referee;
--   * 10 coins exchange for 1 connect;
--   * every wallet starts with 5 connects (starter grant);
--   * a worker sending a connect request to a client (employer)
--     spends 1 connect; a decline refunds that 1 connect, an accept
--     does not.
--
-- Balances live on connect_wallets and every movement is appended to
-- connect_ledger with the post-movement balances, so a balance can
-- always be audited back to its entries. Coins/connects are in-app
-- credits only: no money moves and neither is cash-redeemable.
--
-- Idempotent: safe to re-run. Run on both databases (primary and
-- fallback Postgres) and record it in schema_migrations before
-- merging, so the tables exist when the code deploys.

ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_code TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_referral_code_check'
  ) THEN
    ALTER TABLE users ADD CONSTRAINT users_referral_code_check
      CHECK (referral_code IS NULL OR referral_code ~ '^[A-Z0-9]{6,12}$');
  END IF;
END $$;

-- Backfill existing users. New users get a random code from the API
-- on first use of the connects endpoints (ensureAccount); the
-- backfill only has to be unique and unguessable enough not to be
-- enumerated from a user id, hence the salted hash. 10 hex chars.
UPDATE users
SET referral_code = upper(substr(md5(id::text || ':part-timers-referral'), 1, 10))
WHERE referral_code IS NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS users_referral_code_unique
  ON users (referral_code) WHERE referral_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS connect_wallets (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
  connects INTEGER NOT NULL DEFAULT 5 CHECK (connects >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One redemption per referee, ever. Amounts are snapshotted so a
-- later rate change does not rewrite what was awarded.
CREATE TABLE IF NOT EXISTS referral_redemptions (
  referee_id UUID PRIMARY KEY REFERENCES users(id),
  referrer_id UUID NOT NULL REFERENCES users(id),
  referral_code TEXT NOT NULL,
  referrer_coins INTEGER NOT NULL DEFAULT 50 CHECK (referrer_coins >= 0),
  referee_coins INTEGER NOT NULL DEFAULT 20 CHECK (referee_coins >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (referee_id <> referrer_id)
);

CREATE INDEX IF NOT EXISTS referral_redemptions_referrer_idx
  ON referral_redemptions (referrer_id, created_at DESC);

-- A worker's connect request to a client. job_id is optional context
-- (the open job the worker saw); the request is pair-level, so the
-- partial unique index below allows at most one pending-or-accepted
-- request per (worker, client). After a decline the worker may send
-- again (spending another connect; the declined one was refunded).
CREATE TABLE IF NOT EXISTS connect_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id UUID NOT NULL REFERENCES users(id),
  client_id UUID NOT NULL REFERENCES users(id),
  job_id UUID REFERENCES jobs(id),
  message TEXT CHECK (message IS NULL OR char_length(message) <= 300),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined')),
  cost_connects INTEGER NOT NULL DEFAULT 1 CHECK (cost_connects = 1),
  responded_at TIMESTAMPTZ,
  refunded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (worker_id <> client_id),
  CHECK ((status = 'pending') = (responded_at IS NULL)),
  CHECK (refunded_at IS NULL OR status = 'declined')
);

CREATE UNIQUE INDEX IF NOT EXISTS connect_requests_active_pair_unique
  ON connect_requests (worker_id, client_id)
  WHERE status IN ('pending', 'accepted');

CREATE INDEX IF NOT EXISTS connect_requests_client_status_idx
  ON connect_requests (client_id, status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS connect_requests_worker_status_idx
  ON connect_requests (worker_id, status, created_at DESC, id DESC);

-- Append-only movement log. Deltas are signed; exactly the movement
-- that happened. balance_*_after snapshot the wallet after applying
-- this entry, inside the same transaction.
CREATE TABLE IF NOT EXISTS connect_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN (
    'starter_grant', 'referral_referrer', 'referral_referee',
    'coin_exchange', 'connect_sent', 'connect_refund'
  )),
  coins_delta INTEGER NOT NULL DEFAULT 0,
  connects_delta INTEGER NOT NULL DEFAULT 0,
  balance_coins_after INTEGER NOT NULL CHECK (balance_coins_after >= 0),
  balance_connects_after INTEGER NOT NULL CHECK (balance_connects_after >= 0),
  related_user_id UUID REFERENCES users(id),
  connect_request_id UUID REFERENCES connect_requests(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (coins_delta <> 0 OR connects_delta <> 0)
);

CREATE INDEX IF NOT EXISTS connect_ledger_user_created_idx
  ON connect_ledger (user_id, created_at DESC, id DESC);

-- A request can be charged once and refunded once, however many
-- times the client taps decline or the worker retries the send.
CREATE UNIQUE INDEX IF NOT EXISTS connect_ledger_request_kind_unique
  ON connect_ledger (connect_request_id, kind)
  WHERE connect_request_id IS NOT NULL
    AND kind IN ('connect_sent', 'connect_refund');

-- A referral pair can be credited once per side.
CREATE UNIQUE INDEX IF NOT EXISTS connect_ledger_referral_unique
  ON connect_ledger (user_id, kind, related_user_id)
  WHERE kind IN ('referral_referrer', 'referral_referee');

-- Starter grant for everyone who already has an account. Users who
-- sign up later get wallet + grant lazily from the API on first use;
-- the ledger entry is written either way so balances audit cleanly.
INSERT INTO connect_wallets (user_id, coins, connects)
SELECT id, 0, 5 FROM users WHERE deleted_at IS NULL
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO connect_ledger (
  user_id, kind, coins_delta, connects_delta,
  balance_coins_after, balance_connects_after
)
SELECT w.user_id, 'starter_grant', 0, 5, w.coins, w.connects
FROM connect_wallets w
WHERE NOT EXISTS (
  SELECT 1 FROM connect_ledger l
  WHERE l.user_id = w.user_id AND l.kind = 'starter_grant'
);
