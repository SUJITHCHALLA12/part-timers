-- Report review audit fields + outcome statuses.
-- Reports (0007) only had open/reviewed/closed and no reviewer record.
-- Numbered 0016: 0013/0014 are held by open PRs and 0015 is reserved
-- for the consent slice; apply migrations in number order on both
-- databases (primary + fallback) before merging, and confirm each is
-- recorded in schema_migrations. Idempotent: safe to re-run.

ALTER TABLE reports ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id);
ALTER TABLE reports ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS review_note TEXT
  CHECK (review_note IS NULL OR char_length(review_note) <= 500);

ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_status_check;
ALTER TABLE reports ADD CONSTRAINT reports_status_check
  CHECK (status IN ('open', 'reviewed', 'actioned', 'dismissed', 'closed'));
