START TRANSACTION;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS residency_type ENUM('homeowner', 'renter') NOT NULL DEFAULT 'homeowner' AFTER requested_address,
  ADD COLUMN IF NOT EXISTS requested_owner_name VARCHAR(120) NULL AFTER residency_type,
  ADD COLUMN IF NOT EXISTS requested_owner_email VARCHAR(190) NULL AFTER requested_owner_name,
  ADD COLUMN IF NOT EXISTS requested_dues_payer ENUM('homeowner', 'renter') NOT NULL DEFAULT 'homeowner' AFTER requested_owner_email;

ALTER TABLE homeowners
  ADD COLUMN IF NOT EXISTS monthly_dues_payer ENUM('homeowner', 'renter') NOT NULL DEFAULT 'homeowner' AFTER email;

INSERT INTO schema_migrations (migration_id)
VALUES ('018_resident_registration_households')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);

COMMIT;
