<?php
declare(strict_types=1);

function system_setting(PDO $pdo, string $key, string $default): string
{
    $statement = $pdo->prepare('SELECT setting_value FROM system_settings WHERE setting_key = ? LIMIT 1');
    $statement->execute([$key]);
    $value = $statement->fetchColumn();
    return $value === false ? $default : (string) $value;
}

function enhanced_notifications_available(PDO $pdo): bool
{
    return database_has_columns($pdo, 'notifications', [
        'recipient_name', 'notification_category', 'in_app_visible', 'read_at',
        'retry_count', 'last_attempt_at',
    ]) && database_has_columns($pdo, 'notification_preferences', [
        'user_id', 'notification_category', 'email_enabled', 'in_app_enabled',
    ]);
}

function account_lifecycle_available(PDO $pdo): bool
{
    return database_has_columns($pdo, 'users', ['archived_at', 'anonymized_at'])
        && str_contains(database_column_type($pdo, 'users', 'account_status'), "'archived'");
}

function permanent_account_deletion_available(PDO $pdo): bool
{
    if (!account_lifecycle_available($pdo)) {
        return false;
    }
    try {
        $statement = $pdo->prepare('SELECT COUNT(*) FROM schema_migrations WHERE migration_id = ?');
        $statement->execute(['011_permanent_account_removal']);
        return (int) $statement->fetchColumn() === 1;
    } catch (Throwable) {
        return false;
    }
}

function notification_categories(): array
{
    return ['account', 'announcements', 'payments', 'reservations', 'concerns', 'records', 'general'];
}

