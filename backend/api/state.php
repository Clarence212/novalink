<?php
declare(strict_types=1);

require_once __DIR__ . '/../lib/bootstrap.php';
require_once __DIR__ . '/../lib/state_repository.php';

try {
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
        json_response(['error' => 'Method not allowed.'], 405);
    }
    $pdo = requireDbConnection();

    if (($_GET['scope'] ?? '') === 'availability') {
        $month = trim((string) ($_GET['month'] ?? ''));
        if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month)) {
            json_response(['error' => 'Month must use YYYY-MM format.'], 422);
        }
        $from = $month . '-01';
        $until = (new DateTimeImmutable($from, new DateTimeZone('Asia/Manila')))->modify('+1 month')->format('Y-m-d');
        $statement = $pdo->prepare(
            "SELECT facility_id, reservation_date, start_time, end_time, time_slot
             FROM facility_reservations
             WHERE reservation_date >= ? AND reservation_date < ?
               AND status IN ('pending', 'approved')
             ORDER BY reservation_date, start_time"
        );
        $statement->execute([$from, $until]);
        $availability = [];
        foreach ($statement->fetchAll() as $reservation) {
            $range = reservation_time_range(
                $reservation['start_time'] !== null ? (string) $reservation['start_time'] : null,
                $reservation['end_time'] !== null ? (string) $reservation['end_time'] : null,
                (string) $reservation['time_slot']
            );
            $start = $range === null ? 8 * 60 : max(8 * 60, $range[0] - 60);
            $end = $range === null ? 20 * 60 : min(20 * 60, $range[1] + 60);
            $facilityId = (string) $reservation['facility_id'];
            $date = (string) $reservation['reservation_date'];
            $availability[$facilityId][$date][] = ['start' => $start, 'end' => $end];
        }
        foreach ($availability as &$facilityDays) {
            foreach ($facilityDays as &$ranges) {
                usort($ranges, static fn (array $left, array $right): int => $left['start'] <=> $right['start']);
                $merged = [];
                foreach ($ranges as $range) {
                    $last = count($merged) - 1;
                    if ($last >= 0 && $range['start'] <= $merged[$last]['end']) {
                        $merged[$last]['end'] = max($merged[$last]['end'], $range['end']);
                    } else {
                        $merged[] = $range;
                    }
                }
                $ranges = array_map(static fn (array $range): array => [
                    'start' => sprintf('%02d:%02d', intdiv($range['start'], 60), $range['start'] % 60),
                    'end' => sprintf('%02d:%02d', intdiv($range['end'], 60), $range['end'] % 60),
                ], $merged);
            }
            unset($ranges);
        }
        unset($facilityDays);
        json_response(['success' => true, 'availability' => $availability]);
    }

    if (($_GET['scope'] ?? '') === 'public') {
        json_response([
            'success' => true,
            'facilities' => fetch_facilities($pdo, false, true),
            'paymentQRCode' => fetch_payment_qr($pdo),
            'reservationDepositAmount' => (float) system_setting($pdo, 'reservation_deposit_amount', '500.00'),
        ]);
    }

    $user = require_auth($pdo);
    json_response(['success' => true, 'state' => fetch_application_state($pdo, $user)]);
} catch (Throwable $error) {
    api_exception($error);
}
