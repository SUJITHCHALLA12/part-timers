-- Profiles v1: progressive worker/employer profiles, availability,
-- reports and blocks. Merge after the safety patch (0006); if that
-- migration lands first this file keeps number 0007.
-- Privacy: no government ID numbers, no caste/religion/marital status,
-- no full home address. Locality + pincode only. Gender is deliberately
-- not collected in v1 (discrimination risk; revisit with hire-only
-- visibility for home jobs if ever needed).

ALTER TABLE users
  ADD COLUMN preferred_language TEXT,
  ADD COLUMN adult_confirmed_at TIMESTAMPTZ;

CREATE TABLE worker_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  locality TEXT,
  pincode TEXT CHECK (pincode IS NULL OR pincode ~ '^[1-9][0-9]{5}$'),
  travel_radius_km INTEGER NOT NULL DEFAULT 5
    CHECK (travel_radius_km BETWEEN 1 AND 50),
  categories TEXT[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(categories) <= 5),
  languages TEXT[] NOT NULL DEFAULT '{}',
  skills TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(skills) <= 10),
  experience_level TEXT CHECK (experience_level IN ('new', 'some', 'experienced')),
  about TEXT CHECK (about IS NULL OR char_length(about) <= 160),
  education TEXT,
  expected_daily_pay_paise INTEGER
    CHECK (expected_daily_pay_paise IS NULL OR expected_daily_pay_paise >= 0),
  has_two_wheeler BOOLEAN,
  has_smartphone BOOLEAN,
  has_driving_licence BOOLEAN,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE employer_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  employer_type TEXT CHECK (employer_type IN ('individual', 'household', 'business', 'event')),
  public_name TEXT,
  business_category TEXT,
  locality TEXT,
  contact_person_name TEXT,
  about TEXT CHECK (about IS NULL OR char_length(about) <= 300),
  safety_declaration_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- weekday: 0 = Monday ... 6 = Sunday. slot: part of day the worker is free.
CREATE TABLE availability (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  slot TEXT NOT NULL CHECK (slot IN ('morning', 'afternoon', 'evening', 'night')),
  PRIMARY KEY (user_id, weekday, slot)
);

CREATE TABLE reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES users(id),
  reported_user_id UUID REFERENCES users(id),
  job_id UUID REFERENCES jobs(id),
  application_id UUID REFERENCES applications(id),
  reason TEXT NOT NULL CHECK (reason IN
    ('safety', 'fraud', 'harassment', 'spam', 'wrong_details', 'other')),
  details TEXT CHECK (details IS NULL OR char_length(details) <= 500),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (reported_user_id IS NOT NULL OR job_id IS NOT NULL OR application_id IS NOT NULL),
  CHECK (reported_user_id IS NULL OR reported_user_id <> reporter_id)
);

CREATE INDEX reports_status_created_idx ON reports (status, created_at DESC);
CREATE INDEX reports_reported_user_idx ON reports (reported_user_id)
  WHERE reported_user_id IS NOT NULL;

CREATE TABLE blocks (
  blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
