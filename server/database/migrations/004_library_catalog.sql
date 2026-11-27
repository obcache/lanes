-- Apply once to an existing LANES schema with migrations 001–003. Back up first.
-- Credentials remain in the existing private server configuration.
CREATE TABLE library_catalog (
 track_id VARCHAR(80) PRIMARY KEY,
 track_json MEDIUMTEXT NOT NULL,
 revision INT UNSIGNED NOT NULL,
 deleted TINYINT(1) NOT NULL DEFAULT 0,
 remove_downloads TINYINT(1) NOT NULL DEFAULT 0,
 has_audio TINYINT(1) NOT NULL DEFAULT 0,
 updated_at BIGINT NOT NULL,
 INDEX catalog_sync(updated_at,track_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE library_catalog_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 track_id VARCHAR(80) NOT NULL,
 revision INT UNSIGNED NOT NULL,
 actor_id CHAR(32) NOT NULL,
 action VARCHAR(16) NOT NULL,
 remove_downloads TINYINT(1) NOT NULL DEFAULT 0,
 created_at BIGINT NOT NULL,
 UNIQUE KEY catalog_event_revision(track_id,revision),
 FOREIGN KEY(track_id) REFERENCES library_catalog(track_id),
 FOREIGN KEY(actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO schema_migrations(version) VALUES(4);
