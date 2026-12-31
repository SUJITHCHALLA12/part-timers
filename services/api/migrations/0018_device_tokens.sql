-- Device tokens for push notifications (Phase 6).
-- The raw token is never stored: token_hash (keyed HMAC, for
-- dedupe/lookup) plus token_ciphertext (AES-256-GCM, decrypted only
-- in memory when sending). One row per device token; registering a
-- token already known reassigns it to the signed-in account, and
-- deleting the account cascades the rows away.

CREATE TABLE IF NOT EXISTS device_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE
    CHECK (char_length(token_hash) = 64),
  token_ciphertext TEXT NOT NULL
    CHECK (char_length(token_ciphertext) BETWEEN 1 AND 4096),
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS device_tokens_user_idx
  ON device_tokens (user_id, last_seen_at DESC);

-- Idempotent: safe to run before merge / re-run. Run on both
-- databases (primary and fallback Postgres) and record it in
-- schema_migrations before merging, so the table exists when this
-- code deploys. DEVICE_TOKEN_ENCRYPTION_KEY must also be set where
-- the API runs, or registration fails closed with 503.
