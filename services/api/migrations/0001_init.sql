CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164 TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'worker' CHECK (role IN ('worker', 'employer', 'both')),
  display_name TEXT,
  area TEXT,
  location geography(Point, 4326),
  rating_avg NUMERIC(3, 2),
  rating_count INTEGER NOT NULL DEFAULT 0 CHECK (rating_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employer_id UUID NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  pay_amount_paise INTEGER NOT NULL CHECK (pay_amount_paise >= 0),
  pay_period TEXT NOT NULL CHECK (pay_period IN ('hour', 'day', 'shift', 'month')),
  area TEXT NOT NULL,
  location geography(Point, 4326) NOT NULL,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  headcount INTEGER NOT NULL DEFAULT 1 CHECK (headcount >= 1),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'filled', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at >= starts_at)
);

CREATE INDEX jobs_location_gist ON jobs USING GIST (location);
CREATE INDEX jobs_open_created_idx ON jobs (status, created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX jobs_category_idx ON jobs (category) WHERE deleted_at IS NULL;
CREATE INDEX users_location_gist ON users USING GIST (location);