function concern_messages_available(PDO $pdo): bool
{
    $columns = [
        'message_id', 'concern_id', 'sender_user_id', 'sender_role', 'message_text', 'sent_at',
    ];
    if (database_has_columns($pdo, 'concern_messages', $columns)) {
        return true;
    }

    // Provision the additive chat table on demand so an unapplied manual migration
    // cannot prevent the rest of the resident and admin data from loading.
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS concern_messages (
          message_id CHAR(36) PRIMARY KEY,
          concern_id CHAR(36) NOT NULL,
          sender_user_id CHAR(36) NULL,
          sender_role ENUM('resident', 'admin') NOT NULL,
          message_text TEXT NOT NULL,
          sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT fk_concern_messages_concern FOREIGN KEY (concern_id) REFERENCES concerns(concern_id) ON DELETE CASCADE,
          CONSTRAINT fk_concern_messages_sender FOREIGN KEY (sender_user_id) REFERENCES users(user_id) ON DELETE SET NULL,
          INDEX idx_concern_messages_thread (concern_id, sent_at)
        ) ENGINE=InnoDB");
        if (!database_has_columns($pdo, 'concern_messages', $columns)) {
            return false;
        }

        $pdo->exec("INSERT INTO concern_messages (message_id, concern_id, sender_user_id, sender_role, message_text, sent_at)
          SELECT UUID(), c.concern_id, c.submitted_by_user_id, 'resident', c.description, c.submitted_at
          FROM concerns c
          WHERE NOT EXISTS (
            SELECT 1 FROM concern_messages cm WHERE cm.concern_id = c.concern_id
              AND cm.sender_role = 'resident' AND cm.message_text = c.description AND cm.sent_at = c.submitted_at
          )");
        $pdo->exec("INSERT INTO concern_messages (message_id, concern_id, sender_user_id, sender_role, message_text, sent_at)
          SELECT UUID(), c.concern_id, c.responded_by_user_id, 'admin', c.admin_response, COALESCE(c.responded_at, c.updated_at)
          FROM concerns c
          WHERE c.admin_response IS NOT NULL AND c.admin_response <> ''
            AND NOT EXISTS (
              SELECT 1 FROM concern_messages cm WHERE cm.concern_id = c.concern_id
                AND cm.sender_role = 'admin' AND cm.message_text = c.admin_response
                AND cm.sent_at = COALESCE(c.responded_at, c.updated_at)
            )");
        try {
            $migration = $pdo->prepare("INSERT INTO schema_migrations (migration_id) VALUES ('015_concern_ticket_chat') ON DUPLICATE KEY UPDATE migration_id = VALUES(migration_id)");
            $migration->execute();
        } catch (Throwable) {
            // The table remains usable in older installs that lack migration tracking.
        }
    } catch (Throwable $error) {
        error_log('NovaLink concern conversation schema could not be provisioned: ' . $error->getMessage());
        return false;
    }

    return database_has_columns($pdo, 'concern_messages', $columns);
}

function ensure_current_month_dues(PDO $pdo): int
{
    $billingMonth = gmdate('Y-m-01');
    $amount = max(0.01, (float) system_setting($pdo, 'monthly_due_amount', '1500.00'));
    $configuredDay = max(1, min(31, (int) system_setting($pdo, 'monthly_due_day', '15')));
    $daysInMonth = (int) (new DateTimeImmutable($billingMonth, new DateTimeZone('UTC')))->format('t');
    $dueDay = min($configuredDay, $daysInMonth);
    $dueDate = substr($billingMonth, 0, 8) . str_pad((string) $dueDay, 2, '0', STR_PAD_LEFT);
    $insert = $pdo->prepare(
        "INSERT INTO dues (dues_id, homeowner_id, billing_month, amount_due, due_date)
         SELECT UUID(), homeowner_id, ?, ?, ? FROM homeowners WHERE record_status = 'active'
         ON DUPLICATE KEY UPDATE dues_id = dues_id"
    );
    $insert->execute([$billingMonth, $amount, $dueDate]);
    return $insert->rowCount();
}

function refresh_financial_state(PDO $pdo): void
{
    ensure_current_month_dues($pdo);
    $penalty = (float) system_setting($pdo, 'monthly_penalty_amount', '200.00');
    $threshold = max(1, (int) system_setting($pdo, 'restrict_after_unpaid_months', '2'));

    $statement = $pdo->prepare(
        "UPDATE dues
         SET penalty_amount = CASE
             WHEN CURRENT_DATE() > DATE_ADD(due_date, INTERVAL 1 MONTH)
             THEN (1 + TIMESTAMPDIFF(
                 MONTH,
                 DATE_ADD(DATE_ADD(due_date, INTERVAL 1 MONTH), INTERVAL 1 DAY),
                 CURRENT_DATE()
             )) * ?
             ELSE 0
         END
         WHERE status = 'unpaid'"
    );
    $statement->execute([$penalty]);

    $restrict = $pdo->prepare(
        "INSERT INTO access_restrictions (restriction_id, homeowner_id, reason, restriction_status)
         SELECT UUID(), overdue.homeowner_id, 'Two or more overdue monthly dues', 'active'
         FROM (
             SELECT homeowner_id FROM dues
             WHERE status = 'unpaid' AND due_date < CURRENT_DATE()
             GROUP BY homeowner_id HAVING COUNT(*) >= ?
         ) overdue
         WHERE NOT EXISTS (
                SELECT 1 FROM access_restrictions ar
                WHERE ar.homeowner_id = overdue.homeowner_id AND ar.restriction_status = 'active'
         )"
    );
    $restrict->execute([$threshold]);

    $lift = $pdo->prepare(
        "UPDATE access_restrictions ar
         SET ar.restriction_status = 'lifted', ar.lifted_at = UTC_TIMESTAMP()
         WHERE ar.restriction_status = 'active'
           AND (SELECT COUNT(*) FROM dues d WHERE d.homeowner_id = ar.homeowner_id AND d.status = 'unpaid' AND d.due_date < CURRENT_DATE()) < ?"
    );
    $lift->execute([$threshold]);
}

function fetch_users(PDO $pdo): array
{
    $lifecycleColumns = account_lifecycle_available($pdo)
        ? ', u.archived_at AS archivedAt, u.anonymized_at AS anonymizedAt'
        : ', NULL AS archivedAt, NULL AS anonymizedAt';
    $rows = $pdo->query(
        "SELECT u.user_id AS id, r.role_name AS role, u.full_name AS fullName,
                u.email, u.requested_address AS requestedAddress,
                u.residency_type AS residencyType,
                u.requested_owner_name AS requestedOwnerName,
                u.requested_owner_email AS requestedOwnerEmail,
                u.account_status AS status, u.email_verified AS emailVerified,
                u.force_password_change AS forcePasswordChange, h.homeowner_id AS homeownerId,
                u.failed_login_attempts AS failedLoginAttempts, u.locked_until AS lockedUntil,
                u.last_login_at AS lastLoginAt, u.approved_at AS approvedAt,
                approver.full_name AS approvedByName, u.created_at AS createdAt,
                u.updated_at AS updatedAt{$lifecycleColumns}
         FROM users u
         JOIN roles r ON r.role_id = u.role_id
         LEFT JOIN homeowner_user_links hul ON hul.user_id = u.user_id
         LEFT JOIN homeowners h ON h.homeowner_id = hul.homeowner_id AND h.record_status = 'active'
         LEFT JOIN users approver ON approver.user_id = u.approved_by_user_id
         ORDER BY u.created_at DESC"
    )->fetchAll();

    $historyRows = $pdo->query(
        "SELECT audit.audit_id AS id, audit.entity_id AS userId, audit.action_name AS action,
                audit.before_json AS beforeJson, audit.after_json AS afterJson,
                audit.ip_address AS ipAddress, audit.user_agent AS userAgent,
                audit.created_at AS createdAt, actor.full_name AS actorName
         FROM audit_logs audit
         LEFT JOIN users actor ON actor.user_id = audit.actor_user_id
         WHERE audit.entity_type = 'user' AND audit.entity_id IS NOT NULL
         ORDER BY audit.created_at DESC
         LIMIT 1500"
    )->fetchAll();
    $historyByUser = [];
    foreach ($historyRows as $history) {
        $userId = (string) $history['userId'];
        if (!isset($historyByUser[$userId])) {
            $historyByUser[$userId] = [];
        }
        if (count($historyByUser[$userId]) >= 30) {
            continue;
        }
        $history['before'] = $history['beforeJson'] ? json_decode((string) $history['beforeJson'], true) : null;
        $history['after'] = $history['afterJson'] ? json_decode((string) $history['afterJson'], true) : null;
        unset($history['beforeJson'], $history['afterJson'], $history['userId']);
        $historyByUser[$userId][] = $history;
    }

    foreach ($rows as &$row) {
        $row['emailVerified'] = (bool) $row['emailVerified'];
        $row['forcePasswordChange'] = (bool) $row['forcePasswordChange'];
        $row['failedLoginAttempts'] = (int) $row['failedLoginAttempts'];
        $row['history'] = $historyByUser[(string) $row['id']] ?? [];
    }
    return $rows;
}

function fetch_homeowners(PDO $pdo, ?string $homeownerId = null): array
{
    $sql =
        "SELECT h.homeowner_id AS id,
                (SELECT MIN(hul.user_id) FROM homeowner_user_links hul WHERE hul.homeowner_id = h.homeowner_id) AS userId,
                (SELECT COUNT(*) FROM homeowner_user_links hul
                 JOIN users linked_user ON linked_user.user_id = hul.user_id
                 WHERE hul.homeowner_id = h.homeowner_id
                   AND linked_user.account_status IN ('pending', 'active', 'inactive')) AS linkedUserCount,
                h.owner_name AS ownerName,
                h.block_lot AS blockLot, h.street, h.contact_number AS contactNumber,
                h.email,
                h.record_status AS recordStatus,
                (SELECT COUNT(*) FROM dues d WHERE d.homeowner_id = h.homeowner_id AND d.status = 'unpaid') AS unpaidMonths,
                EXISTS(SELECT 1 FROM access_restrictions ar WHERE ar.homeowner_id = h.homeowner_id AND ar.restriction_status = 'active') AS restricted
         FROM homeowners h WHERE h.record_status = 'active'";
    $params = [];
    if ($homeownerId !== null) {
        $sql .= ' AND h.homeowner_id = ?';
        $params[] = $homeownerId;
    }
    $sql .= ' ORDER BY h.owner_name';
    $statement = $pdo->prepare($sql);
    $statement->execute($params);
    $rows = $statement->fetchAll();
    $occupants = $pdo->prepare(
        'SELECT occupant_id AS id, full_name AS fullName, relationship FROM household_occupants WHERE homeowner_id = ? ORDER BY full_name'
    );
    $linkedUsers = $pdo->prepare(
        "SELECT u.user_id AS id, u.full_name AS fullName, u.email, u.account_status AS status
         FROM homeowner_user_links hul
         JOIN users u ON u.user_id = hul.user_id
         WHERE hul.homeowner_id = ? ORDER BY u.full_name"
    );
    foreach ($rows as &$row) {
        $row['unpaidMonths'] = (int) $row['unpaidMonths'];
        $row['restricted'] = (bool) $row['restricted'];
        $row['linkedUserCount'] = (int) $row['linkedUserCount'];
        $occupants->execute([$row['id']]);
        $row['occupants'] = $occupants->fetchAll();
        $linkedUsers->execute([$row['id']]);
        $row['linkedUsers'] = $linkedUsers->fetchAll();
    }
    return $rows;
}

function fetch_vehicles(PDO $pdo, ?string $homeownerId = null, ?string $residentUserId = null, bool $includeUnattributed = false): array
{
    $sql =
        "SELECT v.vehicle_id AS id, v.homeowner_id AS homeownerId, v.submitted_by_user_id AS submittedBy,
                COALESCE(u.full_name, h.owner_name) AS residentName,
                u.email AS residentEmail,
                COALESCE(u.requested_address, NULLIF(CONCAT_WS(', ', h.block_lot, h.street), '')) AS registeredAddress,
                v.reviewed_by_user_id AS reviewedBy, v.vehicle_type AS vehicleType, v.make_model AS makeModel,
                v.plate_number AS plateNumber, v.color, v.approval_status AS approvalStatus,
                CASE WHEN v.photo_data IS NOT NULL
                     THEN CONCAT('/backend/api/files.php?vehicleId=', v.vehicle_id)
                     ELSE NULL END AS photoPath,
                v.created_at AS createdAt, v.reviewed_at AS reviewedAt
         FROM vehicles v
         LEFT JOIN users u ON u.user_id = v.submitted_by_user_id
         LEFT JOIN homeowners h ON h.homeowner_id = v.homeowner_id";
    $params = [];
    if ($residentUserId !== null) {
        $sql .= ' WHERE (v.submitted_by_user_id = ?';
        $params[] = $residentUserId;
        if ($includeUnattributed && $homeownerId !== null) {
            $sql .= ' OR (v.homeowner_id = ? AND v.submitted_by_user_id IS NULL)';
            $params[] = $homeownerId;
        }
        $sql .= ')';
    } elseif ($homeownerId !== null) {
        $sql .= ' WHERE v.homeowner_id = ?';
        $params[] = $homeownerId;
    }
    $sql .= ' ORDER BY v.created_at DESC';
    $statement = $pdo->prepare($sql);
    $statement->execute($params);
    return $statement->fetchAll();
}

function fetch_sticker_renewals(PDO $pdo, ?string $homeownerId = null, ?string $residentUserId = null, bool $includeUnattributed = false): array
{
    $sql =
        "SELECT renewal_id AS id, vehicle_id AS vehicleId, homeowner_id AS homeownerId,
                requested_by_user_id AS requestedBy, reviewed_by_user_id AS reviewedBy,
                renewal_period AS renewalPeriod, status, sticker_number AS stickerNumber,
                requested_at AS requestedAt, reviewed_at AS approvedAt
         FROM vehicle_sticker_renewals";
    $params = [];
    if ($homeownerId !== null) {
        $sql .= ' WHERE homeowner_id = ?';
        $params[] = $homeownerId;
    }
    if ($residentUserId !== null) {
        $sql .= $homeownerId !== null ? ' AND' : ' WHERE';
        $sql .= $includeUnattributed
            ? ' (requested_by_user_id = ? OR requested_by_user_id IS NULL)'
            : ' requested_by_user_id = ?';
        $params[] = $residentUserId;
    }
    $sql .= ' ORDER BY requested_at DESC';
    $statement = $pdo->prepare($sql);
    $statement->execute($params);
    return $statement->fetchAll();
}

function fetch_facilities(PDO $pdo, bool $includeInactive = false, bool $guestOnly = false): array
{
    $where = [];
    if (!$includeInactive) {
        $where[] = 'is_active = 1';
    }
    if ($guestOnly) {
        $where[] = 'guest_bookable = 1';
    }
    $sql =
        "SELECT facility_id AS id, name, description, capacity, rate_label AS rate,
                TIME_FORMAT(open_time, '%H:%i') AS openTime,
                TIME_FORMAT(close_time, '%H:%i') AS closeTime,
                reservation_buffer_minutes AS reservationBufferMinutes,
                CASE WHEN image_path IS NULL THEN NULL ELSE CONCAT('/backend/api/files.php?facilityId=', facility_id) END AS imageUrl,
                image_position_y AS imagePositionY,
                guest_bookable AS guestBookable, is_active AS isActive
         FROM facilities" . ($where ? ' WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY name';
    $rows = $pdo->query($sql)->fetchAll();
    foreach ($rows as &$row) {
        $row['capacity'] = (int) $row['capacity'];
        $row['imagePositionY'] = (int) $row['imagePositionY'];
        $row['reservationBufferMinutes'] = (int) $row['reservationBufferMinutes'];
        $row['guestBookable'] = (bool) $row['guestBookable'];
        $row['isActive'] = (bool) $row['isActive'];
    }
    return $rows;
}

function fetch_reservations(PDO $pdo, ?string $homeownerId = null, ?string $requesterEmail = null, ?string $requesterUserId = null): array
{
    $sql =
        "SELECT reservation_id AS id, facility_id AS facilityId, homeowner_id AS homeownerId,
                guest_id AS guestId, requester_type AS requesterType, requester_name AS requesterName,
                requester_email AS requesterEmail, reservation_date AS date, time_slot AS timeSlot,
                start_time AS startTime, end_time AS endTime,
                purpose, deposit_amount AS depositAmount, payment_reference AS paymentReference,
                CASE WHEN proof_stored_name IS NULL THEN NULL ELSE CONCAT('/backend/api/files.php?reservationId=', reservation_id) END AS proofImage,
                refund_reference AS refundReference,
                CASE WHEN refund_stored_name IS NULL THEN NULL ELSE CONCAT('/backend/api/files.php?reservationRefundId=', reservation_id) END AS refundProofImage,
                cancellation_reason AS cancellationReason, status,
                reviewed_by_user_id AS approvedBy, created_at AS createdAt
         FROM facility_reservations";
    $params = [];
    if ($homeownerId !== null) {
        $sql .= ' WHERE homeowner_id = ?';
        $params[] = $homeownerId;
    }
    if ($requesterEmail !== null && $requesterUserId !== null) {
        $sql .= $homeownerId !== null ? ' AND' : ' WHERE';
        $sql .= " requester_type = 'resident' AND (
                    LOWER(requester_email) = LOWER(?)
                    OR EXISTS (
                        SELECT 1 FROM audit_logs al
                        WHERE al.entity_type = 'reservation'
                          AND al.entity_id = facility_reservations.reservation_id
                          AND al.action_name = 'reservation.create'
                          AND al.actor_user_id = ?
                    )
                 )";
        $params[] = $requesterEmail;
        $params[] = $requesterUserId;
    }
    $sql .= ' ORDER BY reservation_date DESC, created_at DESC';
    $statement = $pdo->prepare($sql);
    $statement->execute($params);
    return $statement->fetchAll();
}

