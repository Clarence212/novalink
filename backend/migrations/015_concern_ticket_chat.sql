-- Add persistent conversation threads to resident concern tickets.
CREATE TABLE IF NOT EXISTS concern_messages (
  message_id CHAR(36) PRIMARY KEY,
  concern_id CHAR(36) NOT NULL,
  sender_user_id CHAR(36) NULL,
  sender_role ENUM('resident', 'admin') NOT NULL,
  message_text TEXT NOT NULL,
  sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_concern_messages_concern FOREIGN KEY (concern_id) REFERENCES concerns(concern_id) ON DELETE CASCADE,
  CONSTRAINT fk_concern_messages_sender FOREIGN KEY (sender_user_id) REFERENCES users(user_id) ON DELETE SET NULL,
  INDEX idx_concern_messages_thread (concern_id, sent_at)
) ENGINE=InnoDB;

-- Bring each existing concern and its latest official response into the new thread.
INSERT INTO concern_messages (message_id, concern_id, sender_user_id, sender_role, message_text, sent_at)
SELECT UUID(), c.concern_id, c.submitted_by_user_id, 'resident', c.description, c.submitted_at
FROM concerns c
WHERE NOT EXISTS (
  SELECT 1 FROM concern_messages cm
  WHERE cm.concern_id = c.concern_id AND cm.sender_role = 'resident'
    AND cm.message_text = c.description AND cm.sent_at = c.submitted_at
);

INSERT INTO concern_messages (message_id, concern_id, sender_user_id, sender_role, message_text, sent_at)
SELECT UUID(), c.concern_id, c.responded_by_user_id, 'admin', c.admin_response, COALESCE(c.responded_at, c.updated_at)
FROM concerns c
WHERE c.admin_response IS NOT NULL AND c.admin_response <> ''
  AND NOT EXISTS (
    SELECT 1 FROM concern_messages cm
    WHERE cm.concern_id = c.concern_id AND cm.sender_role = 'admin'
      AND cm.message_text = c.admin_response AND cm.sent_at = COALESCE(c.responded_at, c.updated_at)
  );

INSERT INTO schema_migrations (migration_id)
VALUES ('015_concern_ticket_chat')
ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id);
