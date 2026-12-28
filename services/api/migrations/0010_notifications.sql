-- In-app notifications inbox (push/FCM is a later phase).
-- Title/body are snapshotted at insert so a later job edit or deletion
-- does not rewrite history. Never store phone numbers here.

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN (
    'application_received', 'application_shortlisted', 'offer_received',
    'application_rejected', 'offer_accepted', 'offer_declined',
    'application_withdrawn'
  )),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  job_id UUID REFERENCES jobs(id),
  application_id UUID REFERENCES applications(id),
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX notifications_user_created_idx
  ON notifications (user_id, created_at DESC, id DESC);
CREATE INDEX notifications_user_unread_idx
  ON notifications (user_id) WHERE read_at IS NULL;
