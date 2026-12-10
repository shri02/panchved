<?php
/**
 * Ocayur Doctor Portal - Dashboard Alerts API
 * Returns upcoming consultations, upcoming enrolled workshops, and unread patient messages.
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    exit();
}

if (session_status() === PHP_SESSION_NONE && !headers_sent()) {
    session_start();
}

set_error_handler(function ($errno, $errstr, $errfile, $errline) {
    if (!(error_reporting() & $errno)) {
        return false;
    }
    throw new \ErrorException($errstr, 0, $errno, $errfile, $errline);
});

mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

try {
    require_once __DIR__ . '/database.php';

    if (!isset($connection1) || !($connection1 instanceof mysqli)) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Database connection unavailable.']);
        exit();
    }

    date_default_timezone_set('Asia/Kolkata');
    @mysqli_query($connection1, "SET time_zone = '+05:30'");

    $doctorId = $_GET['doctor_id'] ?? $_SESSION['doctor_id'] ?? null;
    $phone = trim((string)($_GET['phone'] ?? ''));
    $email = trim((string)($_GET['email'] ?? ''));

    $cleanPhone = function ($p) {
        $d = preg_replace('/\D/', '', (string)$p);
        if (strlen($d) > 10 && substr($d, 0, 2) === '91') {
            $d = substr($d, 2);
        }
        return $d;
    };

    $doctor = null;
    if (!empty($doctorId)) {
        $stmt = mysqli_prepare($connection1, "SELECT id, doctorid, full_name, phone_number, email FROM doctors WHERE id = ? OR doctorid = ? LIMIT 1");
        mysqli_stmt_bind_param($stmt, "is", $doctorId, $doctorId);
        mysqli_stmt_execute($stmt);
        $doctor = mysqli_fetch_assoc(mysqli_stmt_get_result($stmt));
        mysqli_stmt_close($stmt);
    } elseif ($phone !== '') {
        $cp = $cleanPhone($phone);
        $stmt = mysqli_prepare($connection1, "SELECT id, doctorid, full_name, phone_number, email FROM doctors WHERE phone_number = ? OR phone_number = ? LIMIT 1");
        mysqli_stmt_bind_param($stmt, "ss", $phone, $cp);
        mysqli_stmt_execute($stmt);
        $doctor = mysqli_fetch_assoc(mysqli_stmt_get_result($stmt));
        mysqli_stmt_close($stmt);
    } elseif ($email !== '') {
        $stmt = mysqli_prepare($connection1, "SELECT id, doctorid, full_name, phone_number, email FROM doctors WHERE email = ? LIMIT 1");
        mysqli_stmt_bind_param($stmt, "s", $email);
        mysqli_stmt_execute($stmt);
        $doctor = mysqli_fetch_assoc(mysqli_stmt_get_result($stmt));
        mysqli_stmt_close($stmt);
    }

    if (!$doctor) {
        http_response_code(401);
        echo json_encode(['success' => false, 'unauthorized' => true, 'message' => 'Unauthorized: Doctor session required.']);
        exit();
    }

    $docId = (int)$doctor['id'];
    $docPhone = trim((string)($doctor['phone_number'] ?? ''));
    $docCleanPhone = $cleanPhone($docPhone);
    $docEmail = trim((string)($doctor['email'] ?? ''));

    $tableExists = function ($table) use ($connection1) {
        $safe = mysqli_real_escape_string($connection1, $table);
        $res = mysqli_query($connection1, "SHOW TABLES LIKE '{$safe}'");
        return $res && mysqli_num_rows($res) > 0;
    };

    // 1. Upcoming Consultations
    $upcomingConsultations = [];
    if ($tableExists('appointments')) {
        $cSql = "SELECT id, appointment_id, patient_name, appointment_date, appointment_time, status
                 FROM appointments
                 WHERE doctor_id = ?
                   AND appointment_date >= CURDATE()
                   AND COALESCE(status, 'Scheduled') NOT IN ('Cancelled', 'Completed', 'No Show')
                 ORDER BY appointment_date ASC, id ASC
                 LIMIT 5";
        $cStmt = mysqli_prepare($connection1, $cSql);
        mysqli_stmt_bind_param($cStmt, "i", $docId);
        mysqli_stmt_execute($cStmt);
        $cRes = mysqli_stmt_get_result($cStmt);
        while ($row = mysqli_fetch_assoc($cRes)) {
            $upcomingConsultations[] = [
                'id' => (int)$row['id'],
                'appointment_id' => $row['appointment_id'] ?: ('APT-' . $row['id']),
                'patient_name' => $row['patient_name'] ?: 'Patient',
                'date' => $row['appointment_date'],
                'time' => $row['appointment_time'] ?: '',
                'status' => $row['status'] ?: 'Scheduled'
            ];
        }
        mysqli_stmt_close($cStmt);
    }

    // 2. Upcoming Workshops (enrolled)
    $upcomingWorkshops = [];
    if ($tableExists('workshops') && $tableExists('workshop_bookings')) {
        $wSql = "SELECT w.id, w.title, w.date, w.time, COALESCE(NULLIF(w.speaker, ''), w.instructor, '') AS speaker_name
                 FROM workshop_bookings b
                 INNER JOIN workshops w ON (w.id = b.workshop_id OR w.workshop_id = b.workshop_id)
                 WHERE b.payment_status = 'Success'
                   AND w.date >= CURDATE()
                   AND COALESCE(w.status, '') != 'Cancelled'
                   AND (
                     b.doctor_id = ?
                     OR (? != '' AND (b.doctor_phone = ? OR b.doctor_phone = ?))
                     OR (? != '' AND b.doctor_email = ?)
                   )
                 ORDER BY w.date ASC, w.id ASC
                 LIMIT 5";
        $wStmt = mysqli_prepare($connection1, $wSql);
        mysqli_stmt_bind_param($wStmt, "isssss", $docId, $docPhone, $docPhone, $docCleanPhone, $docEmail, $docEmail);
        mysqli_stmt_execute($wStmt);
        $wRes = mysqli_stmt_get_result($wStmt);
        while ($row = mysqli_fetch_assoc($wRes)) {
            $upcomingWorkshops[] = [
                'id' => (int)$row['id'],
                'title' => $row['title'] ?: 'Workshop',
                'date' => $row['date'],
                'time' => $row['time'] ?: '',
                'speaker' => $row['speaker_name'] ?: ''
            ];
        }
        mysqli_stmt_close($wStmt);
    }

    // 3. Unread Messages from Patients
    $unreadTotal = 0;
    $unreadThreads = [];
    if ($tableExists('chat_messages')) {
        $mSql = "SELECT cm.patient_id, COALESCE(p.full_name, 'Patient') AS sender_name, COUNT(*) AS unread_count, MAX(cm.created_at) AS last_at
                 FROM chat_messages cm
                 LEFT JOIN patients p ON cm.patient_id = p.id
                 WHERE cm.doctor_id = ? AND cm.sender_type = 'patient' AND cm.is_seen = 0
                 GROUP BY cm.patient_id, p.full_name
                 ORDER BY last_at DESC
                 LIMIT 5";
        $mStmt = mysqli_prepare($connection1, $mSql);
        mysqli_stmt_bind_param($mStmt, "i", $docId);
        mysqli_stmt_execute($mStmt);
        $mRes = mysqli_stmt_get_result($mStmt);
        while ($row = mysqli_fetch_assoc($mRes)) {
            $cnt = (int)$row['unread_count'];
            $unreadTotal += $cnt;
            $unreadThreads[] = [
                'patient_id' => (int)$row['patient_id'],
                'sender_name' => $row['sender_name'],
                'unread_count' => $cnt
            ];
        }
        mysqli_stmt_close($mStmt);
    }

    echo json_encode([
        'success' => true,
        'upcoming_consultations' => $upcomingConsultations,
        'upcoming_workshops' => $upcomingWorkshops,
        'unread_messages' => [
            'total' => $unreadTotal,
            'threads' => $unreadThreads
        ]
    ], JSON_UNESCAPED_UNICODE);
} catch (mysqli_sql_exception $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Database error: ' . $e->getMessage(),
        'error_type' => 'mysqli_sql_exception',
        'error_code' => $e->getCode(),
        'sqlstate' => method_exists($e, 'getSqlState') ? $e->getSqlState() : null,
        'error_details' => $e->getMessage()
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Server error: ' . $e->getMessage(),
        'error_type' => get_class($e),
        'error_code' => $e->getCode(),
        'sqlstate' => null,
        'error_details' => $e->getMessage()
    ], JSON_UNESCAPED_UNICODE);
}
?>
