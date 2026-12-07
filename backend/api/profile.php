<?php
declare(strict_types=1);

require_once __DIR__ . '/../lib/bootstrap.php';
require_once __DIR__ . '/../services/EmailService.php';

function ensure_profile_settings_schema(PDO $pdo): bool
{
    try {
        if (database_column_type($pdo, 'users', 'profile_image_path') === '') {
            $pdo->exec('ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_image_path VARCHAR(255) NULL AFTER full_name');
        }
        $purposeType = database_column_type($pdo, 'email_verification_tokens', 'purpose');
        if ($purposeType !== '' && (!str_contains($purposeType, 'email_change_current') || !str_contains($purposeType, 'email_change_new'))) {
            $pdo->exec("ALTER TABLE email_verification_tokens MODIFY COLUMN purpose ENUM('registration', 'password_reset', 'guest', 'email_change', 'email_change_current', 'email_change_new') NOT NULL");
        }
        if (database_column_type($pdo, 'email_verification_tokens', 'user_id') === '') {
            $pdo->exec('ALTER TABLE email_verification_tokens ADD COLUMN IF NOT EXISTS user_id CHAR(36) NULL AFTER token_id');
        }
        $index = $pdo->prepare(
            "SELECT COUNT(*) FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'email_verification_tokens'
               AND INDEX_NAME = 'idx_email_tokens_user_purpose'"
        );
        $index->execute();
        if ((int) $index->fetchColumn() === 0) {
            $pdo->exec('ALTER TABLE email_verification_tokens ADD INDEX idx_email_tokens_user_purpose (user_id, purpose, created_at)');
        }
        try {
            $pdo->exec("INSERT INTO schema_migrations (migration_id) VALUES ('016_resident_profile_settings') ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id)");
            $pdo->exec("INSERT INTO schema_migrations (migration_id) VALUES ('017_two_step_email_change') ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id)");
        } catch (Throwable) {
            // The profile feature can still operate if this installation lacks migration tracking.
        }
        return database_column_type($pdo, 'users', 'profile_image_path') !== ''
            && database_column_type($pdo, 'email_verification_tokens', 'user_id') !== ''
            && str_contains(database_column_type($pdo, 'email_verification_tokens', 'purpose'), 'email_change_current')
            && str_contains(database_column_type($pdo, 'email_verification_tokens', 'purpose'), 'email_change_new');
    } catch (Throwable $error) {
        error_log('NovaLink resident profile schema could not be prepared: ' . $error->getMessage());
        return false;
    }
}

function profile_response_user(PDO $pdo, string $userId): array
{
    $statement = $pdo->prepare('SELECT profile_image_path FROM users WHERE user_id = ? LIMIT 1');
    $statement->execute([$userId]);
    $storedPath = $statement->fetchColumn();
    $user = session_user($pdo) ?? [];
    $user['profileImagePath'] = $storedPath
        ? '/backend/api/files.php?profile=1&v=' . rawurlencode(substr(hash('sha256', (string) $storedPath), 0, 12))
        : null;
    return $user;
}

function profile_household_record(PDO $pdo, string $userId): ?array
{
    $statement = $pdo->prepare(
        "SELECT h.homeowner_id AS id, h.block_lot AS blockLot, h.street,
                h.contact_number AS contactNumber, u.residency_type AS residencyType
         FROM homeowner_user_links hul
         JOIN homeowners h ON h.homeowner_id = hul.homeowner_id AND h.record_status = 'active'
         JOIN users u ON u.user_id = hul.user_id
         WHERE hul.user_id = ? LIMIT 1"
    );
    $statement->execute([$userId]);
    $household = $statement->fetch();
    return $household ?: null;
}

