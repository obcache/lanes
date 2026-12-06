-- Deploy the previous API only after this rollback. Scores and user profiles stay intact.
DROP INDEX api_tokens_session ON api_tokens;
ALTER TABLE api_tokens DROP COLUMN session_id;
DROP TABLE remembered_sessions;
DROP TABLE oidc_grants;
DELETE FROM schema_migrations WHERE version=6;
