-- Fails safely if stateless BFF rows remain; never invent IDs or remove sessions.
ALTER TABLE bff_session.sessions ALTER COLUMN backend_session_id SET NOT NULL;
