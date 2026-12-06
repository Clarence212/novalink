-- Store facility-specific public operating hours; existing facilities default to 8 AM–9 PM.
START TRANSACTION;

ALTER TABLE facilities
  ADD COLUMN IF NOT EXISTS open_time TIME NOT NULL DEFAULT '08:00:00' AFTER rate_label,
  ADD COLUMN IF NOT EXISTS close_time TIME NOT NULL DEFAULT '21:00:00' AFTER open_time;

INSERT INTO schema_migrations (migration_id)
VALUES ('013_facility_operating_hours')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);

COMMIT;
