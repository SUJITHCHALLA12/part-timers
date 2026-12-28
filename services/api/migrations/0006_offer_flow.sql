-- Offer/accept hiring flow (safety patch).
--
-- A hire is now two-sided: applied -> shortlisted -> offered -> hired,
-- and only the worker accepting an offer reaches 'hired'. Contact
-- details are revealed only for 'hired' applications, so no phone is
-- exposed before the worker accepts. Rows already 'hired' under the
-- old one-sided flow stay 'hired' (grandfathered).
--
-- 'declined' is the worker turning an offer down. It is not an active
-- status, so the worker may apply again later.

ALTER TABLE applications DROP CONSTRAINT applications_status_check;
ALTER TABLE applications ADD CONSTRAINT applications_status_check
  CHECK (status IN ('applied', 'shortlisted', 'offered', 'hired',
                    'rejected', 'withdrawn', 'declined'));

DROP INDEX applications_active_job_worker_idx;
CREATE UNIQUE INDEX applications_active_job_worker_idx
  ON applications (job_id, worker_id)
  WHERE status IN ('applied', 'shortlisted', 'offered', 'hired');

ALTER TABLE applications
  ADD COLUMN offered_at TIMESTAMPTZ,
  ADD COLUMN offer_responded_at TIMESTAMPTZ;

-- Employer verification ladder hook: NULL means unverified. Unverified
-- employers are capped on offers per day (see applications.repository);
-- setting this timestamp lifts the cap. No self-service verification
-- flow exists yet, so this is set by an operator only.
ALTER TABLE users ADD COLUMN employer_verified_at TIMESTAMPTZ;

-- Audit trail for the safety-critical steps. Stores who did what and
-- when; never stores phone numbers. 'contact_revealed' is written on
-- every successful contact reveal, 'offered' rows drive the daily
-- offer cap for unverified employers.
CREATE TABLE application_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES applications(id),
  actor_id UUID NOT NULL REFERENCES users(id),
  event TEXT NOT NULL CHECK (event IN (
    'offered', 'offer_accepted', 'offer_declined', 'contact_revealed'
  )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX application_events_application_idx
  ON application_events (application_id, created_at DESC);
CREATE INDEX application_events_actor_event_idx
  ON application_events (actor_id, event, created_at DESC);
