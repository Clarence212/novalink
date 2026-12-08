START TRANSACTION;

ALTER TABLE facility_reservations
  ADD COLUMN IF NOT EXISTS deposit_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER purpose,
  ADD COLUMN IF NOT EXISTS payment_reference VARCHAR(120) NULL AFTER deposit_amount,
  ADD COLUMN IF NOT EXISTS proof_stored_name VARCHAR(255) NULL AFTER payment_reference,
  ADD COLUMN IF NOT EXISTS proof_original_name VARCHAR(255) NULL AFTER proof_stored_name,
  ADD COLUMN IF NOT EXISTS proof_mime_type VARCHAR(100) NULL AFTER proof_original_name,
  ADD COLUMN IF NOT EXISTS proof_file_size INT UNSIGNED NULL AFTER proof_mime_type,
  ADD COLUMN IF NOT EXISTS cancellation_reason VARCHAR(255) NULL AFTER proof_file_size;

INSERT INTO system_settings (setting_key, setting_value)
VALUES ('reservation_deposit_amount', '500.00')
ON DUPLICATE KEY UPDATE setting_key = VALUES(setting_key);

INSERT INTO schema_migrations (migration_id)
VALUES ('006_reservation_deposits_and_cancellations')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);

COMMIT;