function reservation_time_range(?string $startTime, ?string $endTime, string $timeSlot): ?array
{
    $toMinutes = static function (?string $value): ?int {
        if ($value === null || !preg_match('/^(\d{2}):(\d{2})(?::\d{2})?$/', $value, $matches)) {
            return null;
        }
        $hour = (int) $matches[1];
        $minute = (int) $matches[2];
        return $hour <= 23 && $minute <= 59 ? $hour * 60 + $minute : null;
    };
    $start = $toMinutes($startTime);
    $end = $toMinutes($endTime);
    if ($start !== null && $end !== null && $end > $start) {
        return [$start, $end];
    }

    $parts = preg_split('/\s+-\s+/', trim($timeSlot));
    if (!is_array($parts) || count($parts) !== 2) {
        return null;
    }
    $legacyMinutes = static function (string $value): ?int {
        $date = DateTimeImmutable::createFromFormat('!g:i A', strtoupper(trim($value)), new DateTimeZone('UTC'));
        if (!$date) {
            return null;
        }
        return (int) $date->format('G') * 60 + (int) $date->format('i');
    };
    $start = $legacyMinutes($parts[0]);
    $end = $legacyMinutes($parts[1]);
    return $start !== null && $end !== null && $end > $start ? [$start, $end] : null;
}

