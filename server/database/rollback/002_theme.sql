-- Back up first: removes theme references (private asset files remain).
ALTER TABLE users DROP COLUMN theme_asset;
DELETE FROM schema_migrations WHERE version=2;
