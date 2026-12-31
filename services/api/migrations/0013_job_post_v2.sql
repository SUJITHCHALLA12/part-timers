-- Job post v2: mandatory shift time and pay timing on new posts
-- (docs/profile-data-design.md: "pay and shift time are mandatory
-- on every post"). Columns stay nullable so posts created before
-- this migration keep working as legacy rows with nulls; the API
-- requires all three fields on create, and an edit of a legacy
-- post may omit them (grandfathered) or supply them.
--
-- shift_start_time / shift_end_time are local wall-clock times for
-- the daily shift window. An end earlier than the start means the
-- shift ends the next day (night shift); equal bounds are rejected.
-- pay_timing says when the worker is paid, separate from pay_period
-- (the unit the amount is quoted in).
--
-- Idempotent: safe to run before merge / re-run. Still run on both
-- databases before merging so the columns exist when code deploys.

ALTER TABLE jobs ADD COLUMN IF NOT EXISTS shift_start_time TIME;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS shift_end_time TIME;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS pay_timing TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'jobs_pay_timing_check'
  ) THEN
    ALTER TABLE jobs ADD CONSTRAINT jobs_pay_timing_check
      CHECK (pay_timing IS NULL OR pay_timing IN
        ('end_of_shift', 'daily', 'weekly', 'monthly', 'on_completion'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'jobs_shift_window_check'
  ) THEN
    ALTER TABLE jobs ADD CONSTRAINT jobs_shift_window_check
      CHECK (
        (shift_start_time IS NULL) = (shift_end_time IS NULL)
        AND (shift_start_time IS NULL OR shift_start_time <> shift_end_time)
      );
  END IF;
END $$;
