START TRANSACTION;

ALTER TABLE homeowner_supporting_files
  DROP FOREIGN KEY fk_homeowner_files_user,
  MODIFY COLUMN uploaded_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_nl_homeowner_supporting_files_uploaded_by_user FOREIGN KEY (uploaded_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE vehicles
  DROP FOREIGN KEY fk_vehicles_submitter,
  MODIFY COLUMN submitted_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_nl_vehicles_submitted_by_user FOREIGN KEY (submitted_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE vehicle_sticker_renewals
  DROP FOREIGN KEY fk_renewals_requester,
  MODIFY COLUMN requested_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_nl_vehicle_sticker_renewals_requested_by_user FOREIGN KEY (requested_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE payments
  DROP FOREIGN KEY fk_payments_submitter,
  MODIFY COLUMN submitted_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_nl_payments_submitted_by_user FOREIGN KEY (submitted_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE visitor_logs
  DROP FOREIGN KEY fk_visitor_recorder,
  MODIFY COLUMN recorded_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_nl_visitor_logs_recorded_by_user FOREIGN KEY (recorded_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE visitor_passes
  DROP FOREIGN KEY fk_visitor_pass_creator,
  MODIFY COLUMN created_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_nl_visitor_passes_created_by_user FOREIGN KEY (created_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE concerns
  DROP FOREIGN KEY fk_concerns_submitter,
  MODIFY COLUMN submitted_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_nl_concerns_submitted_by_user FOREIGN KEY (submitted_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE announcements
  DROP FOREIGN KEY fk_announcements_poster,
  MODIFY COLUMN posted_by_user_id CHAR(36) NULL,
  ADD CONSTRAINT fk_nl_announcements_posted_by_user FOREIGN KEY (posted_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

INSERT INTO schema_migrations (migration_id)
VALUES ('011_permanent_account_removal')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);

COMMIT;
