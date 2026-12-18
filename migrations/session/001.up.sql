CREATE SCHEMA bff_session;
CREATE TABLE bff_session.sessions (
  id_hash text PRIMARY KEY CHECK (id_hash ~ '^[0-9a-f]{64}$'),
  backend_session_id uuid NOT NULL,
  user_id uuid NOT NULL,
  access_token text,
  refresh_token text,
  access_expires_at timestamptz NOT NULL,
  access_refresh_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  refresh_state text NOT NULL DEFAULT 'ready' CHECK (refresh_state IN ('ready','refreshing','invalid','revoked')),
  credential_version integer NOT NULL DEFAULT 0 CHECK (credential_version >= 0),
  refresh_attempt_id uuid,
  refresh_deadline timestamptz,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (refresh_state NOT IN ('ready','refreshing') OR (access_token IS NOT NULL AND refresh_token IS NOT NULL)),
  CHECK (refresh_state <> 'refreshing' OR (refresh_attempt_id IS NOT NULL AND refresh_deadline IS NOT NULL))
);
CREATE INDEX sessions_expiry_idx ON bff_session.sessions (expires_at);
-- No foreign keys to the application DB. No application tables or existing sessions are changed.