function fetch_dues(PDO $pdo, ?string $homeownerId = null): array
{
    $sql =
        "SELECT dues_id AS id, homeowner_id AS homeownerId,
                DATE_FORMAT(billing_month, '%M %Y') AS billingMonth,
                billing_month AS billingMonthDate,
                amount_due AS amountDue, penalty_amount AS penaltyAmount,
                COALESCE((SELECT SUM(pa.amount_applied) FROM payment_allocations pa WHERE pa.dues_id = dues.dues_id), 0) AS amountApplied,
                GREATEST(0, amount_due + penalty_amount - COALESCE((SELECT SUM(pa.amount_applied) FROM payment_allocations pa WHERE pa.dues_id = dues.dues_id), 0)) AS balanceDue,
                due_date AS dueDate, status,
                CASE WHEN status = 'unpaid' THEN GREATEST(0, DATEDIFF(CURRENT_DATE(), due_date)) ELSE 0 END AS daysOverdue,
                CASE WHEN status = 'unpaid'
                           AND CURRENT_DATE() > due_date
                           AND CURRENT_DATE() <= DATE_ADD(due_date, INTERVAL 1 MONTH)
                     THEN 1 ELSE 0 END AS gracePeriodActive
         FROM dues";
    $params = [];
    if ($homeownerId !== null) {
        $sql .= ' WHERE homeowner_id = ?';
        $params[] = $homeownerId;
    }
    $sql .= ' ORDER BY billing_month ASC';
    $statement = $pdo->prepare($sql);
    $statement->execute($params);
    $rows = $statement->fetchAll();
    foreach ($rows as &$row) {
        $row['amountDue'] = (float) $row['amountDue'];
        $row['penaltyAmount'] = (float) $row['penaltyAmount'];
        $row['amountApplied'] = (float) $row['amountApplied'];
        $row['balanceDue'] = (float) $row['balanceDue'];
        $row['gracePeriodActive'] = (bool) $row['gracePeriodActive'];
        $row['displayStatus'] = $row['status'] === 'unpaid' && $row['amountApplied'] > 0.0
            ? 'partial'
            : $row['status'];
        $daysOverdue = $row['status'] === 'unpaid' && $row['balanceDue'] > 0.0
            ? (int) $row['daysOverdue']
            : 0;
        $row['daysOverdue'] = $daysOverdue;
        $row['agingBucket'] = match (true) {
            $daysOverdue <= 0 => 'Current',
            $daysOverdue <= 30 => '1-30 days',
            $daysOverdue <= 60 => '31-60 days',
            $daysOverdue <= 90 => '61-90 days',
            default => '90+ days',
        };
    }
    return $rows;
}

