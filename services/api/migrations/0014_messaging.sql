-- In-app messaging between a hired pair only.
--
-- A conversation belongs to exactly one application and is opened only
-- after the worker accepts an offer ('hired', or 'completed' after the
-- work is done). There is no pre-hire messaging, so no contact details
-- or free-text negotiation leak before a hire is confirmed. Message
-- bodies are capped and contact-info filtered in the API; the check
-- here is the backstop.

CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL UNIQUE REFERENCES applications(id),
  job_id UUID NOT NULL REFERENCES jobs(id),
  worker_id UUID NOT NULL REFERENCES users(id),
  employer_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_message_at TIMESTAMPTZ,
  CHECK (worker_id <> employer_id)
);

CREATE INDEX IF NOT EXISTS conversations_worker_idx
  ON conversations (worker_id, last_message_at DESC NULLS LAST, created_at DESC);
CREATE INDEX IF NOT EXISTS conversations_employer_idx
  ON conversations (employer_id, last_message_at DESC NULLS LAST, created_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES users(id),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS messages_conversation_created_idx
  ON messages (conversation_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS messages_unread_idx
  ON messages (conversation_id, sender_id) WHERE read_at IS NULL;

-- A new message also lands in the recipient's notifications inbox.
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN (
    'application_received', 'application_shortlisted', 'offer_received',
    'application_rejected', 'offer_accepted', 'offer_declined',
    'application_withdrawn', 'message_received'
  ));
