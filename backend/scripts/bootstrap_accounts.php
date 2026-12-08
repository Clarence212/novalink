<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../config/database.php';

function bootstrap_uuid_v4(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    $hex = bin2hex($bytes);
    return sprintf('%s-%s-%s-%s-%s',
        substr($hex, 0, 8), substr($hex, 8, 4), substr($hex, 12, 4),
        substr($hex, 16, 4), substr($hex, 20, 12)
    );
}

$accounts = [
    ['role' => 'admin', 'name' => 'Administrator', 'email' => 'admin@novalinkhub.tech'],
    ['role' => 'resident', 'name' => 'Resident', 'email' => 'resident@novalinkhub.tech'],
    ['role' => 'security', 'name' => 'Security Personnel', 'email' => 'guard@novalinkhub.tech'],
];

try {
    $pdo = requireDbConnection();
    $pdo->beginTransaction();

    $findUser = $pdo->prepare('SELECT user_id FROM users WHERE email = ? LIMIT 1');
    foreach ($accounts as $account) {
        $findUser->execute([$account['email']]);
        if ($findUser->fetch()) {
            throw new RuntimeException("An account already exists for {$account['email']}; no accounts were created.");
        }
    }

    $findRole = $pdo->prepare('SELECT role_id FROM roles WHERE role_name = ? LIMIT 1');
    $insert = $pdo->prepare(
        "INSERT INTO users
         (user_id, role_id, full_name, email, password_hash, account_status,
          email_verified, email_verified_at, approved_at, force_password_change)
         VALUES (?, ?, ?, ?, ?, 'active', 1, UTC_TIMESTAMP(), UTC_TIMESTAMP(), 1)"
    );

    $credentials = [];
    foreach ($accounts as $account) {
        $findRole->execute([$account['role']]);
        $roleId = $findRole->fetchColumn();
        if ($roleId === false) {
            throw new RuntimeException("The {$account['role']} role is missing from the database schema.");
        }

        $password = bin2hex(random_bytes(24));
        $insert->execute([
            bootstrap_uuid_v4(),
            (int) $roleId,
            $account['name'],
            $account['email'],
            password_hash($password, PASSWORD_DEFAULT),
        ]);
        $credentials[] = ['role' => $account['name'], 'email' => $account['email'], 'password' => $password];
    }

    $pdo->commit();
    fwrite(STDOUT, "Created all three accounts. Save these temporary passwords; each account must change its password at first sign-in.\n\n");
    foreach ($credentials as $credential) {
        fwrite(STDOUT, $credential['role'] . "\n  Email: " . $credential['email'] . "\n  Temporary password: " . $credential['password'] . "\n\n");
    }
    fwrite(STDOUT, "The resident account is not linked to a homeowner record yet.\n");
} catch (Throwable $error) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    fwrite(STDERR, 'Account bootstrap failed: ' . $error->getMessage() . PHP_EOL);
    exit(1);
}