function fetch_payments(PDO $pdo, ?string $homeownerId = null): array
{
    $sql =
        "SELECT p.payment_id AS id, p.homeowner_id AS homeownerId, p.submitted_by_user_id AS submittedBy,
                p.validated_by_user_id AS validatedBy, p.amount_paid AS amountPaid,
                unallocated_amount AS unallocatedAmount,
                payment_reference AS paymentReference,
                CONCAT('/backend/api/files.php?paymentId=', p.payment_id) AS proofImage,
                CONCAT('/backend/api/receipt.php?paymentId=', p.payment_id) AS receiptUrl,
                p.validation_status AS validationStatus, p.payment_date AS paymentDate,
                p.validated_at AS validatedAt, p.created_at AS createdAt,
                h.owner_name AS homeownerName, h.block_lot AS blockLot,
                validator.full_name AS validatorName,
                submitter.full_name AS submitterName
         FROM payments p
         JOIN homeowners h ON h.homeowner_id = p.homeowner_id
         LEFT JOIN users validator ON validator.user_id = p.validated_by_user_id
         LEFT JOIN users submitter ON submitter.user_id = p.submitted_by_user_id";
    $params = [];
    if ($homeownerId !== null) {
        $sql .= ' WHERE p.homeowner_id = ?';
        $params[] = $homeownerId;
    }
    $sql .= ' ORDER BY p.created_at DESC';
    $statement = $pdo->prepare($sql);
    $statement->execute($params);
    $rows = $statement->fetchAll();
    if (!$rows) {
        return [];
    }
    $paymentIds = array_column($rows, 'id');
    $placeholders = implode(',', array_fill(0, count($paymentIds), '?'));
    $allocationStatement = $pdo->prepare(
        "SELECT pa.payment_id AS paymentId, pa.dues_id AS duesId,
                DATE_FORMAT(d.billing_month, '%M %Y') AS billingMonth,
                pa.amount_applied AS amountApplied
         FROM payment_allocations pa
         JOIN dues d ON d.dues_id = pa.dues_id
         WHERE pa.payment_id IN ({$placeholders})
         ORDER BY d.billing_month"
    );
    $allocationStatement->execute($paymentIds);
    $allocationsByPayment = [];
    foreach ($allocationStatement->fetchAll() as $allocation) {
        $paymentId = (string) $allocation['paymentId'];
        unset($allocation['paymentId']);
        $allocation['amountApplied'] = (float) $allocation['amountApplied'];
        $allocationsByPayment[$paymentId][] = $allocation;
    }
    $auditStatement = $pdo->prepare(
        "SELECT entity_id AS paymentId, action_name AS action, after_json AS afterJson,
                created_at AS createdAt
         FROM audit_logs
         WHERE entity_type = 'payment' AND entity_id IN ({$placeholders})
           AND action_name IN ('payment.reject', 'payment.resubmit')
         ORDER BY created_at DESC, audit_id DESC"
    );
    $auditStatement->execute($paymentIds);
    $auditsByPayment = [];
    foreach ($auditStatement->fetchAll() as $audit) {
        $auditsByPayment[(string) $audit['paymentId']][] = $audit;
    }
    foreach ($rows as &$row) {
        $row['amountPaid'] = (float) $row['amountPaid'];
        $row['unallocatedAmount'] = (float) $row['unallocatedAmount'];
        $row['allocations'] = $allocationsByPayment[(string) $row['id']] ?? [];
        $row['amountAllocated'] = array_reduce(
            $row['allocations'],
            static fn(float $sum, array $allocation): float => $sum + $allocation['amountApplied'],
            0.0
        );
        $row['rejectionReason'] = null;
        $row['resubmissionCount'] = 0;
        $row['lastResubmittedAt'] = null;
        foreach ($auditsByPayment[(string) $row['id']] ?? [] as $audit) {
            $details = $audit['afterJson'] ? json_decode((string) $audit['afterJson'], true) : [];
            if ($audit['action'] === 'payment.reject' && $row['rejectionReason'] === null) {
                $row['rejectionReason'] = is_array($details) ? ($details['reason'] ?? null) : null;
            }
            if ($audit['action'] === 'payment.resubmit') {
                $row['resubmissionCount']++;
                $row['lastResubmittedAt'] ??= $audit['createdAt'];
            }
        }
    }
    return $rows;
}

