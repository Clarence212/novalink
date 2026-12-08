START TRANSACTION;

ALTER TABLE facility_reservations
  ADD COLUMN IF NOT EXISTS start_time TIME NULL AFTER time_slot,
  ADD COLUMN IF NOT EXISTS end_time TIME NULL AFTER start_time;

UPDATE facility_reservations
SET start_time = TIME(STR_TO_DATE(TRIM(SUBSTRING_INDEX(time_slot, ' - ', 1)), '%h:%i %p')),
    end_time = TIME(STR_TO_DATE(TRIM(SUBSTRING_INDEX(time_slot, ' - ', -1)), '%h:%i %p'))
WHERE start_time IS NULL OR end_time IS NULL;

INSERT INTO schema_migrations (migration_id)
VALUES ('007_reservation_time_ranges')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);

COMMIT;
