-- Apply after 002_theme.sql. Existing profiles keep their initial-based avatar.
ALTER TABLE users ADD COLUMN avatar_asset CHAR(64) NULL;
INSERT INTO schema_migrations(version) VALUES(3);
