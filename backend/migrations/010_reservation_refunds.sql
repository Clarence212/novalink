START TRANSACTION;

ALTER TABLE facility_reservations
  ADD COLUMN IF NOT EXISTS refund_reference VARCHAR(120) NULL AFTER cancellation_reason,
  ADD COLUMN IF NOT EXISTS refund_stored_name VARCHAR(255) NULL AFTER refund_reference,
  ADD COLUMN IF NOT EXISTS refund_original_name VARCHAR(255) NULL AFTER refund_stored_name,
  ADD COLUMN IF NOT EXISTS refund_mime_type VARCHAR(100) NULL AFTER refund_original_name,
  ADD COLUMN IF NOT EXISTS refund_file_size INT UNSIGNED NULL AFTER refund_mime_type;

INSERT INTO schema_migrations (migration_id)
VALUES ('010_reservation_refunds')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);

COMMIT;
