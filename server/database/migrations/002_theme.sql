-- Apply after 001_initial.sql. Existing profiles use the default theme.
ALTER TABLE users ADD COLUMN theme_asset CHAR(64) NULL;
INSERT INTO schema_migrations(version) VALUES(2);