try {
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
        json_response(['error' => 'Method not allowed.'], 405);
    }
    require_csrf();
    $pdo = requireDbConnection();
    $input = request_data();
    $action = (string) ($input['action'] ?? '');
    $actor = require_auth($pdo, ['resident']);
    if (!ensure_profile_settings_schema($pdo)) {
        json_response(['error' => 'Profile settings could not prepare the required database fields. Check the database account’s ALTER TABLE permission.'], 409);
    }

    if ($action === 'prepare') {
        json_response([
            'success' => true,
            'user' => profile_response_user($pdo, $actor['id']),
            'household' => profile_household_record($pdo, $actor['id']),
        ]);
    }

    if ($action === 'update-household-details') {
        $contactNumber = required_string($input, 'contactNumber', 30, 'Household contact number');
        $pdo->beginTransaction();
        try {
            $lookup = $pdo->prepare(
                "SELECT h.homeowner_id AS id, h.block_lot AS blockLot, h.street,
                        h.contact_number AS contactNumber, u.residency_type AS residencyType
                 FROM homeowner_user_links hul
                 JOIN homeowners h ON h.homeowner_id = hul.homeowner_id AND h.record_status = 'active'
                 JOIN users u ON u.user_id = hul.user_id
                 WHERE hul.user_id = ? LIMIT 1 FOR UPDATE"
            );
            $lookup->execute([$actor['id']]);
            $before = $lookup->fetch();
            if (!$before) {
                $pdo->rollBack();
                json_response(['error' => 'Your account is not linked to an active household record yet. Contact the NHAI office.'], 409);
            }

            $blockLot = (string) $before['blockLot'];
            $street = (string) $before['street'];
            if ($before['residencyType'] !== 'renter') {
                $blockLot = required_string($input, 'blockLot', 100, 'Block and lot');
                $street = required_string($input, 'street', 120, 'Street');
                $duplicate = $pdo->prepare(
                    "SELECT homeowner_id FROM homeowners
                     WHERE record_status = 'active' AND homeowner_id <> ?
                       AND LOWER(TRIM(block_lot)) = LOWER(TRIM(?))
                       AND LOWER(TRIM(street)) = LOWER(TRIM(?))
                     LIMIT 1 FOR UPDATE"
                );
                $duplicate->execute([$before['id'], $blockLot, $street]);
                if ($duplicate->fetchColumn()) {
                    $pdo->rollBack();
                    json_response(['error' => 'Another active household record already uses that address. Contact the NHAI office to correct it.'], 409);
                }
            }

            $update = $pdo->prepare(
                'UPDATE homeowners SET block_lot = ?, street = ?, contact_number = ? WHERE homeowner_id = ? AND record_status = \'active\''
            );
            $update->execute([$blockLot, $street, $contactNumber, $before['id']]);
            if ($before['residencyType'] !== 'renter') {
                $syncAddress = $pdo->prepare(
                    'UPDATE users u JOIN homeowner_user_links hul ON hul.user_id = u.user_id SET u.requested_address = ? WHERE hul.homeowner_id = ?'
                );
                $syncAddress->execute([$blockLot . ', ' . $street, $before['id']]);
            }
            $pdo->commit();
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $error;
        }

        $after = [
            'blockLot' => $blockLot,
            'street' => $street,
            'contactNumber' => $contactNumber,
        ];
        audit_log($pdo, $actor['id'], 'profile.household_details_updated', 'homeowner', (string) $before['id'], [
            'blockLot' => $before['blockLot'],
            'street' => $before['street'],
            'contactNumber' => $before['contactNumber'],
        ], $after);
        json_response([
            'success' => true,
            'user' => profile_response_user($pdo, $actor['id']),
            'household' => profile_household_record($pdo, $actor['id']),
            'message' => 'Household details updated.',
        ]);
    }

    if ($action === 'update-name') {
        $fullName = required_string($input, 'fullName', 120, 'Name');
        if (preg_match('/[\\x00-\\x1F\\x7F]/', $fullName)) {
            json_response(['error' => 'Name cannot contain control characters.'], 422);
        }
        $beforeQuery = $pdo->prepare('SELECT full_name FROM users WHERE user_id = ? LIMIT 1');
        $beforeQuery->execute([$actor['id']]);
        $before = (string) $beforeQuery->fetchColumn();
        if ($before === $fullName) {
            json_response(['success' => true, 'user' => profile_response_user($pdo, $actor['id']), 'message' => 'Your name is already up to date.']);
        }
        $pdo->prepare('UPDATE users SET full_name = ? WHERE user_id = ?')->execute([$fullName, $actor['id']]);
        audit_log($pdo, $actor['id'], 'profile.name_changed', 'user', $actor['id'], ['fullName' => $before], ['fullName' => $fullName]);
        json_response(['success' => true, 'user' => profile_response_user($pdo, $actor['id']), 'message' => 'Your account name was updated.']);
    }

    if ($action === 'request-email-change') {
        $password = (string) ($input['currentPassword'] ?? '');
        $passwordQuery = $pdo->prepare('SELECT password_hash, email FROM users WHERE user_id = ? LIMIT 1');
        $passwordQuery->execute([$actor['id']]);
        $account = $passwordQuery->fetch();
        if (!$account || !password_verify($password, (string) $account['password_hash'])) {
            json_response(['error' => 'Current password is incorrect.'], 422);
        }
        enforce_rate_limit($pdo, 'profile-email-change', $actor['id'], 3, 900, 1800);
        $pdo->prepare("UPDATE email_verification_tokens SET consumed_at = UTC_TIMESTAMP() WHERE user_id = ? AND purpose IN ('email_change_current', 'email_change_new', 'email_change') AND consumed_at IS NULL")
            ->execute([$actor['id']]);
        $code = (string) random_int(100000, 999999);
        $tokenId = uuid_v4();
        $insert = $pdo->prepare(
            "INSERT INTO email_verification_tokens
             (token_id, user_id, email, full_name, purpose, code_hash, expires_at)
             VALUES (?, ?, ?, ?, 'email_change_current', ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE))"
        );
        $insert->execute([$tokenId, $actor['id'], $account['email'], $actor['fullName'], password_hash($code, PASSWORD_DEFAULT)]);
        $delivery = (new EmailService($pdo))->sendOtpEmail((string) $account['email'], $actor['fullName'], $code, 'Confirm Email Change');
        if (empty($delivery['success'])) {
            $pdo->prepare('UPDATE email_verification_tokens SET consumed_at = UTC_TIMESTAMP() WHERE token_id = ?')->execute([$tokenId]);
            json_response(['error' => 'The verification code could not be delivered to that address.'], 502);
        }
        audit_log($pdo, $actor['id'], 'profile.email_change_confirmation_sent', 'user', $actor['id']);
        json_response(['success' => true, 'message' => 'A confirmation code was sent to your current email address.']);
    }

    if ($action === 'verify-current-email') {
        $code = required_string($input, 'code', 6, 'Verification code');
        if (!preg_match('/^\\d{6}$/', $code)) {
            json_response(['error' => 'Enter the six-digit verification code.'], 422);
        }
        enforce_rate_limit($pdo, 'profile-email-change-current-verify', $actor['id'], 8, 900, 1800);
        $lookup = $pdo->prepare(
            "SELECT token_id, code_hash, attempt_count FROM email_verification_tokens
             WHERE user_id = ? AND purpose = 'email_change_current'
               AND verified_at IS NULL AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP()
             ORDER BY created_at DESC LIMIT 1"
        );
        $lookup->execute([$actor['id']]);
        $token = $lookup->fetch();
        if (!$token || (int) $token['attempt_count'] >= 5 || !password_verify($code, (string) $token['code_hash'])) {
            if ($token) {
                $pdo->prepare('UPDATE email_verification_tokens SET attempt_count = attempt_count + 1 WHERE token_id = ?')->execute([$token['token_id']]);
            }
            json_response(['error' => 'The confirmation code is invalid or expired.'], 422);
        }
        $pdo->prepare('UPDATE email_verification_tokens SET verified_at = UTC_TIMESTAMP(), attempt_count = attempt_count + 1 WHERE token_id = ?')
            ->execute([$token['token_id']]);
        audit_log($pdo, $actor['id'], 'profile.current_email_confirmed', 'user', $actor['id']);
        json_response(['success' => true, 'message' => 'Current email confirmed. You can now verify your new email address.']);
    }

    if ($action === 'request-new-email-change') {
        $email = normalize_email($input['email'] ?? '');
        enforce_rate_limit($pdo, 'profile-email-change-new', $actor['id'], 3, 900, 1800);
        $current = $pdo->prepare(
            "SELECT token_id FROM email_verification_tokens
             WHERE user_id = ? AND purpose = 'email_change_current'
               AND verified_at IS NOT NULL AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP()
             ORDER BY created_at DESC LIMIT 1"
        );
        $current->execute([$actor['id']]);
        $authorization = $current->fetchColumn();
        if (!$authorization) {
            json_response(['error' => 'Confirm your current email address first, then request a code for the new address.'], 409);
        }
        $accountQuery = $pdo->prepare('SELECT email FROM users WHERE user_id = ? LIMIT 1');
        $accountQuery->execute([$actor['id']]);
        $currentEmail = (string) $accountQuery->fetchColumn();
        if (strtolower($currentEmail) === $email) {
            json_response(['error' => 'Enter an email address different from your current one.'], 422);
        }
        $exists = $pdo->prepare('SELECT user_id FROM users WHERE email = ? AND user_id <> ? LIMIT 1');
        $exists->execute([$email, $actor['id']]);
        if ($exists->fetch()) {
            json_response(['error' => 'That email address is already attached to an account.'], 409);
        }
        $code = (string) random_int(100000, 999999);
        $tokenId = uuid_v4();
        $insert = $pdo->prepare(
            "INSERT INTO email_verification_tokens
             (token_id, user_id, email, full_name, purpose, code_hash, expires_at)
             VALUES (?, ?, ?, ?, 'email_change_new', ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE))"
        );
        $insert->execute([$tokenId, $actor['id'], $email, $actor['fullName'], password_hash($code, PASSWORD_DEFAULT)]);
        $delivery = (new EmailService($pdo))->sendOtpEmail($email, $actor['fullName'], $code, 'Verify New Account Email');
        if (empty($delivery['success'])) {
            $pdo->prepare('UPDATE email_verification_tokens SET consumed_at = UTC_TIMESTAMP() WHERE token_id = ?')->execute([$tokenId]);
            json_response(['error' => 'The verification code could not be delivered to that address.'], 502);
        }
        $pdo->prepare('UPDATE email_verification_tokens SET consumed_at = UTC_TIMESTAMP() WHERE token_id = ?')->execute([$authorization]);
        audit_log($pdo, $actor['id'], 'profile.new_email_verification_sent', 'user', $actor['id'], null, ['newEmail' => $email]);
        json_response(['success' => true, 'email' => $email, 'message' => 'Current email confirmed. A second code was sent to your new email address.']);
    }

    if ($action === 'verify-email-change') {
        $email = normalize_email($input['email'] ?? '');
        $code = required_string($input, 'code', 6, 'Verification code');
        if (!preg_match('/^\d{6}$/', $code)) {
            json_response(['error' => 'Enter the six-digit verification code.'], 422);
        }
        enforce_rate_limit($pdo, 'profile-email-change-verify', $actor['id'], 8, 900, 1800);
        $lookup = $pdo->prepare(
            "SELECT token_id, code_hash, attempt_count FROM email_verification_tokens
             WHERE user_id = ? AND email = ? AND purpose = 'email_change_new'
               AND verified_at IS NULL AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP()
             ORDER BY created_at DESC LIMIT 1"
        );
        $lookup->execute([$actor['id'], $email]);
        $token = $lookup->fetch();
        if (!$token || (int) $token['attempt_count'] >= 5 || !password_verify($code, (string) $token['code_hash'])) {
            if ($token) {
                $pdo->prepare('UPDATE email_verification_tokens SET attempt_count = attempt_count + 1 WHERE token_id = ?')->execute([$token['token_id']]);
            }
            json_response(['error' => 'The verification code is invalid or expired.'], 422);
        }
        $exists = $pdo->prepare('SELECT user_id FROM users WHERE email = ? AND user_id <> ? LIMIT 1');
        $exists->execute([$email, $actor['id']]);
        if ($exists->fetch()) {
            json_response(['error' => 'That email address is already attached to another account.'], 409);
        }
        $pdo->beginTransaction();
        try {
            $update = $pdo->prepare('UPDATE users SET email = ?, email_verified = 1, email_verified_at = UTC_TIMESTAMP() WHERE user_id = ?');
            $update->execute([$email, $actor['id']]);
            $pdo->prepare('UPDATE email_verification_tokens SET verified_at = UTC_TIMESTAMP(), consumed_at = UTC_TIMESTAMP(), attempt_count = attempt_count + 1 WHERE token_id = ?')
                ->execute([$token['token_id']]);
            $pdo->commit();
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $error;
        }
        session_regenerate_id(true);
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        audit_log($pdo, $actor['id'], 'profile.email_changed', 'user', $actor['id'], ['email' => $actor['email']], ['email' => $email]);
        json_response(['success' => true, 'user' => profile_response_user($pdo, $actor['id']), 'csrfToken' => csrf_token()]);
    }

    if ($action === 'upload-photo' || $action === 'remove-photo') {
        $beforeQuery = $pdo->prepare('SELECT profile_image_path FROM users WHERE user_id = ? LIMIT 1');
        $beforeQuery->execute([$actor['id']]);
        $before = $beforeQuery->fetchColumn() ?: null;
        $newPath = null;
        if ($action === 'upload-photo') {
            $upload = $_FILES['image'] ?? null;
            if (!$upload || (int) ($upload['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || (int) ($upload['size'] ?? 0) <= 0 || (int) $upload['size'] > 5 * 1024 * 1024) {
                json_response(['error' => 'Choose a profile image up to 5 MB.'], 422);
            }
            $mime = (new finfo(FILEINFO_MIME_TYPE))->file((string) $upload['tmp_name']);
            $extensions = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
            if (!isset($extensions[$mime]) || !is_uploaded_file((string) $upload['tmp_name'])) {
                json_response(['error' => 'Profile pictures must be JPEG, PNG, or WebP images.'], 422);
            }
            $storage = __DIR__ . '/../storage/profile-images';
            if (!is_dir($storage) && !mkdir($storage, 0750, true) && !is_dir($storage)) {
                json_response(['error' => 'Profile image storage is unavailable.'], 500);
            }
            $newPath = bin2hex(random_bytes(16)) . '.' . $extensions[$mime];
            if (!move_uploaded_file((string) $upload['tmp_name'], $storage . '/' . $newPath)) {
                json_response(['error' => 'Profile picture could not be saved.'], 500);
            }
        }
        $update = $pdo->prepare('UPDATE users SET profile_image_path = ? WHERE user_id = ?');
        $update->execute([$newPath, $actor['id']]);
        if ($before && $before !== $newPath) {
            $oldFile = __DIR__ . '/../storage/profile-images/' . basename((string) $before);
            if (is_file($oldFile)) @unlink($oldFile);
        }
        audit_log($pdo, $actor['id'], $action === 'upload-photo' ? 'profile.photo_updated' : 'profile.photo_removed', 'user', $actor['id']);
        json_response(['success' => true, 'user' => profile_response_user($pdo, $actor['id'])]);
    }

    json_response(['error' => 'Unknown profile action.'], 400);
} catch (Throwable $error) {
    api_exception($error);
}
