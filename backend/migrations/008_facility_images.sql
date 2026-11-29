START TRANSACTION;

ALTER TABLE facilities
  ADD COLUMN IF NOT EXISTS image_path VARCHAR(255) NULL AFTER rate_label;

INSERT INTO schema_migrations (migration_id)
VALUES ('008_facility_images')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);

COMMIT;
