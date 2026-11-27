-- Export catalog/audit rows and back up private catalog-audio/ before rollback.
DROP TABLE library_catalog_events;
DROP TABLE library_catalog;
DELETE FROM schema_migrations WHERE version=4;
