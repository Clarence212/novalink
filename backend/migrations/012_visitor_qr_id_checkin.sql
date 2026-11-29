-- Keeps visitor records after their pass expires and stores only extracted ID details.
-- ID photos are processed in the browser and are not uploaded or retained.

ALTER TABLE visitor_logs
  MODIFY COLUMN contact_number VARCHAR(30) NULL,
  MODIFY COLUMN purpose VARCHAR(120) NULL,
  MODIFY COLUMN destination_address VARCHAR(190) NULL,
  ADD COLUMN IF NOT EXISTS identity_document_type VARCHAR(40) NULL AFTER vehicle_plate,
  ADD COLUMN IF NOT EXISTS identity_document_number VARCHAR(80) NULL AFTER identity_document_type,
  ADD COLUMN IF NOT EXISTS identity_address VARCHAR(190) NULL AFTER identity_document_number,
  ADD INDEX IF NOT EXISTS idx_visitor_identity_open (identity_document_number, exit_time);

INSERT INTO schema_migrations (migration_id)
VALUES ('012_visitor_qr_id_checkin')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);
