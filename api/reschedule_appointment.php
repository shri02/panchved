<?php
/**
 * Ocayur Doctor Portal - Reschedule Appointment API
 * Updates appointment_date, appointment_time, duration, and status in `appointments`
 */

if (session_status() === PHP_SESSION_NONE) {
    @session_start();
}

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    exit();
}

set_error_handler(function($errno, $errstr, $errfile, $errline) {
    if (!(error_reporting() & $errno)) {
        return false;
    }
    throw new \ErrorException($errstr, 0, $errno, $errfile, $errline);
});

mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

try {
    require_once __DIR__ . '/database.php';
    require_once __DIR__ . '/activity_logger.php';

    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'message' => 'Only POST method is allowed.']);
        exit();
    }

    $rawInput = file_get_contents('php://input');
    $input = json_decode($rawInput, true);
    if (!is_array($input)) {
        $input = $_POST;
    }

    $id = intval($input['id'] ?? $input['appointment_db_id'] ?? 0);
    $appointmentCode = trim((string)($input['appointment_id'] ?? ''));
    $appointmentDate = trim((string)($input['appointment_date'] ?? ''));
    $startTimeRaw = trim((string)($input['start_time'] ?? ''));
    $endTimeRaw = trim((string)($input['end_time'] ?? ''));
    $combinedTime = trim((string)($input['appointment_time'] ?? ''));

    if ($id <= 0 && $appointmentCode === '') {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Appointment ID is required.']);
        exit();
    }

    if ($appointmentDate === '' || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $appointmentDate)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Valid appointment date (YYYY-MM-DD) is required.']);
        exit();
    }

    if ($combinedTime === '') {
        if ($startTimeRaw === '' || $endTimeRaw === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Start time and end time are required.']);
            exit();
        }
        $sTs = strtotime($startTimeRaw);
        $eTs = strtotime($endTimeRaw);
        $startFormatted = ($sTs !== false) ? date('g:i A', $sTs) : $startTimeRaw;
        $endFormatted = ($eTs !== false) ? date('g:i A', $eTs) : $endTimeRaw;
        $combinedTime = $startFormatted . ' - ' . $endFormatted;
    }

    // Calculate duration
    $duration = '45 mins';
    $parts = preg_split('/\s*(?:-|–|—|\bto\b|\btill\b)\s*/i', $combinedTime);
    if (count($parts) >= 2) {
        $sStr = trim($parts[0]);
        $eStr = trim($parts[1]);
        if (!preg_match('/[a-z]/i', $sStr) && preg_match('/([ap]m)/i', $eStr, $m)) {
            $sStr .= ' ' . $m[1];
        }
        $sTime = strtotime($sStr);
        $eTime = strtotime($eStr);
        if ($sTime !== false && $eTime !== false) {
            if ($eTime <= $sTime) {
                $eTime += 86400;
            }
            $mins = (int)round(($eTime - $sTime) / 60);
            if ($mins > 0 && $mins <= 720) {
                $duration = $mins . ' mins';
            }
        }
    }

    // Fetch existing appointment for audit log
    $chkSql = $id > 0
        ? "SELECT id, appointment_id, patient_id, patient_name, doctor_id, doctor_name, appointment_date, appointment_time FROM `appointments` WHERE `id` = ? LIMIT 1"
        : "SELECT id, appointment_id, patient_id, patient_name, doctor_id, doctor_name, appointment_date, appointment_time FROM `appointments` WHERE `appointment_id` = ? LIMIT 1";
    $chkStmt = mysqli_prepare($connection1, $chkSql);
    if ($id > 0) {
        mysqli_stmt_bind_param($chkStmt, "i", $id);
    } else {
        mysqli_stmt_bind_param($chkStmt, "s", $appointmentCode);
    }
    mysqli_stmt_execute($chkStmt);
    $chkRes = mysqli_stmt_get_result($chkStmt);
    $existing = mysqli_fetch_assoc($chkRes);
    mysqli_stmt_close($chkStmt);

    if (!$existing) {
        http_response_code(404);
        echo json_encode(['success' => false, 'message' => 'Appointment not found.']);
        exit();
    }

    $targetId = intval($existing['id']);
    $appCode = $existing['appointment_id'] ?: ('#' . $targetId);
    $pName = $existing['patient_name'] ?: 'Patient';
    $docId = intval($input['doctor_id'] ?? $existing['doctor_id'] ?? 0);
    $docName = trim((string)($input['doctor_name'] ?? $existing['doctor_name'] ?? 'Doctor'));

    $updStmt = mysqli_prepare($connection1, "UPDATE `appointments` SET `appointment_date` = ?, `appointment_time` = ?, `duration` = ?, `status` = 'Scheduled', `updated_at` = NOW() WHERE `id` = ?");
    mysqli_stmt_bind_param($updStmt, "sssi", $appointmentDate, $combinedTime, $duration, $targetId);
    mysqli_stmt_execute($updStmt);
    mysqli_stmt_close($updStmt);

    recordActivity($connection1, [
        'actor_type' => 'Doctor',
        'actor_id' => $docId > 0 ? $docId : null,
        'actor_name' => $docName,
        'module' => 'Consultation',
        'action' => 'consultation.rescheduled',
        'entity_type' => 'Consultation',
        'entity_id' => (string)$targetId,
        'entity_name' => $appCode,
        'description' => "Dr. {$docName} rescheduled consultation {$appCode} for {$pName} to {$appointmentDate} at {$combinedTime}",
        'old_values' => [
            'appointment_date' => $existing['appointment_date'],
            'appointment_time' => $existing['appointment_time']
        ],
        'new_values' => [
            'appointment_date' => $appointmentDate,
            'appointment_time' => $combinedTime,
            'duration' => $duration
        ]
    ]);

    echo json_encode([
        'success' => true,
        'message' => 'Appointment rescheduled successfully!',
        'appointment' => [
            'id' => $targetId,
            'appointment_id' => $appCode,
            'appointment_date' => $appointmentDate,
            'appointment_time' => $combinedTime,
            'duration' => $duration,
            'status' => 'Scheduled'
        ]
    ], JSON_UNESCAPED_UNICODE);
} catch (mysqli_sql_exception $e) {
    if (!headers_sent()) {
        header('Content-Type: application/json; charset=utf-8');
        http_response_code(500);
    }
    echo json_encode([
        'success' => false,
        'message' => 'Database error: ' . $e->getMessage(),
        'error_type' => 'mysqli_sql_exception',
        'error_code' => $e->getCode(),
        'sqlstate' => method_exists($e, 'getSqlState') ? $e->getSqlState() : null,
        'error_details' => $e->getMessage()
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    if (!headers_sent()) {
        header('Content-Type: application/json; charset=utf-8');
        http_response_code(500);
    }
    echo json_encode([
        'success' => false,
        'message' => 'Server error: ' . $e->getMessage(),
        'error_type' => get_class($e),
        'error_code' => $e->getCode(),
        'sqlstate' => null,
        'error_details' => $e->getMessage()
    ], JSON_UNESCAPED_UNICODE);
}
