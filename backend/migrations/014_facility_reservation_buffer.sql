-- Store the setup and cleanup buffer used around facility reservations.
START TRANSACTION;

ALTER TABLE facilities
  ADD COLUMN IF NOT EXISTS reservation_buffer_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 60 AFTER close_time;

INSERT INTO schema_migrations (migration_id)
VALUES ('014_facility_reservation_buffer')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);

COMMIT;
