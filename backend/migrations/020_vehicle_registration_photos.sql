START TRANSACTION;

ALTER TABLE vehicles
  ADD COLUMN IF NOT EXISTS photo_data MEDIUMBLOB NULL AFTER color,
  ADD COLUMN IF NOT EXISTS photo_mime_type VARCHAR(30) NULL AFTER photo_data,
  ADD COLUMN IF NOT EXISTS photo_original_name VARCHAR(255) NULL AFTER photo_mime_type;

INSERT INTO schema_migrations (migration_id)
VALUES ('020_vehicle_registration_photos')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);

COMMIT;
