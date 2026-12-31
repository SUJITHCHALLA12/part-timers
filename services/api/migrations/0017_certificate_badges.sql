-- Certificate badges: optional, self-reported worker profile badges.
-- Name, issuer and year only -- no file upload, no government ID
-- number or image, no credential number. `verified` defaults to
-- false and is only ever set by ops directly in the database after
-- checking evidence outside this API; the API never accepts it from
-- a client, and editing a badge resets it to false.

CREATE TABLE IF NOT EXISTS worker_certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  issuer TEXT NOT NULL CHECK (char_length(issuer) BETWEEN 1 AND 80),
  year INTEGER NOT NULL CHECK (year BETWEEN 1950 AND 2100),
  verified BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS worker_certificates_user_idx
  ON worker_certificates (user_id, year DESC, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS worker_certificates_unique_idx
  ON worker_certificates (user_id, lower(name), lower(issuer), year);

-- Idempotent: safe to run before merge / re-run. Still run on both
-- databases (primary and fallback Postgres) before merging so the
-- table exists when this code deploys, in number order after
-- 0013-0016 from the open PRs ahead of this one.
