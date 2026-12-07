-- Support resident profile photos and verified account email changes.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS profile_image_path VARCHAR(255) NULL AFTER full_name;

ALTER TABLE email_verification_tokens
  ADD COLUMN IF NOT EXISTS user_id CHAR(36) NULL AFTER token_id,
  MODIFY COLUMN purpose ENUM('registration', 'password_reset', 'guest', 'email_change') NOT NULL,
  ADD INDEX IF NOT EXISTS idx_email_tokens_user_purpose (user_id, purpose, created_at);

INSERT INTO schema_migrations (migration_id)
VALUES ('016_resident_profile_settings')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);
