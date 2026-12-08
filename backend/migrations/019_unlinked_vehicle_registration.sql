START TRANSACTION;

ALTER TABLE vehicles
  MODIFY COLUMN homeowner_id CHAR(36) NULL;

INSERT INTO schema_migrations (migration_id)
VALUES ('019_unlinked_vehicle_registration')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);

COMMIT;
