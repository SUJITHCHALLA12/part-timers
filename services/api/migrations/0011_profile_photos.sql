-- Profile photos: one per profile kind, stored in Postgres so no
-- external object-storage account or credentials are needed. Photos are
-- small (<= 2 MB, metadata stripped by the API before insert) and the
-- row is deleted with the account, so removal is a single DELETE.
-- Move to object storage later only if volume makes bytea hurt; the API
-- shape (photo_url) does not change.

CREATE TABLE profile_photos (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('worker', 'employer')),
  content_type TEXT NOT NULL
    CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  data BYTEA NOT NULL CHECK (octet_length(data) <= 2097152),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind)
);
