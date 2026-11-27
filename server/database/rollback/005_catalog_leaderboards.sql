-- Back up first. Roll back the matching application/API before removing this column.
DROP INDEX charts_catalog_board ON charts;
DROP INDEX charts_source_alias ON charts;
ALTER TABLE charts DROP COLUMN catalog_hash;
ALTER TABLE charts DROP COLUMN source_hash;
DELETE FROM schema_migrations WHERE version=5;