function visitor_passes_available(PDO $pdo): bool
{
    static $available = null;
    if ($available !== null) {
        return $available;
    }
    $requiredColumns = [
        'visitor_pass_id', 'pass_code', 'homeowner_id', 'created_by_user_id',
        'visitor_name', 'contact_number', 'purpose', 'vehicle_plate', 'visit_date',
        'pass_status', 'visitor_log_id', 'redeemed_by_user_id', 'redeemed_at',
        'cancelled_at', 'created_at',
    ];
    $placeholders = implode(',', array_fill(0, count($requiredColumns), '?'));
    $statement = $pdo->prepare(
        "SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'visitor_passes'
           AND COLUMN_NAME IN ({$placeholders})"
    );
    $statement->execute($requiredColumns);
    $available = (int) $statement->fetchColumn() === count($requiredColumns);
    return $available;
}

function visitor_id_scanning_available(PDO $pdo): bool
{
    return database_has_columns($pdo, 'visitor_logs', [
        'identity_document_type', 'identity_document_number', 'identity_address',
    ]);
}

function fetch_visitor_logs(PDO $pdo): array
{
    $idColumns = visitor_id_scanning_available($pdo)
        ? 'v.identity_document_type AS identityDocumentType,
           v.identity_document_number AS identityDocumentNumber,
           v.identity_address AS identityAddress'
        : 'NULL AS identityDocumentType, NULL AS identityDocumentNumber, NULL AS identityAddress';
    $passColumns = visitor_passes_available($pdo)
        ? "CASE WHEN vp.visitor_pass_id IS NULL THEN 'gate_entry' ELSE 'resident_pass' END AS entrySource,
           h.owner_name AS hostName, h.block_lot AS hostBlockLot"
        : "'gate_entry' AS entrySource, NULL AS hostName, NULL AS hostBlockLot";
    $passJoins = visitor_passes_available($pdo)
        ? ' LEFT JOIN visitor_passes vp ON vp.visitor_log_id = v.visitor_log_id
            LEFT JOIN homeowners h ON h.homeowner_id = vp.homeowner_id'
        : '';
    return $pdo->query(
        "SELECT v.visitor_log_id AS id, v.visitor_name AS visitorName,
                v.contact_number AS contactNumber, v.purpose,
                v.destination_address AS destinationAddress, v.vehicle_plate AS vehiclePlate,
                {$idColumns},
                v.entry_time AS entryTime, v.exit_time AS exitTime,
                DATE_FORMAT(DATE_ADD(v.entry_time, INTERVAL 8 HOUR), '%Y-%m-%d') AS entryDate,
                DATE_FORMAT(DATE_ADD(v.entry_time, INTERVAL 8 HOUR), '%b %e, %Y %l:%i %p') AS entryTimeDisplay,
                CASE WHEN v.exit_time IS NULL THEN NULL
                     ELSE DATE_FORMAT(DATE_ADD(v.exit_time, INTERVAL 8 HOUR), '%b %e, %Y %l:%i %p') END AS exitTimeDisplay,
                v.recorded_by_user_id AS recordedBy, {$passColumns}
         FROM visitor_logs v{$passJoins}
         ORDER BY v.entry_time DESC LIMIT 2000"
    )->fetchAll();
}

function fetch_visitor_passes(PDO $pdo, string $homeownerId, string $residentUserId, bool $includeUnattributed = false): array
{
    if (!visitor_passes_available($pdo)) {
        return [];
    }
    $statement = $pdo->prepare(
        "SELECT vp.visitor_pass_id AS id, vp.pass_code AS passCode, vp.homeowner_id AS homeownerId,
                vp.visitor_name AS visitorName, vp.contact_number AS contactNumber, vp.purpose,
                vp.vehicle_plate AS vehiclePlate, vp.visit_date AS visitDate,
                CASE WHEN vp.pass_status IN ('active', 'used')
                          AND vp.visit_date < DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))
                     THEN 'expired' ELSE vp.pass_status END AS status,
                vp.visitor_log_id AS visitorLogId, vp.redeemed_at AS redeemedAt,
                vp.cancelled_at AS cancelledAt, vp.created_at AS createdAt,
                vl.exit_time AS exitTime
         FROM visitor_passes vp
         LEFT JOIN visitor_logs vl ON vl.visitor_log_id = vp.visitor_log_id
         WHERE vp.homeowner_id = ?
           AND (vp.created_by_user_id = ?" . ($includeUnattributed ? ' OR vp.created_by_user_id IS NULL' : '') . ")
         ORDER BY vp.created_at DESC LIMIT 250"
    );
    $statement->execute([$homeownerId, $residentUserId]);
    return $statement->fetchAll();
}

