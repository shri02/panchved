<?php
/**
 * Ocayur Doctor Portal - Coupon Validation & Redemption API
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    exit();
}

if (session_status() === PHP_SESSION_NONE) {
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
    require_once __DIR__ . '/activity_logger.php';

    if (!isset($connection1) || !($connection1 instanceof mysqli)) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Database connection unavailable.']);
        exit();
    }

    date_default_timezone_set('Asia/Kolkata');

    $tblCheck = mysqli_query($connection1, "SHOW TABLES LIKE 'coupons'");
    if (!$tblCheck || mysqli_num_rows($tblCheck) === 0) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Coupons feature is not configured yet.']);
        exit();
    }

    $raw = file_get_contents('php://input');
    $input = json_decode($raw, true);
    if (!is_array($input)) {
        $input = $_POST;
    }

    $action = trim((string)($input['action'] ?? 'validate'));
    $code = strtoupper(trim((string)($input['code'] ?? '')));
    $amount = max(0, (float)($input['amount'] ?? 0));
    $portalType = 'doctor';

    if ($code === '') {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Please enter a coupon code.']);
        exit();
    }

    $stmt = mysqli_prepare($connection1, "SELECT * FROM `coupons` WHERE `code` = ? LIMIT 1");
    mysqli_stmt_bind_param($stmt, "s", $code);
    mysqli_stmt_execute($stmt);
    $coupon = mysqli_fetch_assoc(mysqli_stmt_get_result($stmt));
    mysqli_stmt_close($stmt);

    if (!$coupon) {
        http_response_code(404);
        echo json_encode(['success' => false, 'message' => 'Invalid coupon code.']);
        exit();
    }

    if ($coupon['status'] !== 'Active') {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'This coupon is currently inactive.']);
        exit();
    }

    if (!in_array($coupon['applicable_to'], ['all', $portalType], true)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'This coupon is not valid for the Doctor Portal.']);
        exit();
    }

    $today = date('Y-m-d');
    if (!empty($coupon['valid_from']) && $today < $coupon['valid_from']) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'This coupon is not active yet.']);
        exit();
    }
    if (!empty($coupon['valid_until']) && $today > $coupon['valid_until']) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'This coupon has expired.']);
        exit();
    }

    if ($coupon['usage_limit'] !== null && (int)$coupon['used_count'] >= (int)$coupon['usage_limit']) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'This coupon has reached its maximum usage limit.']);
        exit();
    }

    // Per-user usage limit check (e.g., 1 = once per user)
    $userId = intval($input['user_id'] ?? $_SESSION['doctor_id'] ?? 0);
    $perUserLimit = isset($coupon['per_user_limit']) && $coupon['per_user_limit'] !== null ? (int)$coupon['per_user_limit'] : null;
    if ($perUserLimit !== null && $perUserLimit > 0 && $userId > 0) {
        $uCheck = mysqli_query($connection1, "SHOW TABLES LIKE 'coupon_usages'");
        if ($uCheck && mysqli_num_rows($uCheck) > 0) {
            $puStmt = mysqli_prepare($connection1, "SELECT COUNT(*) AS cnt FROM `coupon_usages` WHERE `coupon_id` = ? AND `user_type` = 'Doctor' AND `user_id` = ?");
            $cId = (int)$coupon['id'];
            mysqli_stmt_bind_param($puStmt, "ii", $cId, $userId);
            mysqli_stmt_execute($puStmt);
            $puRow = mysqli_fetch_assoc(mysqli_stmt_get_result($puStmt));
            mysqli_stmt_close($puStmt);
            if ($puRow && (int)$puRow['cnt'] >= $perUserLimit) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => "You have already used this coupon (limit: {$perUserLimit} per user)."]);
                exit();
            }
        }
    }

    $isFreeBypass = !empty($coupon['is_free_bypass']);
    $minAmt = (float)$coupon['min_amount'];
    if (!$isFreeBypass && $amount < $minAmt) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Minimum order amount of ₹' . number_format($minAmt, 2) . ' required for this coupon.']);
        exit();
    }

    $discount = 0.0;
    if ($isFreeBypass) {
        $discount = $amount;
        $finalAmount = 0.0;
    } else {
        if ($coupon['discount_type'] === 'percent') {
            $discount = round(($amount * (float)$coupon['discount_value']) / 100, 2);
            if ($coupon['max_discount'] !== null && (float)$coupon['max_discount'] > 0) {
                $discount = min($discount, (float)$coupon['max_discount']);
            }
        } else {
            $fixedVal = (float)$coupon['discount_value'];
            if ($fixedVal > $amount) {
                http_response_code(400);
                echo json_encode([
                    'success' => false,
                    'message' => 'This coupon amount (₹' . number_format($fixedVal, 2) . ') is larger than the product price (₹' . number_format($amount, 2) . ') and cannot be used.'
                ]);
                exit();
            }
            $discount = $fixedVal;
        }

        $finalAmount = round($amount - $discount, 2);
        if ($finalAmount < 1) {
            http_response_code(400);
            echo json_encode([
                'success' => false,
                'message' => 'Final payable amount after coupon discount must be at least ₹1.00.'
            ]);
            exit();
        }
    }

    if ($action === 'redeem') {
        $userId = intval($input['user_id'] ?? $_SESSION['doctor_id'] ?? 0);
        $userName = trim((string)($input['user_name'] ?? $_SESSION['doctor_profile']['full_name'] ?? 'Doctor'));
        $serviceType = trim((string)($input['service_type'] ?? 'workshop'));
        $orderId = trim((string)($input['order_id'] ?? ''));

        $uCheck = mysqli_query($connection1, "SHOW TABLES LIKE 'coupon_usages'");
        if ($uCheck && mysqli_num_rows($uCheck) > 0) {
            $uStmt = mysqli_prepare($connection1, "INSERT INTO `coupon_usages` (`coupon_id`, `coupon_code`, `user_type`, `user_id`, `user_name`, `service_type`, `order_id`, `original_amount`, `discount_amount`, `final_amount`) VALUES (?, ?, 'Doctor', ?, ?, ?, ?, ?, ?, ?)");
            $cId = (int)$coupon['id'];
            mysqli_stmt_bind_param($uStmt, "isisssddd", $cId, $code, $userId, $userName, $serviceType, $orderId, $amount, $discount, $finalAmount);
            mysqli_stmt_execute($uStmt);
            mysqli_stmt_close($uStmt);
        }

        $updStmt = mysqli_prepare($connection1, "UPDATE `coupons` SET `used_count` = `used_count` + 1 WHERE `id` = ?");
        $cId = (int)$coupon['id'];
        mysqli_stmt_bind_param($updStmt, "i", $cId);
        mysqli_stmt_execute($updStmt);
        mysqli_stmt_close($updStmt);

        try {
            recordActivity($connection1, [
                'actor_type' => 'Doctor',
                'actor_id' => $userId,
                'actor_name' => $userName ?: 'Doctor',
                'module' => 'Billing',
                'action' => 'coupon.used',
                'entity_type' => 'Coupon',
                'entity_id' => (string)$cId,
                'entity_name' => $code,
                'description' => "{$userName} used coupon {$code} on {$serviceType} (saved ₹" . number_format($discount, 2) . ")",
                'metadata' => [
                    'service_type' => $serviceType,
                    'order_id' => $orderId,
                    'original_amount' => $amount,
                    'discount_amount' => $discount,
                    'final_amount' => $finalAmount,
                    'is_free_bypass' => $isFreeBypass
                ]
            ]);
        } catch (Throwable $logEx) {}
    }

    echo json_encode([
        'success' => true,
        'message' => "Coupon '{$code}' applied! You saved ₹" . number_format($discount, 2) . ".",
        'coupon' => [
            'id' => (int)$coupon['id'],
            'code' => $code,
            'title' => $coupon['title'] ?: '',
            'discount_type' => $coupon['discount_type'],
            'discount_value' => (float)$coupon['discount_value'],
            'original_amount' => $amount,
            'discount_amount' => $discount,
            'final_amount' => $finalAmount,
            'is_free_bypass' => $isFreeBypass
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
?>
