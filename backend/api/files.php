<?php
declare(strict_types=1);

require_once __DIR__ . '/../lib/bootstrap.php';

try {
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
        json_response(['error' => 'Method not allowed.'], 405);
    }
    $pdo = requireDbConnection();
    $loginSlideId = trim((string) ($_GET['loginSlideId'] ?? ''));
    if ($loginSlideId !== '') {
        if (!preg_match('/^[0-9a-f-]{36}$/i', $loginSlideId)) {
            json_response(['error' => 'Invalid login slideshow image request.'], 422);
        }
        $statement = $pdo->prepare('SELECT setting_value FROM system_settings WHERE setting_key = ? LIMIT 1');
        $statement->execute(['login_slide_' . $loginSlideId]);
        $settingValue = $statement->fetchColumn();
        [, $storedName] = array_pad(explode('|', (string) ($settingValue === false ? '' : $settingValue), 2), 2, '');
        $base = realpath(__DIR__ . '/../storage/login-slides');
        $path = $base && $storedName !== '' ? realpath($base . DIRECTORY_SEPARATOR . basename($storedName)) : false;
        if (!$base || !$path || !str_starts_with($path, $base . DIRECTORY_SEPARATOR) || !is_file($path)) {
            json_response(['error' => 'Login slideshow image is unavailable.'], 404);
        }
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file($path);
        if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) {
            json_response(['error' => 'Login slideshow image is unavailable.'], 404);
        }
        header_remove('Content-Type');
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . filesize($path));
        header('Content-Disposition: inline; filename="login-slide"');
        header('Cache-Control: public, max-age=3600');
        readfile($path);
        exit;
    }
    $facilityId = trim((string) ($_GET['facilityId'] ?? ''));
    if ($facilityId !== '') {
        if (strlen($facilityId) > 36) {
            json_response(['error' => 'Invalid facility image request.'], 422);
        }
        $statement = $pdo->prepare('SELECT image_path AS storedName FROM facilities WHERE facility_id = ? LIMIT 1');
        $statement->execute([$facilityId]);
        $file = $statement->fetch();
        $base = realpath(__DIR__ . '/../storage/facility-images');
        $path = $base && $file && $file['storedName'] ? realpath($base . DIRECTORY_SEPARATOR . basename($file['storedName'])) : false;
        if (!$base || !$path || !str_starts_with($path, $base . DIRECTORY_SEPARATOR) || !is_file($path)) {
            json_response(['error' => 'Facility image is unavailable.'], 404);
        }
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        header_remove('Content-Type');
        header('Content-Type: ' . $finfo->file($path));
        header('Content-Length: ' . filesize($path));
        header('Content-Disposition: inline; filename="facility-image"');
        header('Cache-Control: no-store');
        readfile($path);
        exit;
    }
    if (($_GET['type'] ?? '') === 'payment-qr') {
        $file = $pdo->query(
            "SELECT qr_image_path AS storedName FROM payment_qr_codes WHERE is_active = 1 AND qr_image_path IS NOT NULL ORDER BY updated_at DESC LIMIT 1"
        )->fetch();
        $base = realpath(__DIR__ . '/../storage/payment-qr');
        $path = $base && $file ? realpath($base . DIRECTORY_SEPARATOR . basename($file['storedName'])) : false;
        if (!$base || !$path || !str_starts_with($path, $base . DIRECTORY_SEPARATOR) || !is_file($path)) {
            json_response(['error' => 'Payment QR image is unavailable.'], 404);
        }
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        header_remove('Content-Type');
        header('Content-Type: ' . $finfo->file($path));
        header('Content-Length: ' . filesize($path));
        header('Content-Disposition: inline; filename="payment-qr"');
        header('Cache-Control: no-store');
        readfile($path);
        exit;
    }
    $user = require_auth($pdo, ['admin', 'resident']);
    $vehicleId = trim((string) ($_GET['vehicleId'] ?? ''));
    if ($vehicleId !== '') {
        if (!preg_match('/^[0-9a-f-]{36}$/i', $vehicleId)) {
            json_response(['error' => 'Invalid vehicle photo request.'], 422);
        }
        $statement = $pdo->prepare(
            'SELECT vehicle_id, homeowner_id, submitted_by_user_id, photo_data, photo_mime_type
             FROM vehicles WHERE vehicle_id = ? LIMIT 1'
        );
        $statement->execute([$vehicleId]);
        $vehicle = $statement->fetch();
        if (!$vehicle || $vehicle['photo_data'] === null) {
            json_response(['error' => 'Vehicle photo not found.'], 404);
        }
        if ($user['role'] === 'resident'
            && (string) ($vehicle['submitted_by_user_id'] ?? '') !== (string) $user['id']
            && !($vehicle['submitted_by_user_id'] === null
                && !empty($user['homeownerId'])
                && (string) $vehicle['homeowner_id'] === (string) $user['homeownerId'])) {
            json_response(['error' => 'You do not have access to this vehicle photo.'], 403);
        }
        if (!in_array($vehicle['photo_mime_type'], ['image/jpeg', 'image/png', 'image/webp'], true)) {
            json_response(['error' => 'Vehicle photo is unavailable.'], 404);
        }
        header_remove('Content-Type');
        header('Content-Type: ' . $vehicle['photo_mime_type']);
        header('Content-Length: ' . strlen($vehicle['photo_data']));
        header('Content-Disposition: inline; filename="vehicle-photo"');
        header('Cache-Control: private, no-store');
        echo $vehicle['photo_data'];
        exit;
    }
    if (($_GET['profile'] ?? '') === '1') {
        if ($user['role'] !== 'resident' || database_column_type($pdo, 'users', 'profile_image_path') === '') {
            json_response(['error' => 'Profile image is unavailable.'], 404);
        }
        $statement = $pdo->prepare('SELECT profile_image_path FROM users WHERE user_id = ? LIMIT 1');
        $statement->execute([$user['id']]);
        $storedName = $statement->fetchColumn();
        $base = realpath(__DIR__ . '/../storage/profile-images');
        $path = $base && $storedName ? realpath($base . DIRECTORY_SEPARATOR . basename((string) $storedName)) : false;
        if (!$base || !$path || !str_starts_with($path, $base . DIRECTORY_SEPARATOR) || !is_file($path)) {
            json_response(['error' => 'Profile image is unavailable.'], 404);
        }
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file($path);
        if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) {
            json_response(['error' => 'Profile image is unavailable.'], 404);
        }
        header_remove('Content-Type');
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . filesize($path));
        header('Content-Disposition: inline; filename="profile-image"');
        header('Cache-Control: private, no-store');
        readfile($path);
        exit;
    }
    $reservationRefundId = trim((string) ($_GET['reservationRefundId'] ?? ''));
    if ($reservationRefundId !== '') {
        if ($user['role'] !== 'admin') {
            json_response(['error' => 'You do not have access to this refund proof.'], 403);
        }
        if (strlen($reservationRefundId) > 36) {
            json_response(['error' => 'Invalid reservation refund request.'], 422);
        }
        $statement = $pdo->prepare(
            'SELECT refund_stored_name, refund_original_name, refund_mime_type
             FROM facility_reservations WHERE reservation_id = ? LIMIT 1'
        );
        $statement->execute([$reservationRefundId]);
        $file = $statement->fetch();
        if (!$file || !$file['refund_stored_name']) {
            json_response(['error' => 'Reservation refund proof not found.'], 404);
        }
        $base = realpath(__DIR__ . '/../storage/reservation-refunds');
        $path = $base ? realpath($base . DIRECTORY_SEPARATOR . basename($file['refund_stored_name'])) : false;
        if (!$base || !$path || !str_starts_with($path, $base . DIRECTORY_SEPARATOR) || !is_file($path)) {
            json_response(['error' => 'Reservation refund proof is unavailable.'], 404);
        }
        header_remove('Content-Type');
        header('Content-Type: ' . $file['refund_mime_type']);
        header('Content-Length: ' . filesize($path));
        header('Content-Disposition: inline; filename="' . rawurlencode(basename($file['refund_original_name'])) . '"');
        header('Cache-Control: private, no-store');
        readfile($path);
        exit;
    }
    $reservationId = trim((string) ($_GET['reservationId'] ?? ''));
    if ($reservationId !== '') {
        if (strlen($reservationId) > 36) {
            json_response(['error' => 'Invalid reservation file request.'], 422);
        }
        $statement = $pdo->prepare(
            'SELECT homeowner_id, requester_email, proof_stored_name, proof_original_name, proof_mime_type,
                    EXISTS(
                        SELECT 1 FROM audit_logs al
                        WHERE al.entity_type = \'reservation\'
                          AND al.entity_id = facility_reservations.reservation_id
                          AND al.action_name = \'reservation.create\'
                          AND al.actor_user_id = ?
                    ) AS createdByUser
             FROM facility_reservations WHERE reservation_id = ? LIMIT 1'
        );
        $statement->execute([$user['id'], $reservationId]);
        $file = $statement->fetch();
        if (!$file || !$file['proof_stored_name']) {
            json_response(['error' => 'Reservation proof not found.'], 404);
        }
        if ($user['role'] === 'resident'
            && ($user['homeownerId'] !== $file['homeowner_id']
                || (strcasecmp((string) $user['email'], (string) $file['requester_email']) !== 0
                    && !(bool) $file['createdByUser']))) {
            json_response(['error' => 'You do not have access to this file.'], 403);
        }
        $base = realpath(__DIR__ . '/../storage/payment-proofs');
        $path = $base ? realpath($base . DIRECTORY_SEPARATOR . basename($file['proof_stored_name'])) : false;
        if (!$base || !$path || !str_starts_with($path, $base . DIRECTORY_SEPARATOR) || !is_file($path)) {
            json_response(['error' => 'Reservation proof file is unavailable.'], 404);
        }
        header_remove('Content-Type');
        header('Content-Type: ' . $file['proof_mime_type']);
        header('Content-Length: ' . filesize($path));
        header('Content-Disposition: inline; filename="' . rawurlencode(basename($file['proof_original_name'])) . '"');
        header('Cache-Control: private, no-store');
        readfile($path);
        exit;
    }
    $paymentId = trim((string) ($_GET['paymentId'] ?? ''));
    if ($paymentId === '' || strlen($paymentId) > 36) {
        json_response(['error' => 'Invalid payment file request.'], 422);
    }

    $statement = $pdo->prepare(
        'SELECT p.homeowner_id, p.proof_stored_name, p.proof_original_name, p.proof_mime_type
         FROM payments p WHERE p.payment_id = ? LIMIT 1'
    );
    $statement->execute([$paymentId]);
    $file = $statement->fetch();
    if (!$file) {
        json_response(['error' => 'Payment proof not found.'], 404);
    }

    if ($user['role'] === 'resident' && $user['homeownerId'] !== $file['homeowner_id']) {
        json_response(['error' => 'You do not have access to this file.'], 403);
    }

    $base = realpath(__DIR__ . '/../storage/payment-proofs');
    $path = $base ? realpath($base . DIRECTORY_SEPARATOR . basename($file['proof_stored_name'])) : false;
    if (!$base || !$path || !str_starts_with($path, $base . DIRECTORY_SEPARATOR) || !is_file($path)) {
        json_response(['error' => 'Payment proof file is unavailable.'], 404);
    }

    header_remove('Content-Type');
    header('Content-Type: ' . $file['proof_mime_type']);
    header('Content-Length: ' . filesize($path));
    header('Content-Disposition: inline; filename="' . rawurlencode(basename($file['proof_original_name'])) . '"');
    header('Cache-Control: private, no-store');
    readfile($path);
    exit;
} catch (Throwable $error) {
    api_exception($error);
}
