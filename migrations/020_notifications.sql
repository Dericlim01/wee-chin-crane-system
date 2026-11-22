-- Personal notifications shown in the top bar bell: document expiry, new jobs, job assignments
-- and crane breakdowns. One row per recipient; dedupe_key stops the same event being sent twice
-- (for documents due within 7 days the key includes the date, so it repeats once per day).
CREATE TABLE notifications (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users(id),
 kind text NOT NULL CHECK(kind IN ('document_expiry','job_created','job_assigned','breakdown_reported')),
 title text NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
 body text NOT NULL DEFAULT '' CHECK(length(body) <= 500),
 target jsonb NOT NULL DEFAULT '{}',
 dedupe_key text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 read_at timestamptz,
 UNIQUE(user_id, dedupe_key)
);
CREATE INDEX notifications_user_recent ON notifications(user_id, created_at DESC);
CREATE INDEX notifications_user_unread ON notifications(user_id) WHERE read_at IS NULL;
