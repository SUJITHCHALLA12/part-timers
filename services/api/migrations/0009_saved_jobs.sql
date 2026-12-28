-- Saved jobs: persisted per user, replacing the mobile local-only set.
-- Saved rows survive the job closing/filling so the worker sees its
-- final status instead of it silently vanishing.

CREATE TABLE saved_jobs (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, job_id)
);

CREATE INDEX saved_jobs_user_created_idx
  ON saved_jobs (user_id, created_at DESC, job_id DESC);
