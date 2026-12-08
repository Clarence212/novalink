START TRANSACTION;

ALTER TABLE facilities
  ADD COLUMN IF NOT EXISTS image_position_y TINYINT UNSIGNED NOT NULL DEFAULT 50 AFTER image_path;

INSERT INTO schema_migrations (migration_id)
VALUES ('009_facility_image_position')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);

COMMIT;
