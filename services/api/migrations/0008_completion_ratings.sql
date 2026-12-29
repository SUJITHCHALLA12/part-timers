-- Completion outcomes and both-side ratings.
--
-- A 'hired' application (worker accepted the offer) can be closed out
-- as 'completed' (either party) or 'no_show' (employer only: the
-- worker did not turn up). Only 'completed' applications can be rated,
-- once per party, and rating writes update the users.rating_avg /
-- rating_count summary that profiles already display.

ALTER TABLE applications DROP CONSTRAINT applications_status_check;
ALTER TABLE applications ADD CONSTRAINT applications_status_check
  CHECK (status IN ('applied', 'shortlisted', 'offered', 'hired',
                    'completed', 'no_show',
                    'rejected', 'withdrawn', 'declined'));

ALTER TABLE applications
  ADD COLUMN outcome_at TIMESTAMPTZ,
  ADD COLUMN outcome_by UUID REFERENCES users(id);

CREATE TABLE ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES applications(id),
  job_id UUID NOT NULL REFERENCES jobs(id),
  rater_id UUID NOT NULL REFERENCES users(id),
  ratee_id UUID NOT NULL REFERENCES users(id),
  score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
  comment TEXT CHECK (comment IS NULL OR char_length(comment) <= 280),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (application_id, rater_id),
  CHECK (rater_id <> ratee_id)
);

CREATE INDEX ratings_ratee_created_idx
  ON ratings (ratee_id, created_at DESC, id DESC);
CREATE INDEX ratings_application_idx
  ON ratings (application_id, created_at ASC, id ASC);

ALTER TABLE application_events DROP CONSTRAINT application_events_event_check;
ALTER TABLE application_events ADD CONSTRAINT application_events_event_check
  CHECK (event IN (
    'offered', 'offer_accepted', 'offer_declined', 'contact_revealed',
    'completed', 'no_show', 'rated'
  ));
