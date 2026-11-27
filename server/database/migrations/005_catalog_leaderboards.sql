-- Apply after the manager's unchanged migration 004. Existing scores are retained.
-- A chart receives this fingerprint only after validation against the active catalog.
ALTER TABLE charts ADD COLUMN catalog_hash CHAR(64) NULL;
ALTER TABLE charts ADD COLUMN source_hash CHAR(64) NULL;
CREATE INDEX charts_catalog_board ON charts(track_id,difficulty,catalog_hash);
CREATE INDEX charts_source_alias ON charts(track_id,difficulty,source_hash);
INSERT INTO schema_migrations(version) VALUES(5);