function fetch_concerns(PDO $pdo, ?string $homeownerId = null, ?string $residentUserId = null, bool $includeUnattributed = false): array
{
    $sql =
        "SELECT concern_id AS id, homeowner_id AS homeownerId, submitted_by_user_id AS submittedBy,
                responded_by_user_id AS respondedBy, concern_type AS concernType, subject,
                description, status, admin_response AS adminResponse,
                submitted_at AS submittedAt, responded_at AS respondedAt, updated_at AS updatedAt
         FROM concerns";
    $params = [];
    if ($homeownerId !== null) {
        $sql .= ' WHERE homeowner_id = ?';
        $params[] = $homeownerId;
    }
    if ($residentUserId !== null) {
        $sql .= $homeownerId !== null ? ' AND' : ' WHERE';
        $sql .= $includeUnattributed
            ? ' (submitted_by_user_id = ? OR submitted_by_user_id IS NULL)'
            : ' submitted_by_user_id = ?';
        $params[] = $residentUserId;
    }
    $sql .= ' ORDER BY updated_at DESC, submitted_at DESC';
    $statement = $pdo->prepare($sql);
    $statement->execute($params);
    $concerns = $statement->fetchAll();
    if (!$concerns) {
        return [];
    }

    $threads = [];
    if (concern_messages_available($pdo)) {
        $ids = array_column($concerns, 'id');
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $messages = $pdo->prepare(
            "SELECT message_id AS id, concern_id AS concernId, sender_user_id AS senderId,
                    sender_role AS senderRole, message_text AS message, sent_at AS sentAt
             FROM concern_messages WHERE concern_id IN ({$placeholders}) ORDER BY sent_at, message_id"
        );
        $messages->execute($ids);
        foreach ($messages->fetchAll() as $message) {
            $threads[$message['concernId']][] = $message;
        }
    }
    foreach ($concerns as &$concern) {
        $concern['messages'] = $threads[$concern['id']] ?? [];
        // Keep old concern records readable before the chat migration is applied.
        if (!$concern['messages']) {
            $concern['messages'][] = [
                'id' => 'initial-' . $concern['id'],
                'concernId' => $concern['id'],
                'senderId' => $concern['submittedBy'],
                'senderRole' => 'resident',
                'message' => $concern['description'],
                'sentAt' => $concern['submittedAt'],
            ];
            if ($concern['adminResponse']) {
                $concern['messages'][] = [
                    'id' => 'legacy-' . $concern['id'],
                    'concernId' => $concern['id'],
                    'senderId' => $concern['respondedBy'],
                    'senderRole' => 'admin',
                    'message' => $concern['adminResponse'],
                    'sentAt' => $concern['respondedAt'] ?: $concern['submittedAt'],
                ];
            }
        }
    }
    unset($concern);
    return $concerns;
}

function fetch_announcements(PDO $pdo, bool $includeNonPublished = false): array
{
    $where = $includeNonPublished ? '' : " WHERE status = 'published'";
    return $pdo->query(
        "SELECT announcement_id AS id, posted_by_user_id AS postedBy, title, content,
                priority, status, COALESCE(published_at, created_at) AS datePosted
         FROM announcements{$where} ORDER BY COALESCE(published_at, created_at) DESC"
    )->fetchAll();
}

function fetch_notifications(PDO $pdo): array
{
    if (!enhanced_notifications_available($pdo)) {
        return $pdo->query(
            "SELECT notification_id AS id, recipient_email AS `to`, subject, message_text AS body,
                    notification_type AS type, 'general' AS category,
                    delivery_status AS status, COALESCE(sent_at, created_at) AS sentAt,
                    failure_reason AS failureReason, 0 AS retryCount, created_at AS createdAt
             FROM notifications ORDER BY created_at DESC LIMIT 500"
        )->fetchAll();
    }
    return $pdo->query(
        "SELECT notification_id AS id, recipient_email AS `to`, recipient_name AS recipientName,
                notification_type AS type, notification_category AS category, subject,
                message_text AS body, delivery_status AS status,
                COALESCE(sent_at, last_attempt_at, created_at) AS sentAt,
                failure_reason AS failureReason, retry_count AS retryCount,
                last_attempt_at AS lastAttemptAt, created_at AS createdAt
         FROM notifications ORDER BY created_at DESC LIMIT 500"
    )->fetchAll();
}

function fetch_user_notifications(PDO $pdo, string $userId): array
{
    if (!enhanced_notifications_available($pdo)) {
        return [];
    }
    $statement = $pdo->prepare(
        "SELECT notification_id AS id, notification_type AS type,
                notification_category AS category, subject, message_text AS body,
                delivery_status AS emailStatus, read_at AS readAt, created_at AS createdAt
         FROM notifications
         WHERE recipient_user_id = ? AND in_app_visible = 1
         ORDER BY created_at DESC LIMIT 100"
    );
    $statement->execute([$userId]);
    return $statement->fetchAll();
}

function fetch_notification_preferences(PDO $pdo, string $userId): array
{
    $preferences = [];
    foreach (notification_categories() as $category) {
        $preferences[$category] = [
            'emailEnabled' => true,
            'inAppEnabled' => true,
            'required' => $category === 'account',
        ];
    }
    if (!enhanced_notifications_available($pdo)) {
        return $preferences;
    }
    $statement = $pdo->prepare(
        'SELECT notification_category, email_enabled, in_app_enabled
         FROM notification_preferences WHERE user_id = ?'
    );
    $statement->execute([$userId]);
    foreach ($statement->fetchAll() as $row) {
        $category = (string) $row['notification_category'];
        if (!isset($preferences[$category]) || $category === 'account') {
            continue;
        }
        $preferences[$category]['emailEnabled'] = (bool) $row['email_enabled'];
        $preferences[$category]['inAppEnabled'] = (bool) $row['in_app_enabled'];
    }
    return $preferences;
}

