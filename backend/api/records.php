<?php
declare(strict_types=1);

require_once __DIR__ . '/../lib/bootstrap.php';
require_once __DIR__ . '/../lib/state_repository.php';
require_once __DIR__ . '/../services/EmailService.php';

function homeowner_for_user(PDO $pdo, string $userId): array
{
    $statement = $pdo->prepare(
        "SELECT h.homeowner_id AS id, h.owner_name AS ownerName, h.email,
                u.residency_type AS residencyType
         FROM homeowner_user_links hul
         JOIN homeowners h ON h.homeowner_id = hul.homeowner_id
         JOIN users u ON u.user_id = hul.user_id
         WHERE hul.user_id = ? AND h.record_status = 'active' LIMIT 1"
    );
    $statement->execute([$userId]);
    $homeowner = $statement->fetch();
    if (!$homeowner) {
        json_response(['error' => 'Your account is not linked to an active homeowner record. Contact the NHAI office.'], 409);
    }
    return $homeowner;
}

function safe_notification(PDO $pdo, string $email, string $name, string $subject, string $message, string $type): bool
{
    try {
        $result = (new EmailService($pdo))->sendNotification($email, $name, $subject, $message, $type);
        return (bool) ($result['success'] ?? false);
    } catch (Throwable $error) {
        error_log('NovaLink notification failure: ' . $error->getMessage());
        return false;
    }
}

function fetch_row(PDO $pdo, string $sql, array $params): ?array
{
    $statement = $pdo->prepare($sql);
    $statement->execute($params);
    $row = $statement->fetch();
    return $row ?: null;
}

