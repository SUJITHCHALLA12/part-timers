-- Consent versioning: record which version of the existing terms,
-- privacy and safety pages (and the existing profile safety
-- declaration) each user accepted, and when. No new legal text is
-- stored here; `reference` only points at the existing pages.
-- Bumping the version means a new row here plus updating
-- CURRENT_CONSENT_VERSION in the API; users who accepted an older
-- version are then asked to accept again.

CREATE TABLE IF NOT EXISTS consent_versions (
  version TEXT PRIMARY KEY
    CHECK (char_length(version) BETWEEN 1 AND 64),
  reference TEXT NOT NULL
    CHECK (char_length(reference) BETWEEN 1 AND 200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO consent_versions (version, reference)
VALUES ('2026-12-31', '/terms /privacy /safety')
ON CONFLICT (version) DO NOTHING;

CREATE TABLE IF NOT EXISTS user_consents (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version TEXT NOT NULL REFERENCES consent_versions(version),
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, version)
);

-- Idempotent: safe to run before merge / re-run. Still run on both
-- databases before merging so the tables exist when code deploys.
