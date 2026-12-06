-- Apply after 005. Credentials remain server-side or in the desktop OS vault.
CREATE TABLE oidc_grants (
  user_id CHAR(32) PRIMARY KEY,
  refresh_cipher TEXT NOT NULL,
  checked_at BIGINT NOT NULL DEFAULT 0,
  invalidated SMALLINT NOT NULL DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE remembered_sessions (
  id CHAR(32) PRIMARY KEY,
  user_id CHAR(32) NOT NULL,
  secret_hash CHAR(64) NOT NULL,
  previous_hash CHAR(64) NULL,
  previous_until BIGINT NOT NULL DEFAULT 0,
  secret_cipher TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  revoked SMALLINT NOT NULL DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE INDEX remembered_sessions_user ON remembered_sessions(user_id);
ALTER TABLE api_tokens ADD COLUMN session_id CHAR(32) NULL;
CREATE INDEX api_tokens_session ON api_tokens(session_id);
INSERT INTO schema_migrations(version) VALUES (6);
