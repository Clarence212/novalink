-- Require a confirmation code at the current address before sending a second
-- code to the requested replacement address.
ALTER TABLE email_verification_tokens
  MODIFY COLUMN purpose ENUM(
    'registration',
    'password_reset',
    'guest',
    'email_change',
    'email_change_current',
    'email_change_new'
  ) NOT NULL;

INSERT INTO schema_migrations (migration_id)
VALUES ('017_two_step_email_change')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);