function fetch_payment_qr(PDO $pdo): array
{
    $row = $pdo->query(
        "SELECT provider, account_name AS gcashName, account_number AS gcashNumber,
                CASE WHEN qr_image_path IS NULL THEN NULL ELSE '/backend/api/files.php?type=payment-qr' END AS imagePath
         FROM payment_qr_codes WHERE is_active = 1 ORDER BY updated_at DESC LIMIT 1"
    )->fetch();
    return $row ?: ['provider' => 'GCash', 'gcashName' => 'Not configured', 'gcashNumber' => '', 'imagePath' => null];
}

function fetch_login_slides(PDO $pdo): array
{
    $rows = $pdo->query(
        "SELECT setting_key, setting_value FROM system_settings
         WHERE LEFT(setting_key, 12) = 'login_slide_'"
    )->fetchAll();
    $slides = [];
    foreach ($rows as $row) {
        $id = substr((string) $row['setting_key'], 12);
        [$sortOrder, $storedName] = array_pad(explode('|', (string) $row['setting_value'], 2), 2, '');
        if ($id === '' || $storedName === '') {
            continue;
        }
        $slides[] = [
            'id' => $id,
            'imagePath' => '/backend/api/files.php?loginSlideId=' . rawurlencode($id),
            'sortOrder' => (int) $sortOrder,
        ];
    }
    usort($slides, static fn (array $left, array $right): int => [$left['sortOrder'], $left['id']] <=> [$right['sortOrder'], $right['id']]);
    return $slides;
}

function fetch_application_state(PDO $pdo, array $user): array
{
    refresh_financial_state($pdo);
    $role = $user['role'];
    $homeownerId = $role === 'resident' ? ($user['homeownerId'] ?: '__unlinked__') : null;
    $visitorPassesReady = visitor_passes_available($pdo);
    $state = [
        'users' => $role === 'admin' ? fetch_users($pdo) : [],
        'homeowners' => $role === 'admin' ? fetch_homeowners($pdo) : ($role === 'resident' ? fetch_homeowners($pdo, $homeownerId) : []),
        'vehicles' => $role === 'admin' ? fetch_vehicles($pdo) : ($role === 'resident' ? fetch_vehicles($pdo, $homeownerId, $user['id'], ($user['residencyType'] ?? 'homeowner') === 'homeowner') : []),
        'reservations' => $role === 'admin' ? fetch_reservations($pdo) : ($role === 'resident' ? fetch_reservations($pdo, $homeownerId, $user['email'], $user['id']) : []),
        'dues' => $role === 'admin' ? fetch_dues($pdo) : ($role === 'resident' ? fetch_dues($pdo, $homeownerId) : []),
        'payments' => $role === 'admin' ? fetch_payments($pdo) : ($role === 'resident' ? fetch_payments($pdo, $homeownerId) : []),
        'visitorLogs' => in_array($role, ['admin', 'security'], true) ? fetch_visitor_logs($pdo) : [],
        'visitorPasses' => $role === 'resident' && $visitorPassesReady ? fetch_visitor_passes($pdo, $homeownerId, $user['id'], ($user['residencyType'] ?? 'homeowner') === 'homeowner') : [],
        'visitorPassesReady' => $visitorPassesReady,
        'visitorIdScanReady' => in_array($role, ['admin', 'security'], true) && visitor_id_scanning_available($pdo),
        'concerns' => $role === 'admin' ? fetch_concerns($pdo) : ($role === 'resident' ? fetch_concerns($pdo, $homeownerId, $user['id'], ($user['residencyType'] ?? 'homeowner') === 'homeowner') : []),
        'concernChatReady' => concern_messages_available($pdo),
        'announcements' => fetch_announcements($pdo, $role === 'admin'),
        'stickerRenewals' => $role === 'admin' ? fetch_sticker_renewals($pdo) : ($role === 'resident' ? fetch_sticker_renewals($pdo, $homeownerId, $user['id'], ($user['residencyType'] ?? 'homeowner') === 'homeowner') : []),
        'facilities' => fetch_facilities($pdo, $role === 'admin'),
        'loginSlides' => fetch_login_slides($pdo),
        'emailLog' => $role === 'admin' ? fetch_notifications($pdo) : [],
        'notifications' => fetch_user_notifications($pdo, $user['id']),
        'notificationPreferences' => fetch_notification_preferences($pdo, $user['id']),
        'notificationPreferencesReady' => enhanced_notifications_available($pdo),
        'accountLifecycleReady' => account_lifecycle_available($pdo),
        'accountPermanentDeleteReady' => permanent_account_deletion_available($pdo),
        'paymentQRCode' => $role === 'resident' || $role === 'admin' ? fetch_payment_qr($pdo) : [],
        'reservationDepositAmount' => (float) system_setting($pdo, 'reservation_deposit_amount', '500.00'),
        'duesSettings' => $role === 'resident' || $role === 'admin' ? [
            'monthlyDueAmount' => (float) system_setting($pdo, 'monthly_due_amount', '1500.00'),
            'monthlyDueDay' => (int) system_setting($pdo, 'monthly_due_day', '15'),
            'monthlyPenaltyAmount' => (float) system_setting($pdo, 'monthly_penalty_amount', '200.00'),
            'restrictAfterUnpaidMonths' => (int) system_setting($pdo, 'restrict_after_unpaid_months', '2'),
        ] : [],
        'stickerRenewalPeriod' => system_setting($pdo, 'sticker_renewal_period', gmdate('Y') . '-' . ((int) gmdate('Y') + 1)),
    ];
    return $state;
}
