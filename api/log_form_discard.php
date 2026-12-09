<?php
/**
 * Ocayur Doctor Portal - Form Discard / Abandonment Logger
 * Records an activity_logs entry when a doctor confirms discarding unsaved form changes.
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    exit();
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

    $formId       = trim((string)($input['form_id'] ?? 'unknown_form'));
    $formName     = trim((string)($input['form_name'] ?? 'Portal Form'));
    $module       = trim((string)($input['module'] ?? 'Portal'));
    $actionType   = trim((string)($input['action_type'] ?? 'close'));
    $pageUrl      = trim((string)($input['page_url'] ?? ''));
    $filledFields = isset($input['filled_fields']) && is_array($input['filled_fields']) ? $input['filled_fields'] : [];

    // Resolve actor from session first, then fallback to payload
    $actor = getCurrentActor();
    $actorType = $actor['type'] !== 'System' ? $actor['type'] : 'Doctor';
    $actorId   = $actor['id'] ?: (intval($input['doctor_id'] ?? 0) ?: null);
    $actorName = $actor['name'] !== 'System' ? $actor['name'] : trim((string)($input['doctor_name'] ?? 'Doctor'));
    if ($actorName === '') {
        $actorName = 'Doctor';
    }

    // Allowed module enum safety (fallback to 'Account' / 'Portal' if needed, matching activity_logs)
    $validModules = ['Account', 'Consultation', 'Prescription', 'Diet', 'Patient', 'Profile', 'Workshop', 'Package', 'Billing', 'Portal'];
    if (!in_array($module, $validModules, true)) {
        $module = 'Portal';
    }

    $actionLabel = $actionType === 'back' ? 'went back from' : ($actionType === 'navigate' ? 'navigated away from' : 'closed');
    $description = "Dr. {$actorName} {$actionLabel} {$formName} with unsaved changes (confirmed discard)";

    $logged = recordActivity($connection1, [
        'actor_type'  => $actorType,
        'actor_id'    => $actorId,
        'actor_name'  => $actorName,
        'actor_phone' => $actor['phone'] ?? null,
        'actor_email' => $actor['email'] ?? null,
        'module'      => $module,
        'action'      => 'form.discarded',
        'entity_type' => 'Form',
        'entity_id'   => substr($formId, 0, 100),
        'entity_name' => substr($formName, 0, 255),
        'description' => $description,
        'metadata'    => [
            'form_id'       => $formId,
            'form_name'     => $formName,
            'action_type'   => $actionType,
            'page_url'      => $pageUrl,
            'filled_fields' => array_slice($filledFields, 0, 30)
        ]
    ]);

    echo json_encode([
        'success' => true,
        'logged'  => (bool)$logged,
        'message' => $logged ? 'Form discard logged.' : 'Form discard acknowledged.'
    ], JSON_UNESCAPED_UNICODE);
} catch (mysqli_sql_exception $e) {
    if (!headers_sent()) {
        header('Content-Type: application/json; charset=utf-8');
        http_response_code(500);
    }
    echo json_encode([
        'success'       => false,
        'message'       => 'Database error: ' . $e->getMessage(),
        'error_type'    => 'mysqli_sql_exception',
        'error_code'    => $e->getCode(),
        'sqlstate'      => method_exists($e, 'getSqlState') ? $e->getSqlState() : null,
        'error_details' => $e->getMessage()
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    if (!headers_sent()) {
        header('Content-Type: application/json; charset=utf-8');
        http_response_code(500);
    }
    echo json_encode([
        'success'       => false,
        'message'       => 'Server error: ' . $e->getMessage(),
        'error_type'    => get_class($e),
        'error_code'    => $e->getCode(),
        'sqlstate'      => null,
        'error_details' => $e->getMessage()
    ], JSON_UNESCAPED_UNICODE);
}
?>
