-- Back up first: removes profile-picture references; private image files remain.
ALTER TABLE users DROP COLUMN avatar_asset;
DELETE FROM schema_migrations WHERE version=3;
