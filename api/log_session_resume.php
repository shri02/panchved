<?php
/**
 * Ocayur Doctor Portal - Session Resume Login Logger
 * Records a login_logs entry when a doctor auto-logs in via Remember Me / localStorage
 */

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

    date_default_timezone_set('Asia/Kolkata');
    if (isset($connection1) && $connection1) {
        @mysqli_query($connection1, "SET time_zone = '+05:30'");
    }

    $rawInput = file_get_contents('php://input');
    $input = json_decode($rawInput, true);
    if (!is_array($input)) {
        $input = $_POST;
    }

    $docId = intval($input['doctor_id'] ?? $input['id'] ?? 0);
    $docCode = trim((string)($input['doctor_code'] ?? $input['doctorid'] ?? ''));
    $phone = trim((string)($input['phone_number'] ?? ''));

    if ($docId <= 0 && $docCode === '' && $phone === '') {
        echo json_encode(['success' => false, 'message' => 'Doctor identifier is required.']);
        exit();
    }

    // Verify active doctor record in database
    $doctor = null;
    if ($docId > 0) {
        $stmt = mysqli_prepare($connection1, "SELECT id, doctorid, full_name, phone_number, email, status FROM `doctors` WHERE `id` = ? LIMIT 1");
        mysqli_stmt_bind_param($stmt, "i", $docId);
        mysqli_stmt_execute($stmt);
        $res = mysqli_stmt_get_result($stmt);
        $doctor = mysqli_fetch_assoc($res);
        mysqli_stmt_close($stmt);
    } elseif ($docCode !== '') {
        $stmt = mysqli_prepare($connection1, "SELECT id, doctorid, full_name, phone_number, email, status FROM `doctors` WHERE `doctorid` = ? LIMIT 1");
        mysqli_stmt_bind_param($stmt, "s", $docCode);
        mysqli_stmt_execute($stmt);
        $res = mysqli_stmt_get_result($stmt);
        $doctor = mysqli_fetch_assoc($res);
        mysqli_stmt_close($stmt);
    }

    if (!$doctor || (isset($doctor['status']) && strtolower($doctor['status']) === 'inactive')) {
        echo json_encode(['success' => false, 'message' => 'Active doctor not found.']);
        exit();
    }

    $verifiedId = (int)$doctor['id'];
    $verifiedCode = $doctor['doctorid'] ?: ('DOC' . str_pad((string)$verifiedId, 6, '0', STR_PAD_LEFT));
    $verifiedName = $doctor['full_name'] ?: 'Doctor';
    $verifiedPhone = $doctor['phone_number'] ?: '';
    $verifiedEmail = $doctor['email'] ?: '';

    // Avoid duplicate logs if this doctor already has a login_logs entry in the last 30 minutes
    $recentExists = false;
    $chkStmt = mysqli_prepare($connection1, "SELECT id FROM `login_logs` WHERE `user_type` = 'Doctor' AND `user_id` = ? AND `login_time` >= DATE_SUB(NOW(), INTERVAL 30 MINUTE) LIMIT 1");
    mysqli_stmt_bind_param($chkStmt, "i", $verifiedId);
    mysqli_stmt_execute($chkStmt);
    $chkRes = mysqli_stmt_get_result($chkStmt);
    if ($chkRes && mysqli_num_rows($chkRes) > 0) {
        $recentExists = true;
    }
    mysqli_stmt_close($chkStmt);

    if (!$recentExists) {
        $clientIp = getClientIpAddress();
        $userAgent = substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 500);
        $loginTime = date('Y-m-d H:i:s');
        $insStmt = mysqli_prepare($connection1, "INSERT INTO `login_logs` (`user_type`, `user_id`, `identifier`, `name`, `phone`, `email`, `ip_address`, `user_agent`, `status`, `login_time`) VALUES ('Doctor', ?, ?, ?, ?, ?, ?, ?, 'Success', ?)");
        mysqli_stmt_bind_param($insStmt, "isssssss", $verifiedId, $verifiedCode, $verifiedName, $verifiedPhone, $verifiedEmail, $clientIp, $userAgent, $loginTime);
        mysqli_stmt_execute($insStmt);
        mysqli_stmt_close($insStmt);
    }

    @mysqli_query($connection1, "UPDATE `doctors` SET `last_login` = NOW() WHERE `id` = {$verifiedId}");

    echo json_encode([
        'success' => true,
        'logged' => !$recentExists,
        'message' => $recentExists ? 'Recent login already recorded.' : 'Session resume logged.'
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
