CREATE TABLE applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES jobs(id),
  worker_id UUID NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'applied'
    CHECK (status IN ('applied', 'shortlisted', 'hired', 'rejected', 'withdrawn')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX applications_active_job_worker_idx
  ON applications (job_id, worker_id)
  WHERE status IN ('applied', 'shortlisted', 'hired');

CREATE INDEX applications_worker_created_idx
  ON applications (worker_id, created_at DESC, id DESC);

CREATE INDEX applications_job_status_created_idx
  ON applications (job_id, status, created_at DESC, id DESC);