function required_audit_log(
    PDO $pdo,
    ?string $actorId,
    string $action,
    string $entityType,
    ?string $entityId,
    mixed $before = null,
    mixed $after = null
): void {
    $statement = $pdo->prepare(
        'INSERT INTO audit_logs
         (actor_user_id, action_name, entity_type, entity_id, before_json, after_json, ip_address, user_agent)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $statement->execute([
        $actorId,
        $action,
        $entityType,
        $entityId,
        $before === null ? null : json_encode($before, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
        $after === null ? null : json_encode($after, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
        client_ip(),
        substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255),
    ]);
}

function normalized_block_lot(string $value): string
{
    return strtolower((string) preg_replace('/[^a-z0-9]+/i', '', trim($value)));
}

function require_iso_date(array $input, string $key): string
{
    $value = required_string($input, $key, 10, $key);
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('UTC'));
    if (!$date || $date->format('Y-m-d') !== $value) {
        json_response(['error' => "{$key} must use YYYY-MM-DD format."], 422);
    }
    return $value;
}

function validated_occupants(array $input): array
{
    $occupants = $input['occupants'] ?? [];
    if (!is_array($occupants) || count($occupants) > 20) {
        json_response(['error' => 'Occupants must be a list of no more than 20 people.'], 422);
    }
    $validated = [];
    foreach ($occupants as $occupant) {
        if (!is_array($occupant)) {
            json_response(['error' => 'Each occupant must include a name and relationship.'], 422);
        }
        $validated[] = [
            'fullName' => required_string($occupant, 'fullName', 120, 'Occupant name'),
            'relationship' => required_string($occupant, 'relationship', 60, 'Occupant relationship'),
        ];
    }
    return $validated;
}

function create_sticker_number(PDO $pdo, string $period): string
{
    for ($attempt = 0; $attempt < 10; $attempt++) {
        $year = preg_replace('/\D+/', '', explode('-', $period)[0] ?? gmdate('Y')) ?: gmdate('Y');
        $number = 'NVL-' . $year . '-' . str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $check = $pdo->prepare('SELECT renewal_id FROM vehicle_sticker_renewals WHERE sticker_number = ? LIMIT 1');
        $check->execute([$number]);
        if (!$check->fetch()) {
            return $number;
        }
    }
    throw new RuntimeException('Could not generate a unique sticker number.');
}

function create_visitor_pass_code(PDO $pdo): string
{
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for ($attempt = 0; $attempt < 12; $attempt++) {
        $suffix = '';
        for ($index = 0; $index < 8; $index++) {
            $suffix .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        }
        $code = 'NVL-' . $suffix;
        $check = $pdo->prepare('SELECT visitor_pass_id FROM visitor_passes WHERE pass_code = ? LIMIT 1');
        $check->execute([$code]);
        if (!$check->fetch()) {
            return $code;
        }
    }
    throw new RuntimeException('A unique visitor pass could not be generated.');
}

function required_visitor_pass_code(array $input): string
{
    $code = strtoupper(required_string($input, 'passCode', 20, 'Visitor pass code'));
    $code = preg_replace('/\s+/', '', $code) ?? '';
    if (!preg_match('/^NVL-[A-HJ-NP-Z2-9]{8}$/', $code)) {
        json_response(['error' => 'Enter a valid visitor pass code in the format NVL-XXXXXXXX.'], 422);
    }
    return $code;
}

function payment_amount_cents(mixed $value): int
{
    if (!is_numeric($value)) {
        json_response(['error' => 'Enter a valid payment amount.'], 422);
    }
    $cents = (int) round((float) $value * 100);
    if ($cents <= 0 || $cents > 100_000_000) {
        json_response(['error' => 'Enter a valid payment amount.'], 422);
    }
    return $cents;
}

function store_payment_proof(): array
{
    if (!isset($_FILES['proof']) || $_FILES['proof']['error'] !== UPLOAD_ERR_OK) {
        json_response(['error' => 'A payment-proof image is required.'], 422);
    }
    $file = $_FILES['proof'];
    if ((int) $file['size'] <= 0 || (int) $file['size'] > 5_242_880) {
        json_response(['error' => 'Payment proof must be no larger than 5 MB.'], 422);
    }
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = (string) $finfo->file($file['tmp_name']);
    $extensions = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    if (!isset($extensions[$mime])) {
        json_response(['error' => 'Payment proof must be a JPEG, PNG, or WebP image.'], 422);
    }
    $storage = __DIR__ . '/../storage/payment-proofs';
    if (!is_dir($storage) && !mkdir($storage, 0750, true) && !is_dir($storage)) {
        throw new RuntimeException('Payment-proof storage is unavailable.');
    }
    $storedName = bin2hex(random_bytes(24)) . '.' . $extensions[$mime];
    $target = $storage . '/' . $storedName;
    if (!move_uploaded_file($file['tmp_name'], $target)) {
        throw new RuntimeException('Payment proof could not be stored.');
    }
    return [
        'storedName' => $storedName,
        'originalName' => basename((string) $file['name']),
        'mime' => $mime,
        'size' => (int) $file['size'],
        'target' => $target,
    ];
}

function store_reservation_refund_proof(): array
{
    if (!isset($_FILES['refundProof']) || (int) ($_FILES['refundProof']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        json_response(['error' => 'Upload a screenshot of the completed refund.'], 422);
    }
    $file = $_FILES['refundProof'];
    if ((int) ($file['size'] ?? 0) <= 0 || (int) $file['size'] > 5_242_880) {
        json_response(['error' => 'Refund proof must be no larger than 5 MB.'], 422);
    }
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = (string) $finfo->file((string) $file['tmp_name']);
    $extensions = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    if (!isset($extensions[$mime])) {
        json_response(['error' => 'Refund proof must be a JPEG, PNG, or WebP image.'], 422);
    }
    $storage = __DIR__ . '/../storage/reservation-refunds';
    if (!is_dir($storage) && !mkdir($storage, 0750, true) && !is_dir($storage)) {
        throw new RuntimeException('Refund-proof storage is unavailable.');
    }
    $storedName = bin2hex(random_bytes(24)) . '.' . $extensions[$mime];
    $target = $storage . '/' . $storedName;
    if (!move_uploaded_file((string) $file['tmp_name'], $target)) {
        throw new RuntimeException('Refund proof could not be stored.');
    }
    return [
        'storedName' => $storedName,
        'originalName' => basename((string) $file['name']),
        'mime' => $mime,
        'size' => (int) $file['size'],
        'target' => $target,
    ];
}

function allocate_payment_credit(PDO $pdo, string $paymentId, string $homeownerId, int $creditCents): array
{
    $dues = $pdo->prepare(
        "SELECT dues_id, amount_due, penalty_amount FROM dues
         WHERE homeowner_id = ? AND status = 'unpaid' ORDER BY billing_month FOR UPDATE"
    );
    $dues->execute([$homeownerId]);
    $allocated = $pdo->prepare(
        'SELECT COALESCE(SUM(amount_applied), 0) FROM payment_allocations WHERE dues_id = ?'
    );
    $allocation = $pdo->prepare(
        'INSERT INTO payment_allocations (allocation_id, payment_id, dues_id, amount_applied)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE amount_applied = amount_applied + VALUES(amount_applied)'
    );
    $markPaid = $pdo->prepare("UPDATE dues SET status = 'paid' WHERE dues_id = ?");
    $remainingCents = $creditCents;
    $paidCount = 0;
    $allocationCount = 0;
    foreach ($dues->fetchAll() as $due) {
        if ($remainingCents <= 0) {
            break;
        }
        $allocated->execute([$due['dues_id']]);
        $requiredCents = max(0, (int) round(
            ((float) $due['amount_due'] + (float) $due['penalty_amount'] - (float) $allocated->fetchColumn()) * 100
        ));
        if ($requiredCents <= 0) {
            $markPaid->execute([$due['dues_id']]);
            continue;
        }
        $appliedCents = min($remainingCents, $requiredCents);
        $allocation->execute([uuid_v4(), $paymentId, $due['dues_id'], $appliedCents / 100]);
        $allocationCount++;
        if ($appliedCents >= $requiredCents) {
            $markPaid->execute([$due['dues_id']]);
            $paidCount++;
        }
        $remainingCents -= $appliedCents;
    }
    return [
        'remainingCents' => $remainingCents,
        'paidCount' => $paidCount,
        'allocationCount' => $allocationCount,
    ];
}

try {
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
        json_response(['error' => 'Method not allowed.'], 405);
    }
    require_csrf();
    $pdo = requireDbConnection();
    $input = request_data();
    $resource = (string) ($input['resource'] ?? '');
    $action = (string) ($input['action'] ?? '');

    if ($resource === 'login-slides') {
        $actor = require_auth($pdo, ['admin']);
        if ($action === 'add') {
            $existing = $pdo->query(
                "SELECT setting_value FROM system_settings WHERE LEFT(setting_key, 12) = 'login_slide_'"
            )->fetchAll(PDO::FETCH_COLUMN);
            if (count($existing) >= 8) {
                json_response(['error' => 'The login slideshow can contain up to 8 images. Remove an image before adding another.'], 409);
            }
            $file = $_FILES['image'] ?? null;
            if (!$file || (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || (int) ($file['size'] ?? 0) <= 0) {
                json_response(['error' => 'Choose an image to add to the login slideshow.'], 422);
            }
            if ((int) $file['size'] > 5_242_880) {
                json_response(['error' => 'Login slideshow images must be no larger than 5 MB.'], 422);
            }
            $mime = (new finfo(FILEINFO_MIME_TYPE))->file((string) $file['tmp_name']);
            $extensions = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
            if (!isset($extensions[$mime]) || !is_uploaded_file((string) $file['tmp_name'])) {
                json_response(['error' => 'Choose a JPEG, PNG, or WebP image.'], 422);
            }
            $storage = __DIR__ . '/../storage/login-slides';
            if (!is_dir($storage) && !mkdir($storage, 0750, true) && !is_dir($storage)) {
                throw new RuntimeException('Login slideshow storage is unavailable.');
            }
            $id = uuid_v4();
            $storedName = bin2hex(random_bytes(24)) . '.' . $extensions[$mime];
            $target = $storage . '/' . $storedName;
            if (!move_uploaded_file((string) $file['tmp_name'], $target)) {
                throw new RuntimeException('The slideshow image could not be stored.');
            }
            $sortOrder = 0;
            foreach ($existing as $settingValue) {
                $sortOrder = max($sortOrder, (int) explode('|', (string) $settingValue, 2)[0]);
            }
            $settingKey = 'login_slide_' . $id;
            try {
                $insert = $pdo->prepare(
                    'INSERT INTO system_settings (setting_key, setting_value, updated_by_user_id) VALUES (?, ?, ?)'
                );
                $insert->execute([$settingKey, ($sortOrder + 1) . '|' . $storedName, $actor['id']]);
                audit_log($pdo, $actor['id'], 'login_slide.upload', 'login_slide', $id, null, ['mimeType' => $mime, 'size' => (int) $file['size']]);
            } catch (Throwable $error) {
                @unlink($target);
                throw $error;
            }
            json_response(['success' => true, 'id' => $id], 201);
        }
        if ($action === 'remove') {
            $id = required_string($input, 'id', 36, 'Slideshow image ID');
            if (!preg_match('/^[0-9a-f-]{36}$/i', $id)) {
                json_response(['error' => 'Invalid slideshow image ID.'], 422);
            }
            $settingKey = 'login_slide_' . $id;
            $select = $pdo->prepare('SELECT setting_value FROM system_settings WHERE setting_key = ? LIMIT 1');
            $select->execute([$settingKey]);
            $settingValue = $select->fetchColumn();
            if ($settingValue === false) {
                json_response(['error' => 'Slideshow image not found.'], 404);
            }
            $delete = $pdo->prepare('DELETE FROM system_settings WHERE setting_key = ?');
            $delete->execute([$settingKey]);
            audit_log($pdo, $actor['id'], 'login_slide.remove', 'login_slide', $id, ['stored' => true], null);
            [, $storedName] = array_pad(explode('|', (string) $settingValue, 2), 2, '');
            $base = realpath(__DIR__ . '/../storage/login-slides');
            $path = $base && $storedName !== '' ? realpath($base . DIRECTORY_SEPARATOR . basename($storedName)) : false;
            if ($base && $path && str_starts_with($path, $base . DIRECTORY_SEPARATOR) && is_file($path)) {
                @unlink($path);
            }
            json_response(['success' => true]);
        }
        json_response(['error' => 'Invalid login slideshow action.'], 400);
    }

    if ($resource === 'users') {
        if ($action === 'request-address') {
            $actor = require_auth($pdo, ['resident']);
            $address = required_string($input, 'requestedAddress', 190, 'Household address');
            $linkedHousehold = fetch_row(
                $pdo,
                "SELECT h.homeowner_id FROM homeowner_user_links hul
                 JOIN homeowners h ON h.homeowner_id = hul.homeowner_id
                 WHERE hul.user_id = ? AND h.record_status = 'active' LIMIT 1",
                [$actor['id']]
            );
            if ($linkedHousehold) {
                json_response(['error' => 'Your account is already linked to a household. Contact NHAI if the address needs correcting.'], 409);
            }
            $before = fetch_row($pdo, 'SELECT requested_address AS requestedAddress FROM users WHERE user_id = ?', [$actor['id']]);
            $update = $pdo->prepare('UPDATE users SET requested_address = ? WHERE user_id = ?');
            $update->execute([$address, $actor['id']]);
            audit_log($pdo, $actor['id'], 'user.address_request', 'user', $actor['id'], $before, ['requestedAddress' => $address]);
            json_response(['success' => true]);
        }

        $actor = require_auth($pdo, ['admin']);

        if ($action === 'create') {
            $fullName = required_string($input, 'fullName', 120, 'Full name');
            $email = normalize_email($input['email'] ?? '');
            $role = require_choice($input, 'role', ['admin', 'security', 'resident']);
            $password = require_password($input['password'] ?? '');
            $homeownerId = optional_string($input, 'homeownerId', 36);
            $roleMap = ['admin' => 1, 'security' => 2, 'resident' => 3];
            $exists = fetch_row($pdo, 'SELECT user_id FROM users WHERE email = ? LIMIT 1', [$email]);
            if ($exists) {
                json_response(['error' => 'An account already exists for this email address.'], 409);
            }

            $pdo->beginTransaction();
            try {
                $id = uuid_v4();
                $insert = $pdo->prepare(
                    "INSERT INTO users
                     (user_id, role_id, full_name, email, password_hash, account_status, email_verified,
                      email_verified_at, approved_by_user_id, approved_at, force_password_change)
                     VALUES (?, ?, ?, ?, ?, 'active', 1, UTC_TIMESTAMP(), ?, UTC_TIMESTAMP(), 1)"
                );
                $insert->execute([$id, $roleMap[$role], $fullName, $email, password_hash($password, PASSWORD_DEFAULT), $actor['id']]);
                if ($role === 'resident' && $homeownerId) {
                    $lockedHomeowner = fetch_row(
                        $pdo,
                        "SELECT homeowner_id FROM homeowners WHERE homeowner_id = ? AND record_status = 'active' LIMIT 1 FOR UPDATE",
                        [$homeownerId]
                    );
                    if (!$lockedHomeowner) {
                        throw new RuntimeException('The selected homeowner record is unavailable.');
                    }
                    $linkedCount = fetch_row(
                        $pdo,
                        "SELECT COUNT(*) AS accountCount FROM homeowner_user_links hul
                         JOIN users linked_user ON linked_user.user_id = hul.user_id
                         WHERE hul.homeowner_id = ? AND linked_user.account_status IN ('pending', 'active', 'inactive')",
                        [$homeownerId]
                    );
                    if ((int) ($linkedCount['accountCount'] ?? 0) >= 2) {
                        throw new RuntimeException('This household already has the maximum of two resident accounts.');
                    }
                    $link = $pdo->prepare(
                        "INSERT INTO homeowner_user_links (homeowner_id, user_id, linked_by_user_id)
                         SELECT homeowner_id, ?, ? FROM homeowners
                         WHERE homeowner_id = ? AND record_status = 'active'"
                    );
                    $link->execute([$id, $actor['id'], $homeownerId]);
                    if ($link->rowCount() !== 1) {
                        throw new RuntimeException('The selected homeowner record is unavailable.');
                    }
                }
                $pdo->commit();
                audit_log($pdo, $actor['id'], 'user.create', 'user', $id, null, ['email' => $email, 'role' => $role]);
                $mailSent = safe_notification(
                    $pdo, $email, $fullName, 'Your NovaLink account is ready',
                    'An NHAI administrator created your account. Sign in with the password provided to you through an approved private channel. You will be asked to change it.',
                    'account_created'
                );
                json_response(['success' => true, 'id' => $id, 'emailDelivered' => $mailSent], 201);
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
        }

        if ($action === 'status') {
            $id = required_string($input, 'id', 36, 'User ID');
            $status = require_choice($input, 'status', ['active', 'rejected', 'inactive', 'archived']);
            if ($status === 'archived' && !account_lifecycle_available($pdo)) {
                json_response(['error' => 'Account archival requires database migration 005.'], 409);
            }
            $reason = $status === 'active' ? null : required_string($input, 'reason', 500, 'Reason');
            if ($id === $actor['id'] && $status !== 'active') {
                json_response(['error' => 'You cannot deactivate your own active session.'], 422);
            }

            $pdo->beginTransaction();
            try {
                $before = fetch_row(
                    $pdo,
                    "SELECT u.user_id AS id, u.email, u.full_name AS fullName,
                            u.account_status AS status, u.email_verified AS emailVerified,
                            u.requested_address AS requestedAddress, u.residency_type AS residencyType,
                            u.requested_owner_name AS requestedOwnerName,
                            u.requested_owner_email AS requestedOwnerEmail, r.role_name AS role
                     FROM users u JOIN roles r ON r.role_id = u.role_id
                     WHERE u.user_id = ? LIMIT 1 FOR UPDATE",
                    [$id]
                );
                if (!$before) {
                    $pdo->rollBack();
                    json_response(['error' => 'User not found.'], 404);
                }
                $existingHouseholdLink = null;
                if ($status === 'active' && $before['role'] === 'resident') {
                    $homeownerLink = fetch_row(
                        $pdo,
                        "SELECT hul.homeowner_id FROM homeowner_user_links hul
                         JOIN homeowners h ON h.homeowner_id = hul.homeowner_id AND h.record_status = 'active'
                         WHERE hul.user_id = ? LIMIT 1",
                        [$id]
                    );
                    $existingHouseholdLink = $homeownerLink['homeowner_id'] ?? null;
                }
                $approvedHouseholdId = null;
                if ($status === 'active' && $before['role'] === 'resident'
                    && $before['status'] === 'pending' && $before['requestedAddress']
                    && !$existingHouseholdLink) {
                    if (!(bool) $before['emailVerified']) {
                        $pdo->rollBack();
                        json_response(['error' => 'Verify the resident email before approving the registration.'], 422);
                    }
                    $createHousehold = filter_var($input['createHousehold'] ?? false, FILTER_VALIDATE_BOOLEAN);
                    if ($createHousehold) {
                        if ($before['residencyType'] !== 'homeowner') {
                            $pdo->rollBack();
                            json_response(['error' => 'A renter must be linked to an existing homeowner record.'], 422);
                        }
                        $blockLot = required_string($input, 'newHouseholdBlockLot', 100, 'Block and lot');
                        $street = required_string($input, 'newHouseholdStreet', 120, 'Street');
                        $contactNumber = optional_string($input, 'newHouseholdContactNumber', 30) ?? '';
                        $duplicateHousehold = fetch_row(
                            $pdo,
                            "SELECT homeowner_id FROM homeowners
                             WHERE record_status = 'active'
                               AND LOWER(TRIM(block_lot)) = LOWER(TRIM(?))
                               AND LOWER(TRIM(street)) = LOWER(TRIM(?))
                             LIMIT 1 FOR UPDATE",
                            [$blockLot, $street]
                        );
                        if ($duplicateHousehold) {
                            $pdo->rollBack();
                            json_response(['error' => 'A homeowner record already exists at that block, lot, and street. Select the existing record instead.'], 409);
                        }
                        $approvedHouseholdId = uuid_v4();
                        $pdo->prepare(
                            'INSERT INTO homeowners
                             (homeowner_id, owner_name, block_lot, street, contact_number, email)
                             VALUES (?, ?, ?, ?, ?, ?)'
                        )->execute([
                            $approvedHouseholdId, $before['fullName'], $blockLot, $street,
                            $contactNumber, $before['email'],
                        ]);
                        $homeowner = [
                            'id' => $approvedHouseholdId,
                            'ownerName' => $before['fullName'],
                            'email' => $before['email'],
                        ];
                    } else {
                        $approvedHouseholdId = required_string($input, 'homeownerId', 36, 'Household record');
                        $homeowner = fetch_row(
                            $pdo,
                            "SELECT homeowner_id AS id, owner_name AS ownerName, email
                             FROM homeowners WHERE homeowner_id = ? AND record_status = 'active'
                             LIMIT 1 FOR UPDATE",
                            [$approvedHouseholdId]
                        );
                    }
                    if (!$homeowner) {
                        $pdo->rollBack();
                        json_response(['error' => 'Select an active household record before approving this resident.'], 422);
                    }
                    if ($before['residencyType'] === 'renter') {
                        $ownerNameMatches = mb_strtolower(trim((string) $before['requestedOwnerName']), 'UTF-8')
                            === mb_strtolower(trim((string) $homeowner['ownerName']), 'UTF-8');
                        $ownerEmailMatches = strcasecmp((string) $before['requestedOwnerEmail'], (string) $homeowner['email']) === 0;
                        if (!$ownerNameMatches || !$ownerEmailMatches) {
                            $pdo->rollBack();
                            json_response(['error' => 'The renter’s supplied homeowner name and email do not match the selected household record. Verify the details or choose the correct record.'], 422);
                        }
                    }
                    $linkedCount = fetch_row(
                        $pdo,
                        "SELECT COUNT(*) AS accountCount
                         FROM homeowner_user_links hul
                         JOIN users linked_user ON linked_user.user_id = hul.user_id
                         WHERE hul.homeowner_id = ? AND hul.user_id <> ?
                           AND linked_user.account_status IN ('pending', 'active', 'inactive')",
                        [$approvedHouseholdId, $id]
                    );
                    if ((int) ($linkedCount['accountCount'] ?? 0) >= 2) {
                        $pdo->rollBack();
                        json_response(['error' => 'This household already has two resident accounts. Remove or unlink an account before approving another.'], 409);
                    }
                    $link = $pdo->prepare(
                        'INSERT INTO homeowner_user_links (homeowner_id, user_id, linked_by_user_id) VALUES (?, ?, ?)'
                    );
                    $link->execute([$approvedHouseholdId, $id, $actor['id']]);
                }
                if ($before['role'] === 'admin' && $before['status'] === 'active' && $status !== 'active') {
                    $activeAdmins = $pdo->query(
                        "SELECT u.user_id FROM users u JOIN roles r ON r.role_id = u.role_id
                         WHERE r.role_name = 'admin' AND u.account_status = 'active' FOR UPDATE"
                    )->fetchAll();
                    if (count($activeAdmins) <= 1) {
                        $pdo->rollBack();
                        json_response(['error' => 'The last active administrator cannot be deactivated or rejected.'], 422);
                    }
                }
                if (account_lifecycle_available($pdo)) {
                    $update = $pdo->prepare(
                        "UPDATE users
                         SET account_status = ?, approved_by_user_id = ?,
                             approved_at = CASE WHEN ? = 'active' THEN UTC_TIMESTAMP() ELSE approved_at END,
                             archived_at = CASE
                                 WHEN ? = 'archived' THEN UTC_TIMESTAMP()
                                 WHEN ? = 'active' THEN NULL
                                 ELSE archived_at
                             END
                         WHERE user_id = ?"
                    );
                    $update->execute([$status, $actor['id'], $status, $status, $status, $id]);
                } else {
                    $update = $pdo->prepare(
                        'UPDATE users SET account_status = ?, approved_by_user_id = ?, approved_at = CASE WHEN ? = \'active\' THEN UTC_TIMESTAMP() ELSE approved_at END WHERE user_id = ?'
                    );
                    $update->execute([$status, $actor['id'], $status, $id]);
                }
                if ($status === 'archived') {
                    $pdo->prepare('DELETE FROM homeowner_user_links WHERE user_id = ?')->execute([$id]);
                    $pdo->prepare('DELETE FROM password_reset_tokens WHERE user_id = ?')->execute([$id]);
                    $pdo->prepare('DELETE FROM email_verification_tokens WHERE email = ?')->execute([$before['email']]);
                }
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
            audit_log($pdo, $actor['id'], 'user.status', 'user', $id, $before, [
                'status' => $status,
                'reason' => $reason,
                'homeownerId' => $approvedHouseholdId,
            ]);
            if ($status === 'active' && $approvedHouseholdId) {
                audit_log($pdo, $actor['id'], 'user.homeowner_linked', 'user', $id, null, [
                    'homeownerId' => $approvedHouseholdId,
                ]);
            }
            $mailSent = safe_notification(
                $pdo, $before['email'], $before['fullName'], 'NovaLink account status updated',
                $approvedHouseholdId
                    ? 'Your email and household address were reviewed and your NovaLink resident account is approved. You can now sign in and use resident services.'
                    : "Your NovaLink account status is now {$status}." . ($reason ? " Reason: {$reason}" : '') . ' Contact the NHAI office if you have questions.',
                'account_status'
            );
            json_response(['success' => true, 'emailDelivered' => $mailSent]);
        }

        if ($action === 'delete') {
            if (!permanent_account_deletion_available($pdo)) {
                json_response(['error' => 'Permanent account removal requires database migration 011. Apply backend/migrations/011_permanent_account_removal.sql first.'], 409);
            }
            $id = required_string($input, 'id', 36, 'User ID');
            $confirmEmail = normalize_email($input['confirmEmail'] ?? '');
            if ($id === $actor['id']) {
                json_response(['error' => 'You cannot permanently remove your own administrator account.'], 422);
            }

            $pdo->beginTransaction();
            try {
                $target = fetch_row(
                    $pdo,
                    "SELECT u.user_id AS id, u.email, u.account_status AS status, r.role_name AS role
                     FROM users u JOIN roles r ON r.role_id = u.role_id
                     WHERE u.user_id = ? LIMIT 1 FOR UPDATE",
                    [$id]
                );
                if (!$target) {
                    $pdo->rollBack();
                    json_response(['error' => 'Account not found.'], 404);
                }
                if (!hash_equals(strtolower((string) $target['email']), $confirmEmail)) {
                    $pdo->rollBack();
                    json_response(['error' => 'Enter the account email exactly to confirm permanent removal.'], 422);
                }
                if ($target['role'] === 'admin' && $target['status'] === 'active') {
                    $activeAdmins = $pdo->query(
                        "SELECT u.user_id FROM users u JOIN roles r ON r.role_id = u.role_id
                         WHERE r.role_name = 'admin' AND u.account_status = 'active' FOR UPDATE"
                    )->fetchAll();
                    if (count($activeAdmins) <= 1) {
                        $pdo->rollBack();
                        json_response(['error' => 'The last active administrator account cannot be removed.'], 422);
                    }
                }

                $pdo->prepare('DELETE FROM notifications WHERE recipient_user_id = ? OR recipient_email = ?')->execute([$id, $target['email']]);
                $pdo->prepare('DELETE FROM email_verification_tokens WHERE email = ?')->execute([$target['email']]);
                $pdo->prepare('DELETE FROM audit_logs WHERE (entity_type = \'user\' AND entity_id = ?) OR actor_user_id = ?')->execute([$id, $id]);
                $loginAction = 'login:' . substr(hash('sha256', (string) $target['email']), 0, 32);
                $pdo->prepare('DELETE FROM rate_limits WHERE action_name = ?')->execute([$loginAction]);
                $delete = $pdo->prepare('DELETE FROM users WHERE user_id = ?');
                $delete->execute([$id]);
                if ($delete->rowCount() !== 1) {
                    throw new RuntimeException('The account could not be removed.');
                }
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                throw $error;
            }

            audit_log($pdo, $actor['id'], 'user.permanent_delete', 'account_purge', null, null, ['accountRemoved' => true]);
            json_response(['success' => true]);
        }

        if ($action === 'anonymize') {
            if (!account_lifecycle_available($pdo)) {
                json_response(['error' => 'Account anonymization requires database migration 005.'], 409);
            }
            $id = required_string($input, 'id', 36, 'User ID');
            $confirmEmail = normalize_email($input['confirmEmail'] ?? '');
            if ($id === $actor['id']) {
                json_response(['error' => 'You cannot anonymize your own administrator account.'], 422);
            }
            $pdo->beginTransaction();
            try {
                $before = fetch_row(
                    $pdo,
                    'SELECT user_id AS id, email, account_status AS status, anonymized_at AS anonymizedAt
                     FROM users WHERE user_id = ? LIMIT 1 FOR UPDATE',
                    [$id]
                );
                if (!$before) {
                    $pdo->rollBack();
                    json_response(['error' => 'User not found.'], 404);
                }
                if ($before['status'] !== 'archived') {
                    $pdo->rollBack();
                    json_response(['error' => 'Archive the account before anonymizing it.'], 422);
                }
                if ($before['anonymizedAt']) {
                    $pdo->rollBack();
                    json_response(['error' => 'This account has already been anonymized.'], 409);
                }
                if (!hash_equals(strtolower((string) $before['email']), $confirmEmail)) {
                    $pdo->rollBack();
                    json_response(['error' => 'Enter the account email exactly to confirm anonymization.'], 422);
                }

                $redactedEmail = 'archived-' . substr(str_replace('-', '', $id), 0, 20) . '@redacted.invalid';
                $passwordHash = password_hash(bin2hex(random_bytes(32)), PASSWORD_DEFAULT);
                $update = $pdo->prepare(
                    "UPDATE users
                     SET full_name = 'Former NovaLink User', email = ?, requested_address = NULL,
                         password_hash = ?, email_verified = 0, email_verified_at = NULL,
                         force_password_change = 1, failed_login_attempts = 0,
                         locked_until = NULL, anonymized_at = UTC_TIMESTAMP()
                     WHERE user_id = ?"
                );
                $update->execute([$redactedEmail, $passwordHash, $id]);
                $pdo->prepare('DELETE FROM homeowner_user_links WHERE user_id = ?')->execute([$id]);
                $pdo->prepare('DELETE FROM password_reset_tokens WHERE user_id = ?')->execute([$id]);
                $pdo->prepare('DELETE FROM email_verification_tokens WHERE email = ?')->execute([$before['email']]);
                $pdo->prepare('DELETE FROM notification_preferences WHERE user_id = ?')->execute([$id]);
                if (enhanced_notifications_available($pdo)) {
                    $redactNotifications = $pdo->prepare(
                        "UPDATE notifications
                         SET recipient_email = ?, recipient_name = 'Former NovaLink User',
                             subject = 'Archived notification',
                             message_text = 'Notification content removed during account anonymization.'
                         WHERE recipient_user_id = ? OR recipient_email = ?"
                    );
                    $redactNotifications->execute([$redactedEmail, $id, $before['email']]);
                }
                $scrubAudit = $pdo->prepare(
                    "UPDATE audit_logs SET before_json = NULL, after_json = JSON_OBJECT('account', 'anonymized')
                     WHERE entity_type = 'user' AND entity_id = ?"
                );
                $scrubAudit->execute([$id]);
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                throw $error;
            }
            audit_log($pdo, $actor['id'], 'user.anonymize', 'user', $id, null, ['account' => 'anonymized']);
            json_response(['success' => true]);
        }

        if ($action === 'update') {
            $id = required_string($input, 'id', 36, 'User ID');
            $fullName = required_string($input, 'fullName', 120, 'Full name');
            $email = normalize_email($input['email'] ?? '');
            $role = require_choice($input, 'role', ['admin', 'security', 'resident']);
            $homeownerId = optional_string($input, 'homeownerId', 36);
            $confirmRoleChange = ($input['confirmRoleChange'] ?? false) === true;
            $confirmAccessChange = ($input['confirmAccessChange'] ?? false) === true;
            if ($id === $actor['id'] && $role !== 'admin') {
                json_response(['error' => 'You cannot remove your own administrator role.'], 422);
            }
            $roleMap = ['admin' => 1, 'security' => 2, 'resident' => 3];
            $pdo->beginTransaction();
            try {
                $before = fetch_row(
                    $pdo,
                    "SELECT u.user_id AS id, u.full_name AS fullName, u.email,
                            u.role_id AS roleId, r.role_name AS role, u.account_status AS status,
                            u.requested_address AS requestedAddress,
                            h.homeowner_id AS homeownerId
                     FROM users u JOIN roles r ON r.role_id = u.role_id
                     LEFT JOIN homeowner_user_links hul ON hul.user_id = u.user_id
                     LEFT JOIN homeowners h ON h.homeowner_id = hul.homeowner_id AND h.record_status = 'active'
                     WHERE u.user_id = ? LIMIT 1 FOR UPDATE",
                    [$id]
                );
                if (!$before) {
                    $pdo->rollBack();
                    json_response(['error' => 'User not found.'], 404);
                }
                $roleChanged = $before['role'] !== $role;
                if ($roleChanged && !$confirmRoleChange) {
                    $pdo->rollBack();
                    json_response(['error' => 'Confirm the role change explicitly before saving.'], 422);
                }
                $homeownerChanged = $role === 'resident'
                    && (string) ($before['homeownerId'] ?? '') !== (string) $homeownerId;
                if ($before['status'] === 'pending' && $before['role'] === 'resident'
                    && $before['requestedAddress'] && $homeownerChanged) {
                    $pdo->rollBack();
                    json_response(['error' => 'Review and link this registration from the resident approval action so the address, household, and account are approved together.'], 409);
                }
                if ($homeownerChanged && !$confirmAccessChange) {
                    $pdo->rollBack();
                    json_response(['error' => 'Confirm the homeowner-link change explicitly before saving.'], 422);
                }
                if ($roleChanged && $before['role'] === 'admin' && $before['status'] === 'active') {
                    $activeAdmins = $pdo->query(
                        "SELECT u.user_id FROM users u JOIN roles r ON r.role_id = u.role_id
                         WHERE r.role_name = 'admin' AND u.account_status = 'active' FOR UPDATE"
                    )->fetchAll();
                    if (count($activeAdmins) <= 1) {
                        $pdo->rollBack();
                        json_response(['error' => 'The last active administrator cannot be assigned another role.'], 422);
                    }
                }
                $duplicate = fetch_row($pdo, 'SELECT user_id AS id FROM users WHERE email = ? AND user_id <> ? LIMIT 1', [$email, $id]);
                if ($duplicate) {
                    $pdo->rollBack();
                    json_response(['error' => 'Another account already uses this email address.'], 409);
                }
                $emailChanged = strcasecmp((string) $before['email'], $email) !== 0;
                $update = $pdo->prepare(
                    'UPDATE users
                     SET full_name = ?, email = ?, role_id = ?,
                         email_verified = CASE WHEN ? = 1 THEN 0 ELSE email_verified END,
                         email_verified_at = CASE WHEN ? = 1 THEN NULL ELSE email_verified_at END
                     WHERE user_id = ?'
                );
                $update->execute([$fullName, $email, $roleMap[$role], $emailChanged ? 1 : 0, $emailChanged ? 1 : 0, $id]);
                $pdo->prepare('DELETE FROM homeowner_user_links WHERE user_id = ?')->execute([$id]);
                if ($role === 'resident' && $homeownerId) {
                    $lockedHomeowner = fetch_row(
                        $pdo,
                        "SELECT homeowner_id FROM homeowners WHERE homeowner_id = ? AND record_status = 'active' LIMIT 1 FOR UPDATE",
                        [$homeownerId]
                    );
                    if (!$lockedHomeowner) throw new RuntimeException('The selected homeowner record is unavailable.');
                    $linkedCount = fetch_row(
                        $pdo,
                        "SELECT COUNT(*) AS accountCount FROM homeowner_user_links hul
                         JOIN users linked_user ON linked_user.user_id = hul.user_id
                         WHERE hul.homeowner_id = ? AND hul.user_id <> ?
                           AND linked_user.account_status IN ('pending', 'active', 'inactive')",
                        [$homeownerId, $id]
                    );
                    if ((int) ($linkedCount['accountCount'] ?? 0) >= 2) {
                        throw new RuntimeException('This household already has the maximum of two resident accounts.');
                    }
                    $link = $pdo->prepare(
                        "INSERT INTO homeowner_user_links (homeowner_id, user_id, linked_by_user_id)
                         SELECT homeowner_id, ?, ? FROM homeowners
                         WHERE homeowner_id = ? AND record_status = 'active'"
                    );
                    $link->execute([$id, $actor['id'], $homeownerId]);
                    if ($link->rowCount() !== 1) throw new RuntimeException('The selected homeowner record is unavailable.');
                }
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                throw $error;
            }
            audit_log($pdo, $actor['id'], 'user.update', 'user', $id, $before, [
                'fullName' => $fullName,
                'email' => $email,
                'role' => $role,
                'homeownerId' => $role === 'resident' ? $homeownerId : null,
                'homeownerLinkChanged' => $homeownerChanged,
                'emailVerificationRequired' => $emailChanged,
            ]);
            $response = ['success' => true];
            if ($roleChanged || $emailChanged) {
                $changes = [];
                if ($roleChanged) {
                    $changes[] = "Your NovaLink role is now {$role}.";
                }
                if ($emailChanged) {
                    $changes[] = 'Your account email was changed and must be verified before your next sign-in. Ask an NHAI administrator to send the verification code, then attempt to sign in with the new email to enter that code.';
                }
                $response['emailDelivered'] = safe_notification(
                    $pdo,
                    $email,
                    $fullName,
                    'NovaLink account access updated',
                    implode("\n\n", $changes),
                    'account_access_updated'
                );
            }
            json_response($response);
        }

        if ($action === 'unlock') {
            $id = required_string($input, 'id', 36, 'User ID');
            $before = fetch_row(
                $pdo,
                'SELECT user_id AS id, email, full_name AS fullName, failed_login_attempts AS failedLoginAttempts, locked_until AS lockedUntil FROM users WHERE user_id = ? LIMIT 1',
                [$id]
            );
            if (!$before) {
                json_response(['error' => 'User not found.'], 404);
            }
            $update = $pdo->prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE user_id = ?');
            $update->execute([$id]);
            $loginRateAction = 'login:' . substr(hash('sha256', (string) $before['email']), 0, 32);
            $clearLoginThrottle = $pdo->prepare('DELETE FROM rate_limits WHERE action_name = ?');
            $clearLoginThrottle->execute([$loginRateAction]);
            audit_log($pdo, $actor['id'], 'user.unlock', 'user', $id, $before, [
                'failedLoginAttempts' => 0,
                'lockedUntil' => null,
                'loginRateLimitCleared' => true,
            ]);
            json_response(['success' => true]);
        }

        if ($action === 'force-password-reset') {
            $id = required_string($input, 'id', 36, 'User ID');
            if ($id === $actor['id']) {
                json_response(['error' => 'Use Change Password to update your own administrator password.'], 422);
            }
            $before = fetch_row(
                $pdo,
                'SELECT user_id AS id, email, full_name AS fullName, force_password_change AS forcePasswordChange FROM users WHERE user_id = ? LIMIT 1',
                [$id]
            );
            if (!$before) {
                json_response(['error' => 'User not found.'], 404);
            }
            $update = $pdo->prepare('UPDATE users SET force_password_change = 1 WHERE user_id = ?');
            $update->execute([$id]);
            audit_log($pdo, $actor['id'], 'user.force_password_reset', 'user', $id, $before, ['forcePasswordChange' => true]);
            $mailSent = safe_notification(
                $pdo,
                $before['email'],
                $before['fullName'],
                'NovaLink password change required',
                'An NHAI administrator has required a password change on your account. Sign in with your current password and NovaLink will ask you to set a new private password. If you no longer know your password, use Forgot Password on the sign-in page.',
                'password_change_required'
            );
            json_response(['success' => true, 'emailDelivered' => $mailSent]);
        }

        if ($action === 'resend-verification') {
            $id = required_string($input, 'id', 36, 'User ID');
            $userAccount = fetch_row(
                $pdo,
                'SELECT user_id AS id, email, full_name AS fullName, email_verified AS emailVerified FROM users WHERE user_id = ? LIMIT 1',
                [$id]
            );
            if (!$userAccount) {
                json_response(['error' => 'User not found.'], 404);
            }
            if ((bool) $userAccount['emailVerified']) {
                json_response(['error' => 'This account email is already verified.'], 409);
            }
            $recent = $pdo->prepare(
                "SELECT COUNT(*) FROM email_verification_tokens
                 WHERE email = ? AND purpose = 'registration'
                   AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 15 MINUTE)"
            );
            $recent->execute([$userAccount['email']]);
            if ((int) $recent->fetchColumn() >= 3) {
                json_response(['error' => 'Too many verification emails were sent recently. Wait 15 minutes before trying again.'], 429);
            }

            $code = (string) random_int(100000, 999999);
            $tokenId = uuid_v4();
            $pdo->beginTransaction();
            try {
                $consumeOld = $pdo->prepare(
                    "UPDATE email_verification_tokens SET consumed_at = UTC_TIMESTAMP()
                     WHERE email = ? AND purpose = 'registration' AND consumed_at IS NULL"
                );
                $consumeOld->execute([$userAccount['email']]);
                $insert = $pdo->prepare(
                    "INSERT INTO email_verification_tokens
                     (token_id, email, full_name, purpose, code_hash, expires_at)
                     VALUES (?, ?, ?, 'registration', ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE))"
                );
                $insert->execute([
                    $tokenId,
                    $userAccount['email'],
                    $userAccount['fullName'],
                    password_hash($code, PASSWORD_DEFAULT),
                ]);
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }

            try {
                $mailResult = (new EmailService($pdo))->sendOtpEmail(
                    $userAccount['email'],
                    $userAccount['fullName'],
                    $code,
                    'Account Email Verification'
                );
                $mailSent = (bool) ($mailResult['success'] ?? false);
            } catch (Throwable $error) {
                error_log('NovaLink account verification email failure: ' . $error->getMessage());
                $mailSent = false;
            }
            if (!$mailSent) {
                $pdo->prepare('UPDATE email_verification_tokens SET consumed_at = UTC_TIMESTAMP() WHERE token_id = ?')->execute([$tokenId]);
                json_response(['error' => 'Verification email could not be delivered. No active code was left behind.'], 502);
            }

            audit_log($pdo, $actor['id'], 'user.verification_resent', 'user', $id, null, [
                'email' => $userAccount['email'],
                'verificationTokenId' => $tokenId,
            ]);
            json_response(['success' => true, 'emailDelivered' => true]);
        }
    }

    if ($resource === 'notification-preferences') {
        $actor = require_auth($pdo);
        if (!enhanced_notifications_available($pdo)) {
            json_response(['error' => 'Notification preferences require database migration 005.'], 409);
        }
        if ($action !== 'update') {
            json_response(['error' => 'Unknown notification-preference action.'], 400);
        }
        $category = require_choice($input, 'category', notification_categories());
        if ($category === 'account') {
            json_response(['error' => 'Security and account notifications are required and cannot be disabled.'], 422);
        }
        $emailEnabled = ($input['emailEnabled'] ?? null) === true;
        $inAppEnabled = ($input['inAppEnabled'] ?? null) === true;
        $before = fetch_row(
            $pdo,
            'SELECT email_enabled AS emailEnabled, in_app_enabled AS inAppEnabled
             FROM notification_preferences WHERE user_id = ? AND notification_category = ? LIMIT 1',
            [$actor['id'], $category]
        );
        $statement = $pdo->prepare(
            'INSERT INTO notification_preferences
             (user_id, notification_category, email_enabled, in_app_enabled)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE email_enabled = VALUES(email_enabled), in_app_enabled = VALUES(in_app_enabled)'
        );
        $statement->execute([$actor['id'], $category, $emailEnabled ? 1 : 0, $inAppEnabled ? 1 : 0]);
        audit_log($pdo, $actor['id'], 'notification.preference_update', 'user', $actor['id'], $before, [
            'category' => $category,
            'emailEnabled' => $emailEnabled,
            'inAppEnabled' => $inAppEnabled,
        ]);
        json_response(['success' => true]);
    }

    if ($resource === 'notifications') {
        if ($action === 'retry') {
            $actor = require_auth($pdo, ['admin']);
            if (!enhanced_notifications_available($pdo)) {
                json_response(['error' => 'Email retries require database migration 005.'], 409);
            }
            enforce_rate_limit($pdo, 'notification-retry', $actor['id'], 20, 3600, 3600);
            $id = required_string($input, 'id', 36, 'Notification ID');
            try {
                $result = (new EmailService($pdo))->retryNotification($id);
            } catch (RuntimeException $error) {
                json_response(['error' => $error->getMessage()], 422);
            }
            audit_log($pdo, $actor['id'], 'notification.retry', 'notification', $id, null, [
                'success' => (bool) ($result['success'] ?? false),
            ]);
            json_response(['success' => true, 'emailDelivered' => (bool) ($result['success'] ?? false)]);
        }

        $actor = require_auth($pdo);
        if (!enhanced_notifications_available($pdo)) {
            json_response(['error' => 'In-app notifications require database migration 005.'], 409);
        }
        if ($action === 'mark-read') {
            $id = required_string($input, 'id', 36, 'Notification ID');
            $statement = $pdo->prepare(
                'UPDATE notifications SET read_at = COALESCE(read_at, UTC_TIMESTAMP())
                 WHERE notification_id = ? AND recipient_user_id = ? AND in_app_visible = 1'
            );
            $statement->execute([$id, $actor['id']]);
            json_response(['success' => true]);
        }
        if ($action === 'mark-all-read') {
            $statement = $pdo->prepare(
                'UPDATE notifications SET read_at = UTC_TIMESTAMP()
                 WHERE recipient_user_id = ? AND in_app_visible = 1 AND read_at IS NULL'
            );
            $statement->execute([$actor['id']]);
            json_response(['success' => true, 'updated' => $statement->rowCount()]);
        }
        json_response(['error' => 'Unknown notification action.'], 400);
    }

    if ($resource === 'homeowners') {
        $actor = require_auth($pdo, ['admin']);
        if (!in_array($action, ['create', 'update'], true)) {
            json_response(['error' => 'Invalid homeowner action.'], 400);
        }
        $ownerName = required_string($input, 'ownerName', 120, 'Owner name');
        $blockLot = required_string($input, 'blockLot', 100, 'Block and lot');
        $street = required_string($input, 'street', 120, 'Street');
        $contactNumber = required_string($input, 'contactNumber', 30, 'Contact number');
        $email = normalize_email($input['email'] ?? '');
        $occupants = validated_occupants($input);
        if ($action === 'create') {
            $pdo->beginTransaction();
            try {
                $id = uuid_v4();
                $insert = $pdo->prepare(
                    'INSERT INTO homeowners (homeowner_id, owner_name, block_lot, street, contact_number, email) VALUES (?, ?, ?, ?, ?, ?)'
                );
                $insert->execute([$id, $ownerName, $blockLot, $street, $contactNumber, $email]);
                $insertOccupant = $pdo->prepare(
                    'INSERT INTO household_occupants (occupant_id, homeowner_id, full_name, relationship) VALUES (?, ?, ?, ?)'
                );
                foreach ($occupants as $occupant) {
                    $insertOccupant->execute([uuid_v4(), $id, $occupant['fullName'], $occupant['relationship']]);
                }
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                throw $error;
            }
            audit_log($pdo, $actor['id'], 'homeowner.create', 'homeowner', $id, null, $input);
            json_response(['success' => true, 'id' => $id], 201);
        }
        $id = required_string($input, 'id', 36, 'Homeowner ID');
        $before = fetch_row($pdo, 'SELECT * FROM homeowners WHERE homeowner_id = ?', [$id]);
        if (!$before) {
            json_response(['error' => 'Homeowner record not found.'], 404);
        }
        $pdo->beginTransaction();
        try {
            $update = $pdo->prepare(
                'UPDATE homeowners SET owner_name = ?, block_lot = ?, street = ?, contact_number = ?, email = ? WHERE homeowner_id = ?'
            );
            $update->execute([$ownerName, $blockLot, $street, $contactNumber, $email, $id]);
            $pdo->prepare('DELETE FROM household_occupants WHERE homeowner_id = ?')->execute([$id]);
            $insertOccupant = $pdo->prepare(
                'INSERT INTO household_occupants (occupant_id, homeowner_id, full_name, relationship) VALUES (?, ?, ?, ?)'
            );
            foreach ($occupants as $occupant) {
                $insertOccupant->execute([uuid_v4(), $id, $occupant['fullName'], $occupant['relationship']]);
            }
            $pdo->commit();
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $error;
        }
        audit_log($pdo, $actor['id'], 'homeowner.update', 'homeowner', $id, $before, $input);
        json_response(['success' => true]);
    }

    if ($resource === 'visitors') {
        $actor = require_auth($pdo, ['security']);
        if ($action === 'scan-id') {
            $visitorName = required_string($input, 'visitorName', 120, 'Visitor name');
            $documentType = required_string($input, 'identityDocumentType', 40, 'ID type');
            $documentNumber = strtoupper(required_string($input, 'identityDocumentNumber', 80, 'ID number'));
            $identityAddress = optional_string($input, 'identityAddress', 190);
            $contactNumber = optional_string($input, 'contactNumber', 30);
            $purpose = optional_string($input, 'purpose', 120);
            $destination = optional_string($input, 'destinationAddress', 190);
            $plate = optional_string($input, 'vehiclePlate', 30);
            $pdo->beginTransaction();
            try {
                $entry = fetch_row(
                    $pdo,
                    'SELECT visitor_log_id, visitor_name FROM visitor_logs
                     WHERE identity_document_number = ? AND exit_time IS NULL
                     ORDER BY entry_time DESC LIMIT 1 FOR UPDATE',
                    [$documentNumber]
                );
                if ($entry) {
                    $pdo->prepare(
                        'UPDATE visitor_logs SET exit_time = UTC_TIMESTAMP(), updated_by_user_id = ? WHERE visitor_log_id = ?'
                    )->execute([$actor['id'], $entry['visitor_log_id']]);
                    required_audit_log(
                        $pdo, $actor['id'], 'visitor.id_checkout', 'visitor_log', $entry['visitor_log_id'],
                        ['exitTime' => null], ['identityDocumentType' => $documentType]
                    );
                    $pdo->commit();
                    json_response(['success' => true, 'direction' => 'exit', 'visitorName' => $entry['visitor_name']]);
                }

                $id = uuid_v4();
                $insert = $pdo->prepare(
                    'INSERT INTO visitor_logs
                     (visitor_log_id, visitor_name, contact_number, purpose, destination_address,
                      vehicle_plate, identity_document_type, identity_document_number, identity_address,
                      recorded_by_user_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                );
                $insert->execute([
                    $id, $visitorName, $contactNumber, $purpose, $destination, $plate,
                    $documentType, $documentNumber, $identityAddress, $actor['id'],
                ]);
                required_audit_log(
                    $pdo, $actor['id'], 'visitor.id_checkin', 'visitor_log', $id, null,
                    ['visitorName' => $visitorName, 'identityDocumentType' => $documentType]
                );
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
            json_response(['success' => true, 'direction' => 'entry', 'visitorName' => $visitorName], 201);
        }
        if ($action === 'create') {
            $id = uuid_v4();
            $visitorName = required_string($input, 'visitorName', 120, 'Visitor name');
            $contactNumber = required_string($input, 'contactNumber', 30, 'Contact number');
            $purpose = required_string($input, 'purpose', 120, 'Purpose');
            $destination = required_string($input, 'destinationAddress', 190, 'Destination address');
            $plate = optional_string($input, 'vehiclePlate', 30);
            $pdo->beginTransaction();
            try {
                $insert = $pdo->prepare(
                    'INSERT INTO visitor_logs
                     (visitor_log_id, visitor_name, contact_number, purpose, destination_address, vehicle_plate, recorded_by_user_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?)'
                );
                $insert->execute([$id, $visitorName, $contactNumber, $purpose, $destination, $plate, $actor['id']]);
                required_audit_log(
                    $pdo, $actor['id'], 'visitor.create', 'visitor_log', $id, null,
                    ['visitorName' => $visitorName, 'entrySource' => 'gate_entry']
                );
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
            json_response(['success' => true, 'id' => $id], 201);
        }
        if ($action === 'exit') {
            $id = required_string($input, 'id', 36, 'Visitor log ID');
            $pdo->beginTransaction();
            try {
                $entry = fetch_row(
                    $pdo,
                    'SELECT visitor_log_id, visitor_name, entry_time FROM visitor_logs
                     WHERE visitor_log_id = ? AND exit_time IS NULL FOR UPDATE',
                    [$id]
                );
                if (!$entry) {
                    $pdo->rollBack();
                    json_response(['error' => 'Active visitor entry not found.'], 404);
                }
                $update = $pdo->prepare(
                    'UPDATE visitor_logs SET exit_time = UTC_TIMESTAMP(), updated_by_user_id = ? WHERE visitor_log_id = ?'
                );
                $update->execute([$actor['id'], $id]);
                required_audit_log(
                    $pdo, $actor['id'], 'visitor.exit', 'visitor_log', $id,
                    ['exitTime' => null], ['exitTime' => gmdate('Y-m-d H:i:s')]
                );
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
            json_response(['success' => true]);
        }
        json_response(['error' => 'Invalid visitor action.'], 400);
    }

    if ($resource === 'visitor-passes') {
        if (!visitor_passes_available($pdo)) {
            json_response(['error' => 'Visitor passes are not ready. Apply migration 003_visitor_passes first.'], 503);
        }

        if ($action === 'create') {
            $actor = require_auth($pdo, ['resident']);
            $homeowner = homeowner_for_user($pdo, $actor['id']);
            $visitorName = required_string($input, 'visitorName', 120, 'Visitor name');
            $contactNumber = required_string($input, 'contactNumber', 30, 'Contact number');
            $purpose = required_string($input, 'purpose', 120, 'Purpose');
            $plate = optional_string($input, 'vehiclePlate', 30);
            $visitDate = require_iso_date($input, 'visitDate');
            $manila = new DateTimeZone('Asia/Manila');
            $today = new DateTimeImmutable('today', $manila);
            $date = new DateTimeImmutable($visitDate, $manila);
            if ($date < $today || $date > $today->modify('+30 days')) {
                json_response(['error' => 'Visit date must be today or within the next 30 days.'], 422);
            }
            $id = uuid_v4();
            $pdo->beginTransaction();
            try {
                $code = create_visitor_pass_code($pdo);
                $insert = $pdo->prepare(
                    'INSERT INTO visitor_passes
                     (visitor_pass_id, pass_code, homeowner_id, created_by_user_id,
                      visitor_name, contact_number, purpose, vehicle_plate, visit_date)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
                );
                $insert->execute([
                    $id, $code, $homeowner['id'], $actor['id'], $visitorName,
                    $contactNumber, $purpose, $plate, $visitDate,
                ]);
                required_audit_log(
                    $pdo, $actor['id'], 'visitor_pass.create', 'visitor_pass', $id, null,
                    ['visitorName' => $visitorName, 'visitDate' => $visitDate]
                );
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
            json_response(['success' => true, 'id' => $id, 'passCode' => $code], 201);
        }

        if ($action === 'cancel') {
            $actor = require_auth($pdo, ['resident']);
            $homeowner = homeowner_for_user($pdo, $actor['id']);
            $id = required_string($input, 'id', 36, 'Visitor pass ID');
            $pdo->beginTransaction();
            try {
                $pass = fetch_row(
                    $pdo,
                    "SELECT visitor_pass_id, pass_code, pass_status FROM visitor_passes
                     WHERE visitor_pass_id = ? AND homeowner_id = ?
                       AND (created_by_user_id = ? OR (? = 'homeowner' AND created_by_user_id IS NULL))
                       AND pass_status = 'active' FOR UPDATE",
                    [$id, $homeowner['id'], $actor['id'], $homeowner['residencyType']]
                );
                if (!$pass) {
                    $pdo->rollBack();
                    json_response(['error' => 'Active visitor pass not found.'], 404);
                }
                $pdo->prepare(
                    "UPDATE visitor_passes SET pass_status = 'cancelled', cancelled_at = UTC_TIMESTAMP()
                     WHERE visitor_pass_id = ?
                       AND (created_by_user_id = ? OR (? = 'homeowner' AND created_by_user_id IS NULL))"
                )->execute([$id, $actor['id'], $homeowner['residencyType']]);
                required_audit_log(
                    $pdo, $actor['id'], 'visitor_pass.cancel', 'visitor_pass', $id,
                    ['status' => 'active'], ['status' => 'cancelled']
                );
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
            json_response(['success' => true]);
        }

        if ($action === 'lookup') {
            $actor = require_auth($pdo, ['security']);
            $code = required_visitor_pass_code($input);
            enforce_rate_limit($pdo, 'visitor-pass-lookup', $actor['id'], 60, 60, 60);
            $pass = fetch_row(
                $pdo,
                "SELECT vp.visitor_pass_id AS id, vp.pass_code AS passCode,
                        vp.visitor_name AS visitorName, vp.contact_number AS contactNumber,
                        vp.purpose, vp.vehicle_plate AS vehiclePlate, vp.visit_date AS visitDate,
                        h.owner_name AS hostName, h.block_lot AS hostBlockLot, h.street AS hostStreet
                 FROM visitor_passes vp
                 JOIN homeowners h ON h.homeowner_id = vp.homeowner_id AND h.record_status = 'active'
                 WHERE vp.pass_code = ? AND vp.pass_status = 'active'
                   AND vp.visit_date = DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))
                 LIMIT 1",
                [$code]
            );
            if (!$pass) {
                json_response(['error' => 'This pass is invalid, inactive, or not valid today.'], 404);
            }
            json_response(['success' => true, 'pass' => $pass]);
        }

        if ($action === 'scan') {
            $actor = require_auth($pdo, ['security']);
            $code = required_visitor_pass_code($input);
            enforce_rate_limit($pdo, 'visitor-pass-scan', $actor['id'], 60, 60, 60);
            $pdo->beginTransaction();
            try {
                $pass = fetch_row(
                    $pdo,
                    "SELECT vp.*, h.owner_name, h.block_lot, h.street
                     FROM visitor_passes vp
                     JOIN homeowners h ON h.homeowner_id = vp.homeowner_id AND h.record_status = 'active'
                     WHERE vp.pass_code = ? AND vp.pass_status IN ('active', 'used')
                       AND vp.visit_date = DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))
                     FOR UPDATE",
                    [$code]
                );
                if (!$pass) {
                    $pdo->rollBack();
                    json_response(['error' => 'This pass is invalid, cancelled, or expired.'], 404);
                }

                if ($pass['pass_status'] === 'active') {
                    $logId = uuid_v4();
                    $destination = trim($pass['block_lot'] . ', ' . $pass['street']) . ' — ' . $pass['owner_name'];
                    $insert = $pdo->prepare(
                        'INSERT INTO visitor_logs
                         (visitor_log_id, visitor_name, contact_number, purpose, destination_address,
                          vehicle_plate, recorded_by_user_id)
                         VALUES (?, ?, ?, ?, ?, ?, ?)'
                    );
                    $insert->execute([
                        $logId, $pass['visitor_name'], $pass['contact_number'], $pass['purpose'],
                        $destination, $pass['vehicle_plate'], $actor['id'],
                    ]);
                    $pdo->prepare(
                        "UPDATE visitor_passes SET pass_status = 'used', visitor_log_id = ?,
                         redeemed_by_user_id = ?, redeemed_at = UTC_TIMESTAMP() WHERE visitor_pass_id = ?"
                    )->execute([$logId, $actor['id'], $pass['visitor_pass_id']]);
                    required_audit_log(
                        $pdo, $actor['id'], 'visitor_pass.qr_checkin', 'visitor_pass', $pass['visitor_pass_id'],
                        ['status' => 'active'], ['status' => 'used', 'visitorLogId' => $logId]
                    );
                    $pdo->commit();
                    json_response(['success' => true, 'direction' => 'entry', 'visitorName' => $pass['visitor_name']]);
                }

                $entry = fetch_row(
                    $pdo,
                    'SELECT visitor_log_id, visitor_name, exit_time FROM visitor_logs
                     WHERE visitor_log_id = ? FOR UPDATE',
                    [$pass['visitor_log_id']]
                );
                if (!$entry || $entry['exit_time'] !== null) {
                    $pdo->rollBack();
                    json_response(['error' => 'This pass has already been used for entry and exit.'], 409);
                }
                $pdo->prepare(
                    'UPDATE visitor_logs SET exit_time = UTC_TIMESTAMP(), updated_by_user_id = ? WHERE visitor_log_id = ?'
                )->execute([$actor['id'], $entry['visitor_log_id']]);
                required_audit_log(
                    $pdo, $actor['id'], 'visitor_pass.qr_checkout', 'visitor_pass', $pass['visitor_pass_id'],
                    ['visitorLogId' => $entry['visitor_log_id'], 'exitTime' => null],
                    ['visitorLogId' => $entry['visitor_log_id'], 'checkedOut' => true]
                );
                $pdo->commit();
                json_response(['success' => true, 'direction' => 'exit', 'visitorName' => $entry['visitor_name']]);
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
        }

        if ($action === 'redeem') {
            $actor = require_auth($pdo, ['security']);
            $code = required_visitor_pass_code($input);
            enforce_rate_limit($pdo, 'visitor-pass-redeem', $actor['id'], 30, 60, 60);
            $pdo->beginTransaction();
            try {
                $pass = fetch_row(
                    $pdo,
                    "SELECT vp.*, h.owner_name, h.block_lot, h.street
                     FROM visitor_passes vp
                     JOIN homeowners h ON h.homeowner_id = vp.homeowner_id AND h.record_status = 'active'
                     WHERE vp.pass_code = ? AND vp.pass_status = 'active'
                       AND vp.visit_date = DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))
                     FOR UPDATE",
                    [$code]
                );
                if (!$pass) {
                    $pdo->rollBack();
                    json_response(['error' => 'This pass is invalid, inactive, or not valid today.'], 404);
                }
                $logId = uuid_v4();
                $destination = trim($pass['block_lot'] . ', ' . $pass['street']) . ' — ' . $pass['owner_name'];
                $insert = $pdo->prepare(
                    'INSERT INTO visitor_logs
                     (visitor_log_id, visitor_name, contact_number, purpose, destination_address,
                      vehicle_plate, recorded_by_user_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?)'
                );
                $insert->execute([
                    $logId, $pass['visitor_name'], $pass['contact_number'], $pass['purpose'],
                    $destination, $pass['vehicle_plate'], $actor['id'],
                ]);
                $update = $pdo->prepare(
                    "UPDATE visitor_passes SET pass_status = 'used', visitor_log_id = ?,
                     redeemed_by_user_id = ?, redeemed_at = UTC_TIMESTAMP()
                     WHERE visitor_pass_id = ?"
                );
                $update->execute([$logId, $actor['id'], $pass['visitor_pass_id']]);
                required_audit_log(
                    $pdo, $actor['id'], 'visitor_pass.redeem', 'visitor_pass', $pass['visitor_pass_id'],
                    ['status' => 'active'], ['status' => 'used', 'visitorLogId' => $logId]
                );
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
            json_response(['success' => true, 'visitorLogId' => $logId]);
        }

        json_response(['error' => 'Invalid visitor pass action.'], 400);
    }

    if ($resource === 'announcements') {
        $actor = require_auth($pdo, ['admin']);
        if ($action !== 'create') {
            json_response(['error' => 'Invalid announcement action.'], 400);
        }
        $title = required_string($input, 'title', 180, 'Title');
        $content = (string) ($input['content'] ?? '');
        if (trim($content) === '') {
            json_response(['error' => 'Content is required.'], 422);
        }
        if (mb_strlen($content) > 10000) {
            json_response(['error' => 'Content must not exceed 10000 characters.'], 422);
        }
        $priority = require_choice($input, 'priority', ['normal', 'important', 'urgent']);
        $id = uuid_v4();
        $insert = $pdo->prepare(
            "INSERT INTO announcements
             (announcement_id, posted_by_user_id, title, content, priority, status, published_at)
             VALUES (?, ?, ?, ?, ?, 'published', UTC_TIMESTAMP())"
        );
        $insert->execute([$id, $actor['id'], $title, $content, $priority]);
        audit_log($pdo, $actor['id'], 'announcement.publish', 'announcement', $id, null, ['title' => $title, 'priority' => $priority]);

        $recipients = $pdo->query(
            "SELECT u.email, u.full_name AS fullName FROM users u
             JOIN roles r ON r.role_id = u.role_id
             WHERE r.role_name = 'resident' AND u.account_status = 'active' AND u.email_verified = 1"
        )->fetchAll();
        $delivered = 0;
        foreach ($recipients as $recipient) {
            if (safe_notification($pdo, $recipient['email'], $recipient['fullName'], 'NHAI Announcement: ' . $title, $content, 'announcement_broadcast')) {
                $delivered++;
            }
        }
        json_response(['success' => true, 'id' => $id, 'emailsDelivered' => $delivered, 'recipientCount' => count($recipients)], 201);
    }

    if ($resource === 'reservations') {
        if ($action === 'create') {
            $user = session_user($pdo);
            $guestId = (string) ($_SESSION['guest_profile_id'] ?? '');
            $guestFresh = (time() - (int) ($_SESSION['guest_verified_at'] ?? 0)) <= 3600;
            if (!$user && ($guestId === '' || !$guestFresh)) {
                json_response(['error' => 'Sign in or complete Guest Mode email verification first.'], 401);
            }

            $facilityId = required_string($input, 'facilityId', 36, 'Facility');
            $facility = fetch_row($pdo, 'SELECT facility_id, guest_bookable, is_active, open_time, close_time, reservation_buffer_minutes FROM facilities WHERE facility_id = ?', [$facilityId]);
            if (!$facility || !(bool) $facility['is_active']) {
                json_response(['error' => 'The selected facility is unavailable.'], 422);
            }
            $date = require_iso_date($input, 'date');
            $manila = new DateTimeZone('Asia/Manila');
            $now = new DateTimeImmutable('now', $manila);
            if ($date < $now->format('Y-m-d')) {
                json_response(['error' => 'Reservation date cannot be in the past.'], 422);
            }
            $startTime = required_string($input, 'startTime', 5, 'Start time');
            $endTime = required_string($input, 'endTime', 5, 'End time');
            if (!preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $startTime) || !preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $endTime)) {
                json_response(['error' => 'Enter a valid reservation start and end time.'], 422);
            }
            [$startHour, $startMinute] = array_map('intval', explode(':', $startTime));
            [$endHour, $endMinute] = array_map('intval', explode(':', $endTime));
            $startMinutes = $startHour * 60 + $startMinute;
            $endMinutes = $endHour * 60 + $endMinute;
            if ($endMinutes - $startMinutes < 30 || $startMinutes % 30 !== 0 || $endMinutes % 30 !== 0) {
                json_response(['error' => 'Choose a start and end time at least 30 minutes apart, using 30-minute increments.'], 422);
            }
            [$openHour, $openMinute] = array_map('intval', explode(':', substr((string) $facility['open_time'], 0, 5)));
            [$closeHour, $closeMinute] = array_map('intval', explode(':', substr((string) $facility['close_time'], 0, 5)));
            $bufferMinutes = (int) $facility['reservation_buffer_minutes'];
            $openingMinutes = $openHour * 60 + $openMinute;
            $closingMinutes = $closeHour * 60 + $closeMinute;
            if ($startMinutes < $openingMinutes || $endMinutes > $closingMinutes) {
                $openLabel = (new DateTimeImmutable(sprintf('2000-01-01 %02d:%02d:00', $openHour, $openMinute), $manila))->format('g:i A');
                $closeLabel = (new DateTimeImmutable(sprintf('2000-01-01 %02d:%02d:00', $closeHour, $closeMinute), $manila))->format('g:i A');
                json_response(['error' => "Choose a time within this facility's operating hours ({$openLabel}–{$closeLabel})."], 422);
            }
            $busyStartsAt = (new DateTimeImmutable($date . ' 00:00:00', $manila))->modify('+' . ($startMinutes - $bufferMinutes) . ' minutes');
            if ($busyStartsAt < $now) {
                json_response(['error' => 'That time is no longer available. Choose a later time.'], 422);
            }
            $startLabel = (new DateTimeImmutable($date . ' ' . $startTime, $manila))->format('g:i A');
            $endLabel = (new DateTimeImmutable($date . ' ' . $endTime, $manila))->format('g:i A');
            $timeSlot = $startLabel . ' - ' . $endLabel;
            $purpose = required_string($input, 'purpose', 255, 'Purpose');
            $depositCents = payment_amount_cents($input['depositAmount'] ?? null);
            $requiredDepositCents = (int) round((float) system_setting($pdo, 'reservation_deposit_amount', '500.00') * 100);
            if ($depositCents !== $requiredDepositCents) {
                json_response(['error' => 'The required reservation down payment has changed. Refresh the page and confirm the new amount.'], 409);
            }
            $paymentReference = required_string($input, 'paymentReference', 120, 'Payment reference');
            if (!isset($_FILES['proof']) || $_FILES['proof']['error'] !== UPLOAD_ERR_OK) {
                json_response(['error' => 'Upload a screenshot of the down-payment transaction.'], 422);
            }
            $homeownerId = null;
            $requesterType = 'guest';
            $requesterName = '';
            $requesterEmail = '';
            $actorId = null;
            if ($user) {
                if ($user['role'] !== 'resident') {
                    json_response(['error' => 'Only residents or verified guests can submit reservations.'], 403);
                }
                $homeowner = homeowner_for_user($pdo, $user['id']);
                $restricted = fetch_row(
                    $pdo,
                    "SELECT restriction_id FROM access_restrictions WHERE homeowner_id = ? AND restriction_status = 'active' LIMIT 1",
                    [$homeowner['id']]
                );
                if ($restricted) {
                    json_response(['error' => 'Facility reservations are restricted until outstanding dues are settled.'], 403);
                }
                $homeownerId = $homeowner['id'];
                $requesterType = 'resident';
                $requesterName = $user['fullName'];
                $requesterEmail = $user['email'];
                $guestId = null;
                $actorId = $user['id'];
            } else {
                if (!(bool) $facility['guest_bookable']) {
                    json_response(['error' => 'This facility is not available for guest booking.'], 403);
                }
                $guest = fetch_row($pdo, 'SELECT full_name, email FROM guest_profiles WHERE guest_id = ?', [$guestId]);
                if (!$guest) {
                    json_response(['error' => 'Guest verification has expired.'], 401);
                }
                $requesterName = $guest['full_name'];
                $requesterEmail = $guest['email'];
            }

            $proof = store_payment_proof();
            $pdo->beginTransaction();
            try {
                $conflict = $pdo->prepare(
                    "SELECT reservation_id, start_time, end_time, time_slot FROM facility_reservations
                     WHERE facility_id = ? AND reservation_date = ?
                       AND status IN ('pending', 'approved') FOR UPDATE"
                );
                $conflict->execute([$facilityId, $date]);
                $hasConflict = false;
                foreach ($conflict->fetchAll() as $existing) {
                    $existingRange = reservation_time_range(
                        $existing['start_time'] !== null ? (string) $existing['start_time'] : null,
                        $existing['end_time'] !== null ? (string) $existing['end_time'] : null,
                        (string) $existing['time_slot']
                    );
                    if ($existingRange === null || ($startMinutes - $bufferMinutes < $existingRange[1] + $bufferMinutes && $endMinutes + $bufferMinutes > $existingRange[0] - $bufferMinutes)) {
                        $hasConflict = true;
                        break;
                    }
                }
                if ($hasConflict) {
                    $pdo->rollBack();
                    @unlink($proof['target']);
                    json_response(['error' => 'That time is unavailable or conflicts with another reservation. Choose another time.'], 409);
                }
                $id = uuid_v4();
                $insert = $pdo->prepare(
                    'INSERT INTO facility_reservations
                     (reservation_id, facility_id, homeowner_id, guest_id, requester_type,
                      requester_name, requester_email, reservation_date, time_slot, purpose,
                      start_time, end_time,
                      deposit_amount, payment_reference, proof_stored_name, proof_original_name,
                      proof_mime_type, proof_file_size)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                );
                $insert->execute([
                    $id, $facilityId, $homeownerId, $guestId, $requesterType, $requesterName,
                    $requesterEmail, $date, $timeSlot, $purpose, $startTime, $endTime, $depositCents / 100,
                    $paymentReference, $proof['storedName'], $proof['originalName'], $proof['mime'], $proof['size'],
                ]);
                $pdo->commit();
                audit_log($pdo, $actorId, 'reservation.create', 'reservation', $id, null, ['date' => $date, 'timeSlot' => $timeSlot]);
                $mailSent = safe_notification(
                    $pdo, $requesterEmail, $requesterName, 'NovaLink reservation received',
                    "Your reservation request for {$date}, {$timeSlot} was recorded and is pending administrator review.",
                    'reservation_update'
                );
                json_response(['success' => true, 'id' => $id, 'emailDelivered' => $mailSent], 201);
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                @unlink($proof['target']);
                throw $error;
            }
        }

        if ($action === 'status') {
            $actor = require_auth($pdo, ['admin']);
            $id = required_string($input, 'id', 36, 'Reservation ID');
            $status = require_choice($input, 'status', ['approved', 'rejected', 'cancelled']);
            $reason = null;
            $refundReference = null;
            $refundProof = null;
            if (in_array($status, ['cancelled', 'rejected'], true)) {
                $reasonOptions = [
                    'Facility unavailable or under maintenance',
                    'Schedule conflict or facility already reserved',
                    'Payment proof could not be verified',
                    'Incomplete or incorrect reservation information',
                    'Reservation does not meet facility policies',
                    'Other administrative reason',
                ];
                $reasonChoice = require_choice($input, 'reason', $reasonOptions);
                $reasonDetails = trim((string) ($input['reasonDetails'] ?? ''));
                if (strlen($reasonDetails) > 180) {
                    json_response(['error' => 'Additional cancellation details must be 180 characters or fewer.'], 422);
                }
                if ($reasonChoice === 'Other administrative reason' && $reasonDetails === '') {
                    json_response(['error' => 'Add a short explanation when selecting the other reason.'], 422);
                }
                $reason = $reasonDetails !== '' ? $reasonChoice . ': ' . $reasonDetails : $reasonChoice;
            }
            if ($status === 'rejected') {
                if (!filter_var($input['refundConfirmed'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
                    json_response(['error' => 'Send the full down-payment refund before declining this request.'], 422);
                }
                $refundReference = required_string($input, 'refundReference', 120, 'Refund reference');
            }
            $reservation = fetch_row(
                $pdo,
                'SELECT reservation_id, requester_name, requester_email, reservation_date, time_slot, deposit_amount, status, cancellation_reason FROM facility_reservations WHERE reservation_id = ?',
                [$id]
            );
            if (!$reservation) {
                json_response(['error' => 'Reservation not found.'], 404);
            }
            if (in_array($reservation['status'], ['cancelled', 'rejected'], true)) {
                json_response(['error' => 'This reservation has already been closed.'], 409);
            }
            if ($status === 'rejected' && $reservation['status'] !== 'pending') {
                json_response(['error' => 'Only pending reservation requests can be declined with a refund.'], 409);
            }
            if ($status === 'rejected') {
                $refundProof = store_reservation_refund_proof();
            }
            try {
                $update = $pdo->prepare(
                    'UPDATE facility_reservations
                     SET status = ?, cancellation_reason = ?, refund_reference = ?, refund_stored_name = ?,
                         refund_original_name = ?, refund_mime_type = ?, refund_file_size = ?,
                         reviewed_by_user_id = ?, reviewed_at = UTC_TIMESTAMP()
                     WHERE reservation_id = ?'
                );
                $update->execute([
                    $status, $reason, $refundReference, $refundProof['storedName'] ?? null,
                    $refundProof['originalName'] ?? null, $refundProof['mime'] ?? null,
                    $refundProof['size'] ?? null, $actor['id'], $id,
                ]);
            } catch (Throwable $error) {
                if ($refundProof) @unlink($refundProof['target']);
                throw $error;
            }
            audit_log($pdo, $actor['id'], 'reservation.status', 'reservation', $id, $reservation, [
                'status' => $status, 'reason' => $reason, 'refundReference' => $refundReference,
            ]);
            $subject = match ($status) {
                'cancelled' => 'NovaLink reservation cancelled',
                'rejected' => 'NovaLink reservation declined and down payment refunded',
                default => 'NovaLink reservation update',
            };
            $refundAmount = number_format((float) $reservation['deposit_amount'], 2);
            $message = match ($status) {
                'approved' => "Your reservation request for {$reservation['reservation_date']}, {$reservation['time_slot']} was approved.",
                'cancelled' => "Your reservation request for {$reservation['reservation_date']}, {$reservation['time_slot']} was cancelled.\n\nReason: {$reason}\n\nIf you have already paid the down payment, please contact the NHAI office for assistance.",
                'rejected' => "Your reservation request for {$reservation['reservation_date']}, {$reservation['time_slot']} was declined.\n\nReason: {$reason}\n\nThe administrator confirms that the full down payment of PHP {$refundAmount} has been refunded. Refund reference: {$refundReference}.",
            };
            $mailSent = safe_notification(
                $pdo, $reservation['requester_email'], $reservation['requester_name'], $subject, $message,
                'reservation_update'
            );
            json_response(['success' => true, 'emailDelivered' => $mailSent]);
        }
    }

    if ($resource === 'payments') {
        if (in_array($action, ['submit', 'resubmit'], true)) {
            $actor = require_auth($pdo, ['resident']);
            $homeowner = homeowner_for_user($pdo, $actor['id']);
            $amountCents = payment_amount_cents($input['amount'] ?? null);
            $amount = $amountCents / 100;
            $reference = required_string($input, 'reference', 120, 'Payment reference');
            $requestedPaymentId = $action === 'resubmit'
                ? required_string($input, 'paymentId', 36, 'Payment ID')
                : null;
            $referenceOwner = fetch_row(
                $pdo,
                'SELECT payment_id FROM payments WHERE payment_reference = ? LIMIT 1',
                [$reference]
            );
            if ($referenceOwner && $referenceOwner['payment_id'] !== $requestedPaymentId) {
                json_response(['error' => 'That payment reference has already been submitted.'], 409);
            }
            $proof = store_payment_proof();

            try {
                if ($action === 'submit') {
                    $id = uuid_v4();
                    $pdo->beginTransaction();
                    $insert = $pdo->prepare(
                        'INSERT INTO payments
                         (payment_id, homeowner_id, submitted_by_user_id, amount_paid, payment_reference,
                          proof_stored_name, proof_original_name, proof_mime_type, proof_file_size, payment_date)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_DATE())'
                    );
                    $insert->execute([
                        $id, $homeowner['id'], $actor['id'], $amount, $reference, $proof['storedName'],
                        $proof['originalName'], $proof['mime'], $proof['size'],
                    ]);
                    required_audit_log(
                        $pdo, $actor['id'], 'payment.submit', 'payment', $id, null,
                        ['amount' => $amount, 'reference' => $reference]
                    );
                    $pdo->commit();
                } else {
                    $id = $requestedPaymentId;
                    $pdo->beginTransaction();
                    $payment = fetch_row(
                        $pdo,
                        "SELECT * FROM payments
                         WHERE payment_id = ? AND homeowner_id = ? AND validation_status = 'rejected'
                         FOR UPDATE",
                        [$id, $homeowner['id']]
                    );
                    if (!$payment) {
                        $pdo->rollBack();
                        @unlink($proof['target']);
                        json_response(['error' => 'Rejected payment not found or already resubmitted.'], 404);
                    }
                    $pdo->prepare('DELETE FROM payment_allocations WHERE payment_id = ?')->execute([$id]);
                    $update = $pdo->prepare(
                        "UPDATE payments SET submitted_by_user_id = ?, amount_paid = ?, unallocated_amount = 0,
                         payment_reference = ?, proof_stored_name = ?, proof_original_name = ?,
                         proof_mime_type = ?, proof_file_size = ?, validation_status = 'pending',
                         validated_by_user_id = NULL, validated_at = NULL, payment_date = CURRENT_DATE()
                         WHERE payment_id = ?"
                    );
                    $update->execute([
                        $actor['id'], $amount, $reference, $proof['storedName'], $proof['originalName'],
                        $proof['mime'], $proof['size'], $id,
                    ]);
                    required_audit_log(
                        $pdo, $actor['id'], 'payment.resubmit', 'payment', $id,
                        ['amount' => (float) $payment['amount_paid'], 'reference' => $payment['payment_reference'], 'status' => 'rejected'],
                        ['amount' => $amount, 'reference' => $reference, 'status' => 'pending']
                    );
                    $pdo->commit();
                    if ($payment['proof_stored_name'] !== $proof['storedName']) {
                        @unlink(__DIR__ . '/../storage/payment-proofs/' . basename((string) $payment['proof_stored_name']));
                    }
                }
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                @unlink($proof['target']);
                throw $error;
            }
            json_response(['success' => true, 'id' => $id], $action === 'submit' ? 201 : 200);
        }

        if ($action === 'validate') {
            $actor = require_auth($pdo, ['admin']);
            $id = required_string($input, 'id', 36, 'Payment ID');
            refresh_financial_state($pdo);
            $pdo->beginTransaction();
            try {
                $payment = fetch_row(
                    $pdo,
                    "SELECT * FROM payments WHERE payment_id = ? AND validation_status = 'pending' FOR UPDATE",
                    [$id]
                );
                if (!$payment) {
                    $pdo->rollBack();
                    json_response(['error' => 'Pending payment not found.'], 404);
                }
                $allocationResult = allocate_payment_credit(
                    $pdo, $id, (string) $payment['homeowner_id'], (int) round((float) $payment['amount_paid'] * 100)
                );
                $remaining = $allocationResult['remainingCents'] / 100;
                $paidCount = $allocationResult['paidCount'];
                $update = $pdo->prepare(
                    "UPDATE payments SET validation_status = 'validated', unallocated_amount = ?, validated_by_user_id = ?, validated_at = UTC_TIMESTAMP() WHERE payment_id = ?"
                );
                $update->execute([$remaining, $actor['id'], $id]);
                required_audit_log(
                    $pdo, $actor['id'], 'payment.validate', 'payment', $id,
                    ['status' => 'pending'],
                    [
                        'status' => 'validated',
                        'duesPaid' => $paidCount,
                        'allocationsCreated' => $allocationResult['allocationCount'],
                        'unallocatedAmount' => $remaining,
                    ]
                );
                $pdo->commit();
                refresh_financial_state($pdo);
                $homeowner = fetch_row($pdo, 'SELECT owner_name, email FROM homeowners WHERE homeowner_id = ?', [$payment['homeowner_id']]);
                $mailSent = $homeowner ? safe_notification(
                    $pdo, $homeowner['email'], $homeowner['owner_name'], 'NovaLink payment validated',
                    "Your payment reference {$payment['payment_reference']} was validated. {$paidCount} billing record(s) were settled.",
                    'payment_update'
                ) : false;
                json_response(['success' => true, 'duesPaid' => $paidCount, 'unallocatedAmount' => $remaining, 'emailDelivered' => $mailSent]);
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
        }

        if ($action === 'reject') {
            $actor = require_auth($pdo, ['admin']);
            $id = required_string($input, 'id', 36, 'Payment ID');
            $reason = required_string($input, 'reason', 500, 'Rejection reason');
            $pdo->beginTransaction();
            try {
                $payment = fetch_row(
                    $pdo,
                    "SELECT p.*, h.owner_name, h.email FROM payments p JOIN homeowners h ON h.homeowner_id = p.homeowner_id
                     WHERE p.payment_id = ? AND p.validation_status = 'pending' FOR UPDATE",
                    [$id]
                );
                if (!$payment) {
                    $pdo->rollBack();
                    json_response(['error' => 'Pending payment not found.'], 404);
                }
                $update = $pdo->prepare(
                    "UPDATE payments SET validation_status = 'rejected', validated_by_user_id = ?, validated_at = UTC_TIMESTAMP() WHERE payment_id = ?"
                );
                $update->execute([$actor['id'], $id]);
                required_audit_log(
                    $pdo, $actor['id'], 'payment.reject', 'payment', $id,
                    ['status' => 'pending'], ['status' => 'rejected', 'reason' => $reason]
                );
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
            $mailSent = safe_notification(
                $pdo, $payment['email'], $payment['owner_name'], 'NovaLink payment proof rejected',
                "Your payment proof with reference {$payment['payment_reference']} was rejected. Reason: {$reason}. You can correct the details and resubmit it in NovaLink.",
                'payment_update'
            );
            json_response(['success' => true, 'emailDelivered' => $mailSent]);
        }

        if ($action === 'reconcile-credits') {
            $actor = require_auth($pdo, ['admin']);
            refresh_financial_state($pdo);
            $pdo->beginTransaction();
            try {
                $credits = $pdo->query(
                    "SELECT payment_id, homeowner_id, unallocated_amount FROM payments
                     WHERE validation_status = 'validated' AND unallocated_amount > 0
                     ORDER BY validated_at, created_at FOR UPDATE"
                )->fetchAll();
                $paymentsUpdated = 0;
                $allocationsCreated = 0;
                $duesPaid = 0;
                $updateCredit = $pdo->prepare('UPDATE payments SET unallocated_amount = ? WHERE payment_id = ?');
                foreach ($credits as $credit) {
                    $result = allocate_payment_credit(
                        $pdo,
                        (string) $credit['payment_id'],
                        (string) $credit['homeowner_id'],
                        (int) round((float) $credit['unallocated_amount'] * 100)
                    );
                    if ($result['allocationCount'] === 0) {
                        continue;
                    }
                    $updateCredit->execute([$result['remainingCents'] / 100, $credit['payment_id']]);
                    $paymentsUpdated++;
                    $allocationsCreated += $result['allocationCount'];
                    $duesPaid += $result['paidCount'];
                }
                required_audit_log(
                    $pdo, $actor['id'], 'payment.reconcile_credits', 'payment_batch', null, null,
                    [
                        'paymentsUpdated' => $paymentsUpdated,
                        'allocationsCreated' => $allocationsCreated,
                        'duesPaid' => $duesPaid,
                    ]
                );
                $pdo->commit();
                refresh_financial_state($pdo);
                json_response([
                    'success' => true,
                    'paymentsUpdated' => $paymentsUpdated,
                    'allocationsCreated' => $allocationsCreated,
                    'duesPaid' => $duesPaid,
                ]);
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
        }

        if ($action === 'remind') {
            $actor = require_auth($pdo, ['admin']);
            refresh_financial_state($pdo);
            $homeownerId = optional_string($input, 'homeownerId', 36);
            $sql =
                "SELECT h.homeowner_id, h.owner_name, h.email, COUNT(d.dues_id) AS unpaidCount,
                        SUM(GREATEST(0, d.amount_due + d.penalty_amount -
                            COALESCE((SELECT SUM(pa.amount_applied) FROM payment_allocations pa WHERE pa.dues_id = d.dues_id), 0))) AS totalOwed
                 FROM homeowners h JOIN dues d ON d.homeowner_id = h.homeowner_id AND d.status = 'unpaid'";
            $params = [];
            if ($homeownerId) {
                $sql .= ' WHERE h.homeowner_id = ?';
                $params[] = $homeownerId;
            }
            $sql .= ' GROUP BY h.homeowner_id, h.owner_name, h.email';
            $statement = $pdo->prepare($sql);
            $statement->execute($params);
            $targets = $statement->fetchAll();
            $delivered = 0;
            foreach ($targets as $target) {
                $amount = number_format((float) $target['totalOwed'], 2);
                if (safe_notification(
                    $pdo, $target['email'], $target['owner_name'], 'NovaLink dues reminder',
                    "You have {$target['unpaidCount']} unpaid billing record(s) with a current total of PHP {$amount}. Sign in to view the details and payment QR code.",
                    'dues_reminder'
                )) {
                    $delivered++;
                }
            }
            audit_log($pdo, $actor['id'], 'dues.remind', 'homeowner', $homeownerId, null, ['recipients' => count($targets)]);
            json_response(['success' => true, 'recipientCount' => count($targets), 'emailsDelivered' => $delivered]);
        }
    }

    if ($resource === 'dues') {
        $actor = require_auth($pdo, ['admin']);
        if ($action === 'configure') {
            $amountCents = payment_amount_cents($input['monthlyDueAmount'] ?? null);
            $penaltyValue = $input['monthlyPenaltyAmount'] ?? null;
            if (!is_numeric($penaltyValue)) {
                json_response(['error' => 'Enter a valid penalty amount.'], 422);
            }
            $penaltyCents = (int) round((float) $penaltyValue * 100);
            if ($penaltyCents < 0 || $penaltyCents > 100_000_000) {
                json_response(['error' => 'Enter a valid penalty amount.'], 422);
            }
            $dueDay = filter_var($input['monthlyDueDay'] ?? null, FILTER_VALIDATE_INT);
            $restrictionThreshold = filter_var($input['restrictAfterUnpaidMonths'] ?? null, FILTER_VALIDATE_INT);
            if ($dueDay === false || $dueDay < 1 || $dueDay > 31) {
                json_response(['error' => 'Monthly due day must be between 1 and 31.'], 422);
            }
            if ($restrictionThreshold === false || $restrictionThreshold < 1 || $restrictionThreshold > 24) {
                json_response(['error' => 'Restriction threshold must be between 1 and 24 months.'], 422);
            }
            $settings = [
                'monthly_due_amount' => number_format($amountCents / 100, 2, '.', ''),
                'monthly_due_day' => (string) $dueDay,
                'monthly_penalty_amount' => number_format($penaltyCents / 100, 2, '.', ''),
                'restrict_after_unpaid_months' => (string) $restrictionThreshold,
            ];
            $before = [];
            foreach (array_keys($settings) as $key) {
                $before[$key] = system_setting($pdo, $key, '');
            }
            $pdo->beginTransaction();
            try {
                $upsert = $pdo->prepare(
                    'INSERT INTO system_settings (setting_key, setting_value, updated_by_user_id)
                     VALUES (?, ?, ?)
                     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by_user_id = VALUES(updated_by_user_id)'
                );
                foreach ($settings as $key => $value) {
                    $upsert->execute([$key, $value, $actor['id']]);
                }
                required_audit_log($pdo, $actor['id'], 'dues.configure', 'system_settings', 'dues', $before, $settings);
                $pdo->commit();
                refresh_financial_state($pdo);
                json_response(['success' => true]);
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
        }
        if ($action !== 'generate') {
            json_response(['error' => 'Invalid dues action.'], 400);
        }
        $month = required_string($input, 'month', 7, 'Billing month');
        if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month)) {
            json_response(['error' => 'Billing month must use YYYY-MM format.'], 422);
        }
        $billingMonth = $month . '-01';
        $dueDate = require_iso_date($input, 'dueDate');
        if (substr($dueDate, 0, 7) < $month) {
            json_response(['error' => 'Due date cannot be before the billing month.'], 422);
        }
        $amount = filter_var($input['amount'] ?? null, FILTER_VALIDATE_FLOAT);
        if ($amount === false || $amount <= 0 || $amount > 1_000_000) {
            json_response(['error' => 'Enter a valid monthly dues amount.'], 422);
        }
        $homeownerId = optional_string($input, 'homeownerId', 36);
        $sql =
            "INSERT INTO dues (dues_id, homeowner_id, billing_month, amount_due, due_date)
             SELECT UUID(), homeowner_id, ?, ?, ? FROM homeowners WHERE record_status = 'active'";
        $params = [$billingMonth, $amount, $dueDate];
        if ($homeownerId) {
            $sql .= ' AND homeowner_id = ?';
            $params[] = $homeownerId;
        }
        $sql .= ' ON DUPLICATE KEY UPDATE dues_id = dues_id';
        $insert = $pdo->prepare($sql);
        $insert->execute($params);
        refresh_financial_state($pdo);
        audit_log($pdo, $actor['id'], 'dues.generate', 'dues_batch', $month, null, [
            'amount' => $amount, 'dueDate' => $dueDate, 'homeownerId' => $homeownerId, 'recordsCreated' => $insert->rowCount(),
        ]);
        json_response(['success' => true, 'recordsCreated' => $insert->rowCount()]);
    }

    if ($resource === 'payment-qr') {
        $actor = require_auth($pdo, ['admin']);
        if ($action !== 'update') {
            json_response(['error' => 'Invalid payment QR action.'], 400);
        }
        $provider = required_string($input, 'provider', 50, 'Payment provider');
        $accountName = required_string($input, 'accountName', 120, 'Account name');
        $accountNumber = required_string($input, 'accountNumber', 50, 'Account number');
        $depositCents = payment_amount_cents($input['reservationDepositAmount'] ?? null);
        $current = fetch_row($pdo, 'SELECT qr_code_id, qr_image_path FROM payment_qr_codes WHERE is_active = 1 ORDER BY updated_at DESC LIMIT 1', []);
        $storedName = $current['qr_image_path'] ?? null;
        $oldStoredName = $storedName;

        if (isset($_FILES['image']) && $_FILES['image']['error'] !== UPLOAD_ERR_NO_FILE) {
            if ($_FILES['image']['error'] !== UPLOAD_ERR_OK || (int) $_FILES['image']['size'] <= 0 || (int) $_FILES['image']['size'] > 2_097_152) {
                json_response(['error' => 'Payment QR image must be no larger than 2 MB.'], 422);
            }
            $finfo = new finfo(FILEINFO_MIME_TYPE);
            $mime = (string) $finfo->file($_FILES['image']['tmp_name']);
            $extensions = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
            if (!isset($extensions[$mime])) {
                json_response(['error' => 'Payment QR must be a JPEG, PNG, or WebP image.'], 422);
            }
            $storage = __DIR__ . '/../storage/payment-qr';
            if (!is_dir($storage) && !mkdir($storage, 0750, true) && !is_dir($storage)) {
                throw new RuntimeException('Payment QR storage is unavailable.');
            }
            $storedName = bin2hex(random_bytes(24)) . '.' . $extensions[$mime];
            if (!move_uploaded_file($_FILES['image']['tmp_name'], $storage . '/' . $storedName)) {
                throw new RuntimeException('Payment QR image could not be stored.');
            }
        }

        try {
            if ($current) {
                $update = $pdo->prepare(
                    'UPDATE payment_qr_codes SET provider = ?, account_name = ?, account_number = ?, qr_image_path = ?, created_by_user_id = ? WHERE qr_code_id = ?'
                );
                $update->execute([$provider, $accountName, $accountNumber, $storedName, $actor['id'], $current['qr_code_id']]);
                $id = $current['qr_code_id'];
            } else {
                $id = uuid_v4();
                $insert = $pdo->prepare(
                    'INSERT INTO payment_qr_codes (qr_code_id, provider, account_name, account_number, qr_image_path, created_by_user_id) VALUES (?, ?, ?, ?, ?, ?)'
                );
                $insert->execute([$id, $provider, $accountName, $accountNumber, $storedName, $actor['id']]);
            }
            $setting = $pdo->prepare(
                'INSERT INTO system_settings (setting_key, setting_value, updated_by_user_id)
                 VALUES (\'reservation_deposit_amount\', ?, ?)
                 ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by_user_id = VALUES(updated_by_user_id)'
            );
            $setting->execute([number_format($depositCents / 100, 2, '.', ''), $actor['id']]);
        } catch (Throwable $error) {
            if ($storedName && $storedName !== $oldStoredName) @unlink(__DIR__ . '/../storage/payment-qr/' . $storedName);
            throw $error;
        }
        if ($oldStoredName && $storedName !== $oldStoredName) {
            @unlink(__DIR__ . '/../storage/payment-qr/' . basename($oldStoredName));
        }
        audit_log($pdo, $actor['id'], 'payment_qr.update', 'payment_qr', $id, null, [
            'provider' => $provider, 'accountName' => $accountName,
            'reservationDepositAmount' => $depositCents / 100,
        ]);
        json_response(['success' => true]);
    }

    if ($resource === 'facilities') {
        $actor = require_auth($pdo, ['admin']);
        if ($action !== 'save') {
            json_response(['error' => 'Invalid facility action.'], 400);
        }
        $id = optional_string($input, 'id', 36);
        $name = required_string($input, 'name', 120, 'Facility name');
        $description = optional_string($input, 'description', 1000);
        $capacity = filter_var($input['capacity'] ?? null, FILTER_VALIDATE_INT);
        if ($capacity === false || $capacity < 1 || $capacity > 100000) {
            json_response(['error' => 'Enter a valid facility capacity.'], 422);
        }
        $rate = required_string($input, 'rate', 80, 'Rate label');
        $openTime = (string) ($input['openTime'] ?? '08:00');
        $closeTime = (string) ($input['closeTime'] ?? '21:00');
        $bufferMinutes = filter_var($input['reservationBufferMinutes'] ?? 60, FILTER_VALIDATE_INT);
        if ($bufferMinutes === false || $bufferMinutes < 0 || $bufferMinutes > 240 || $bufferMinutes % 15 !== 0) {
            json_response(['error' => 'Setup and cleanup buffer must be from 0 to 240 minutes in 15-minute increments.'], 422);
        }
        if (!preg_match('/^(?:[01]\d|2[0-3]):(?:00|30)$/', $openTime)
            || !preg_match('/^(?:[01]\d|2[0-3]):(?:00|30)$/', $closeTime)) {
            json_response(['error' => 'Opening and closing times must use valid 30-minute increments.'], 422);
        }
        [$openHour, $openMinute] = array_map('intval', explode(':', $openTime));
        [$closeHour, $closeMinute] = array_map('intval', explode(':', $closeTime));
        if ($closeHour * 60 + $closeMinute <= $openHour * 60 + $openMinute) {
            json_response(['error' => 'Closing time must be later than opening time.'], 422);
        }
        $imagePositionY = filter_var($input['imagePositionY'] ?? 50, FILTER_VALIDATE_INT);
        if ($imagePositionY === false || $imagePositionY < 0 || $imagePositionY > 100) {
            json_response(['error' => 'Image position must be between 0 and 100.'], 422);
        }
        $guestBookable = filter_var($input['guestBookable'] ?? false, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        $isActive = filter_var($input['isActive'] ?? false, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        if ($guestBookable === null || $isActive === null) {
            json_response(['error' => 'Facility availability flags are invalid.'], 422);
        }
        $newImagePath = null;
        if (isset($_FILES['image']) && (int) ($_FILES['image']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
            $upload = $_FILES['image'];
            if ((int) ($upload['error'] ?? UPLOAD_ERR_OK) !== UPLOAD_ERR_OK || (int) ($upload['size'] ?? 0) > 5 * 1024 * 1024) {
                json_response(['error' => 'Choose an image up to 5 MB.'], 422);
            }
            $finfo = new finfo(FILEINFO_MIME_TYPE);
            $mime = $finfo->file((string) ($upload['tmp_name'] ?? ''));
            $extensions = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
            if (!isset($extensions[$mime]) || !is_uploaded_file((string) $upload['tmp_name'])) {
                json_response(['error' => 'Facility images must be JPEG, PNG, or WebP.'], 422);
            }
            $storage = __DIR__ . '/../storage/facility-images';
            if (!is_dir($storage) && !mkdir($storage, 0750, true) && !is_dir($storage)) {
                json_response(['error' => 'Facility image storage is unavailable.'], 500);
            }
            $newImagePath = bin2hex(random_bytes(16)) . '.' . $extensions[$mime];
            if (!move_uploaded_file((string) $upload['tmp_name'], $storage . '/' . $newImagePath)) {
                json_response(['error' => 'Facility image could not be saved.'], 500);
            }
        }
        if ($id) {
            $before = fetch_row($pdo, 'SELECT * FROM facilities WHERE facility_id = ?', [$id]);
            if (!$before) json_response(['error' => 'Facility not found.'], 404);
            $imagePath = $newImagePath ?? ($before['image_path'] ?? null);
            $update = $pdo->prepare(
                'UPDATE facilities SET name = ?, description = ?, capacity = ?, rate_label = ?, open_time = ?, close_time = ?, reservation_buffer_minutes = ?, image_path = ?, image_position_y = ?, guest_bookable = ?, is_active = ? WHERE facility_id = ?'
            );
            $update->execute([$name, $description, $capacity, $rate, $openTime, $closeTime, $bufferMinutes, $imagePath, $imagePositionY, (int) $guestBookable, (int) $isActive, $id]);
            if ($newImagePath && !empty($before['image_path'])) @unlink(__DIR__ . '/../storage/facility-images/' . basename($before['image_path']));
        } else {
            $id = uuid_v4();
            $before = null;
            $insert = $pdo->prepare(
                'INSERT INTO facilities (facility_id, name, description, capacity, rate_label, open_time, close_time, reservation_buffer_minutes, image_path, image_position_y, guest_bookable, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $insert->execute([$id, $name, $description, $capacity, $rate, $openTime, $closeTime, $bufferMinutes, $newImagePath, $imagePositionY, (int) $guestBookable, (int) $isActive]);
        }
        audit_log($pdo, $actor['id'], 'facility.save', 'facility', $id, $before, [
            'name' => $name, 'capacity' => $capacity, 'rate' => $rate, 'openTime' => $openTime, 'closeTime' => $closeTime, 'reservationBufferMinutes' => $bufferMinutes, 'imagePositionY' => $imagePositionY, 'hasImage' => (bool) ($newImagePath ?? ($before['image_path'] ?? null)), 'guestBookable' => $guestBookable, 'isActive' => $isActive,
        ]);
        json_response(['success' => true, 'id' => $id]);
    }

    if ($resource === 'concerns') {
        if ($action === 'create') {
            $actor = require_auth($pdo, ['resident']);
            $homeowner = homeowner_for_user($pdo, $actor['id']);
            $restricted = fetch_row($pdo, "SELECT restriction_id FROM access_restrictions WHERE homeowner_id = ? AND restriction_status = 'active' LIMIT 1", [$homeowner['id']]);
            if ($restricted) {
                json_response(['error' => 'Concern submission is restricted until outstanding dues are settled.'], 403);
            }
            $type = required_string($input, 'concernType', 60, 'Concern type');
            $subject = required_string($input, 'subject', 160, 'Subject');
            $description = required_string($input, 'description', 10000, 'Description');
            $id = uuid_v4();
            $messageId = uuid_v4();
            $chatReady = concern_messages_available($pdo);
            $pdo->beginTransaction();
            $insert = $pdo->prepare(
                'INSERT INTO concerns
                 (concern_id, homeowner_id, submitted_by_user_id, concern_type, subject, description)
                 VALUES (?, ?, ?, ?, ?, ?)'
            );
            $insert->execute([$id, $homeowner['id'], $actor['id'], $type, $subject, $description]);
            if ($chatReady) {
                $firstMessage = $pdo->prepare(
                    "INSERT INTO concern_messages (message_id, concern_id, sender_user_id, sender_role, message_text)
                     VALUES (?, ?, ?, 'resident', ?)"
                );
                $firstMessage->execute([$messageId, $id, $actor['id'], $description]);
            }
            $pdo->commit();
            audit_log($pdo, $actor['id'], 'concern.create', 'concern', $id, null, ['subject' => $subject, 'type' => $type]);
            json_response(['success' => true, 'id' => $id], 201);
        }
        if ($action === 'status') {
            $actor = require_auth($pdo, ['admin']);
            $id = required_string($input, 'id', 36, 'Concern ID');
            $status = require_choice($input, 'status', ['pending', 'in-progress', 'resolved']);
            $concern = fetch_row($pdo, 'SELECT status FROM concerns WHERE concern_id = ?', [$id]);
            if (!$concern) {
                json_response(['error' => 'Concern not found.'], 404);
            }
            $update = $pdo->prepare('UPDATE concerns SET status = ? WHERE concern_id = ?');
            $update->execute([$status, $id]);
            audit_log($pdo, $actor['id'], 'concern.status', 'concern', $id, ['status' => $concern['status']], ['status' => $status]);
            json_response(['success' => true, 'status' => $status]);
        }
        if ($action === 'reply' || $action === 'respond') {
            $actor = require_auth($pdo, ['admin', 'resident']);
            if (!concern_messages_available($pdo)) {
                json_response(['error' => 'Concern conversations are not enabled until migration 015 is applied.'], 409);
            }
            $id = required_string($input, 'id', 36, 'Concern ID');
            $message = required_string($input, 'message', 10000, 'Message');
            $isAdmin = $actor['role'] === 'admin';
            if (!$isAdmin && $actor['role'] !== 'resident') {
                json_response(['error' => 'Only residents and administrators can reply to concerns.'], 403);
            }
            $concern = fetch_row(
                $pdo,
                'SELECT c.*, h.owner_name, h.email FROM concerns c JOIN homeowners h ON h.homeowner_id = c.homeowner_id WHERE c.concern_id = ?',
                [$id]
            );
            if (!$concern) {
                json_response(['error' => 'Concern not found.'], 404);
            }
            if (!$isAdmin) {
                $homeowner = homeowner_for_user($pdo, $actor['id']);
                $ownsConcern = $homeowner['id'] === $concern['homeowner_id']
                    && (($concern['submitted_by_user_id'] ?? null) === $actor['id']
                        || (($concern['submitted_by_user_id'] ?? null) === null && $homeowner['residencyType'] === 'homeowner'));
                if (!$ownsConcern) {
                    json_response(['error' => 'You can only reply to concerns submitted by your account.'], 403);
                }
            }

            $status = $concern['status'];
            if (!$isAdmin && $status === 'resolved') {
                $status = 'pending';
            }

            $pdo->beginTransaction();
            $messageId = uuid_v4();
            $insertMessage = $pdo->prepare(
                'INSERT INTO concern_messages (message_id, concern_id, sender_user_id, sender_role, message_text)
                 VALUES (?, ?, ?, ?, ?)'
            );
            $insertMessage->execute([$messageId, $id, $actor['id'], $actor['role'], $message]);
            if ($isAdmin) {
                $update = $pdo->prepare(
                    'UPDATE concerns SET admin_response = ?, responded_by_user_id = ?, responded_at = UTC_TIMESTAMP() WHERE concern_id = ?'
                );
                $update->execute([$message, $actor['id'], $id]);
            } elseif ($status !== $concern['status']) {
                $update = $pdo->prepare('UPDATE concerns SET status = ? WHERE concern_id = ?');
                $update->execute([$status, $id]);
            }
            $pdo->commit();
            audit_log($pdo, $actor['id'], 'concern.reply', 'concern', $id, ['status' => $concern['status']], ['status' => $status, 'senderRole' => $actor['role']]);
            json_response(['success' => true, 'messageId' => $messageId]);
        }
    }

    if ($resource === 'vehicles') {
        if ($action === 'create') {
            $actor = require_auth($pdo, ['resident']);
            $photo = $_FILES['photo'] ?? null;
            if (!$photo || (int) ($photo['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
                json_response(['error' => 'A photo of your vehicle is required.'], 422);
            }
            if ((int) ($photo['error'] ?? UPLOAD_ERR_OK) !== UPLOAD_ERR_OK) {
                json_response(['error' => 'The vehicle photo could not be uploaded. Please choose an image no larger than 5 MB.'], 422);
            }
            if ((int) ($photo['size'] ?? 0) <= 0 || (int) $photo['size'] > 5_242_880) {
                json_response(['error' => 'The vehicle photo must be no larger than 5 MB.'], 422);
            }
            $photoPath = (string) ($photo['tmp_name'] ?? '');
            $photoMime = $photoPath !== '' ? (new finfo(FILEINFO_MIME_TYPE))->file($photoPath) : false;
            $imageInfo = $photoPath !== '' ? @getimagesize($photoPath) : false;
            if (!is_uploaded_file($photoPath)
                || !in_array($photoMime, ['image/jpeg', 'image/png', 'image/webp'], true)
                || !$imageInfo) {
                json_response(['error' => 'Choose a valid JPEG, PNG, or WebP vehicle photo.'], 422);
            }
            $photoData = file_get_contents($photoPath);
            if ($photoData === false || $photoData === '') {
                json_response(['error' => 'The vehicle photo could not be read. Please choose it again.'], 422);
            }
            $originalName = mb_substr(basename(str_replace('\\', '/', (string) ($photo['name'] ?? 'vehicle-photo'))), 0, 255);
            $homeowner = fetch_row(
                $pdo,
                "SELECT hul.homeowner_id AS id
                 FROM homeowner_user_links hul
                 JOIN homeowners h ON h.homeowner_id = hul.homeowner_id AND h.record_status = 'active'
                 WHERE hul.user_id = ? LIMIT 1",
                [$actor['id']]
            );
            $type = required_string($input, 'vehicleType', 50, 'Vehicle type');
            $makeModel = required_string($input, 'makeModel', 120, 'Make and model');
            $plate = strtoupper(required_string($input, 'plateNumber', 30, 'Plate number'));
            $color = required_string($input, 'color', 50, 'Color');
            $id = uuid_v4();
            $insert = $pdo->prepare(
                'INSERT INTO vehicles
                 (vehicle_id, homeowner_id, submitted_by_user_id, vehicle_type, make_model, plate_number, color,
                  photo_data, photo_mime_type, photo_original_name)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $insert->execute([
                $id, $homeowner['id'] ?? null, $actor['id'], $type, $makeModel, $plate, $color,
                $photoData, $photoMime, $originalName,
            ]);
            audit_log($pdo, $actor['id'], 'vehicle.create', 'vehicle', $id, null, [
                'plateNumber' => $plate,
                'registeredAddress' => $actor['requestedAddress'] ?? null,
                'photoMimeType' => $photoMime,
                'photoSize' => strlen($photoData),
            ]);
            json_response(['success' => true, 'id' => $id], 201);
        }
        if ($action === 'review') {
            $actor = require_auth($pdo, ['admin']);
            $id = required_string($input, 'id', 36, 'Vehicle ID');
            $status = require_choice($input, 'status', ['approved', 'rejected']);
            $vehicle = fetch_row(
                $pdo,
                'SELECT v.*, h.owner_name, h.email AS homeowner_email,
                        u.full_name AS resident_name, u.email AS resident_email
                 FROM vehicles v
                 LEFT JOIN homeowners h ON h.homeowner_id = v.homeowner_id
                 LEFT JOIN users u ON u.user_id = v.submitted_by_user_id
                 WHERE v.vehicle_id = ?',
                [$id]
            );
            if (!$vehicle) {
                json_response(['error' => 'Vehicle not found.'], 404);
            }
            $update = $pdo->prepare(
                'UPDATE vehicles SET approval_status = ?, reviewed_by_user_id = ?, reviewed_at = UTC_TIMESTAMP() WHERE vehicle_id = ?'
            );
            $update->execute([$status, $actor['id'], $id]);
            audit_log($pdo, $actor['id'], 'vehicle.review', 'vehicle', $id, ['status' => $vehicle['approval_status']], ['status' => $status]);
            $mailSent = safe_notification(
                $pdo, $vehicle['resident_email'] ?: $vehicle['homeowner_email'],
                $vehicle['resident_name'] ?: $vehicle['owner_name'], 'NovaLink vehicle review update',
                "Vehicle {$vehicle['make_model']} ({$vehicle['plate_number']}) was {$status}.", 'vehicle_update'
            );
            json_response(['success' => true, 'emailDelivered' => $mailSent]);
        }
    }

    if ($resource === 'stickers') {
        if ($action === 'set-period') {
            $actor = require_auth($pdo, ['admin']);
            $period = required_string($input, 'period', 20, 'Renewal period');
            if (!preg_match('/^(\d{4})-(\d{4})$/', $period, $matches) || (int) $matches[2] !== (int) $matches[1] + 1) {
                json_response(['error' => 'Renewal period must look like 2026-2027 with consecutive years.'], 422);
            }
            $update = $pdo->prepare(
                "INSERT INTO system_settings (setting_key, setting_value, updated_by_user_id)
                 VALUES ('sticker_renewal_period', ?, ?)
                 ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by_user_id = VALUES(updated_by_user_id)"
            );
            $update->execute([$period, $actor['id']]);
            audit_log($pdo, $actor['id'], 'sticker.period_update', 'system_setting', 'sticker_renewal_period', null, ['period' => $period]);
            json_response(['success' => true]);
        }
        if ($action === 'create') {
            $actor = require_auth($pdo, ['resident']);
            $homeowner = homeowner_for_user($pdo, $actor['id']);
            $restricted = fetch_row($pdo, "SELECT restriction_id FROM access_restrictions WHERE homeowner_id = ? AND restriction_status = 'active' LIMIT 1", [$homeowner['id']]);
            if ($restricted) {
                json_response(['error' => 'Sticker renewal is restricted until outstanding dues are settled.'], 403);
            }
            $vehicleId = required_string($input, 'vehicleId', 36, 'Vehicle ID');
            $vehicle = fetch_row(
                $pdo,
                "SELECT vehicle_id FROM vehicles
                 WHERE vehicle_id = ? AND homeowner_id = ? AND approval_status = 'approved'
                   AND (submitted_by_user_id = ? OR (? = 'homeowner' AND submitted_by_user_id IS NULL))",
                [$vehicleId, $homeowner['id'], $actor['id'], $homeowner['residencyType']]
            );
            if (!$vehicle) {
                json_response(['error' => 'Only an approved vehicle registered by your account is eligible for renewal.'], 422);
            }
            $period = system_setting($pdo, 'sticker_renewal_period', gmdate('Y') . '-' . ((int) gmdate('Y') + 1));
            $existing = fetch_row(
                $pdo,
                'SELECT renewal_id, status FROM vehicle_sticker_renewals WHERE vehicle_id = ? AND renewal_period = ? LIMIT 1',
                [$vehicleId, $period]
            );
            if ($existing) {
                json_response(['error' => "This vehicle already has a {$existing['status']} renewal for {$period}."], 409);
            }
            $id = uuid_v4();
            $insert = $pdo->prepare(
                'INSERT INTO vehicle_sticker_renewals
                 (renewal_id, vehicle_id, homeowner_id, requested_by_user_id, renewal_period)
                 VALUES (?, ?, ?, ?, ?)'
            );
            $insert->execute([$id, $vehicleId, $homeowner['id'], $actor['id'], $period]);
            audit_log($pdo, $actor['id'], 'sticker.create', 'sticker_renewal', $id, null, ['vehicleId' => $vehicleId]);
            json_response(['success' => true, 'id' => $id], 201);
        }
        if ($action === 'review') {
            $actor = require_auth($pdo, ['admin']);
            $id = required_string($input, 'id', 36, 'Renewal ID');
            $status = require_choice($input, 'status', ['approved', 'rejected']);
            $renewal = fetch_row(
                $pdo,
                'SELECT sr.*, h.owner_name, h.email, v.make_model, v.plate_number
                 FROM vehicle_sticker_renewals sr
                 JOIN homeowners h ON h.homeowner_id = sr.homeowner_id
                 JOIN vehicles v ON v.vehicle_id = sr.vehicle_id
                 WHERE sr.renewal_id = ?',
                [$id]
            );
            if (!$renewal) {
                json_response(['error' => 'Sticker renewal not found.'], 404);
            }
            $stickerNumber = $status === 'approved' ? create_sticker_number($pdo, $renewal['renewal_period']) : null;
            $update = $pdo->prepare(
                'UPDATE vehicle_sticker_renewals
                 SET status = ?, sticker_number = ?, reviewed_by_user_id = ?, reviewed_at = UTC_TIMESTAMP()
                 WHERE renewal_id = ?'
            );
            $update->execute([$status, $stickerNumber, $actor['id'], $id]);
            audit_log($pdo, $actor['id'], 'sticker.review', 'sticker_renewal', $id, ['status' => $renewal['status']], ['status' => $status, 'stickerNumber' => $stickerNumber]);
            $message = $status === 'approved'
                ? "Your sticker renewal for {$renewal['make_model']} ({$renewal['plate_number']}) was approved. Sticker number: {$stickerNumber}."
                : "Your sticker renewal for {$renewal['make_model']} ({$renewal['plate_number']}) was rejected. Contact the NHAI office for details.";
            $mailSent = safe_notification($pdo, $renewal['email'], $renewal['owner_name'], 'NovaLink sticker renewal update', $message, 'sticker_update');
            json_response(['success' => true, 'stickerNumber' => $stickerNumber, 'emailDelivered' => $mailSent]);
        }
    }

    json_response(['error' => 'Unknown resource or action.'], 400);
} catch (PDOException $error) {
    if ($error->getCode() === '23000') {
        json_response(['error' => 'That record conflicts with an existing unique value.'], 409);
    }
    api_exception($error);
} catch (Throwable $error) {
    api_exception($error);
}
