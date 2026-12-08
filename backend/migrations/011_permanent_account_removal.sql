START TRANSACTION;

ALTER TABLE homeowner_supporting_files
  DROP FOREIGN KEY fk_homeowner_files_user,
  MODIFY COLUMN uploaded_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_homeowner_files_user FOREIGN KEY (uploaded_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE vehicles
  DROP FOREIGN KEY fk_vehicles_submitter,
  MODIFY COLUMN submitted_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_vehicles_submitter FOREIGN KEY (submitted_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE vehicle_sticker_renewals
  DROP FOREIGN KEY fk_renewals_requester,
  MODIFY COLUMN requested_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_renewals_requester FOREIGN KEY (requested_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE payments
  DROP FOREIGN KEY fk_payments_submitter,
  MODIFY COLUMN submitted_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_payments_submitter FOREIGN KEY (submitted_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE visitor_logs
  DROP FOREIGN KEY fk_visitor_recorder,
  MODIFY COLUMN recorded_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_visitor_recorder FOREIGN KEY (recorded_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE visitor_passes
  DROP FOREIGN KEY fk_visitor_pass_creator,
  MODIFY COLUMN created_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_visitor_pass_creator FOREIGN KEY (created_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE concerns
  DROP FOREIGN KEY fk_concerns_submitter,
  MODIFY COLUMN submitted_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_concerns_submitter FOREIGN KEY (submitted_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE announcements
  DROP FOREIGN KEY fk_announcements_poster,
  MODIFY COLUMN posted_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_announcements_poster FOREIGN KEY (posted_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

INSERT INTO schema_migrations (migration_id)
VALUES ('011_permanent_account_removal')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);

COMMIT;
