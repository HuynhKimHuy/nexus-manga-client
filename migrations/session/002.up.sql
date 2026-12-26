-- Stateless backend JWTs have no session identifier. Keep the legacy column/data
-- for compatibility and audit history; new BFF sessions leave it NULL.
ALTER TABLE bff_session.sessions ALTER COLUMN backend_session_id DROP NOT NULL;
