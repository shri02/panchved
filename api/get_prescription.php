<?php
/**
 * Ocayur Doctor Portal - Get Prescription API
 * Fetches structured prescription details dynamically from MySQL database
 */

ob_start();

register_shutdown_function(function () {
    $err = error_get_last();
    if ($err && in_array($err['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
        if (ob_get_length()) {
            ob_clean();
        }
        if (!headers_sent()) {
            header('Content-Type: application/json; charset=utf-8');
        }
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'message' => 'Fatal server error.',
            'error_type' => 'fatal_error',
            'error_code' => $err['type'],
            'sqlstate' => null,
            'error_details' => $err['message'] . ' in ' . $err['file'] . ':' . $err['line']
        ], JSON_UNESCAPED_UNICODE);
    }
});

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    exit();
}

try {
    // Convert PHP warnings and notices to ErrorException so they don't corrupt JSON output
    set_error_handler(function($severity, $message, $file, $line) {
        if (!(error_reporting() & $severity)) {
            return false;
        }
        throw new ErrorException($message, 0, $severity, $file, $line);
    });

    if (session_status() === PHP_SESSION_NONE) {
        session_start();
    }

    mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

    $dbFile = __DIR__ . '/database.php';
    if (!is_file($dbFile)) {
        throw new RuntimeException('Required database configuration file not found.');
    }
    require_once $dbFile;

    if (!isset($connection1) || !$connection1) {
        echo json_encode([
            'success' => false,
            'message' => 'Database connection unavailable.'
        ]);
        exit();
    }

    $patientId = intval($_GET['patient_id'] ?? $_GET['id'] ?? 0);
    $rawAppointmentId = trim(strval($_GET['appointment_id'] ?? ''));
    $appointmentId = intval($rawAppointmentId);
    $prescriptionId = intval($_GET['prescription_id'] ?? 0);

    $apptDoctorId = 0;
    $apptDoctorName = '';
    // If only appointment_id provided, resolve appointment details & patientId
    if ($appointmentId > 0 || !empty($rawAppointmentId)) {
        $apQuery = "SELECT `id`, `patient_id`, `patient_name`, `doctor_id`, `doctor_name` FROM `appointments` WHERE " . ($appointmentId > 0 ? "`id` = ?" : "`appointment_id` = ?") . " LIMIT 1";
        $apStmt = mysqli_prepare($connection1, $apQuery);
        if ($apStmt) {
            if ($appointmentId > 0) {
                mysqli_stmt_bind_param($apStmt, "i", $appointmentId);
            } else {
                mysqli_stmt_bind_param($apStmt, "s", $rawAppointmentId);
            }
            mysqli_stmt_execute($apStmt);
            $apRes = mysqli_stmt_get_result($apStmt);
            if ($apRow = mysqli_fetch_assoc($apRes)) {
                $appointmentId = intval($apRow['id']);
                $apptDoctorId = intval($apRow['doctor_id'] ?? 0);
                $apptDoctorName = trim((string)($apRow['doctor_name'] ?? ''));
                if ($patientId <= 0 && !empty($apRow['patient_id'])) {
                    $patientId = intval($apRow['patient_id']);
                }
            }
            mysqli_stmt_close($apStmt);
        }
    }

    // 1. Fetch Patient Info, Prakurti, Height/Weight, and Latest Health Metrics
    $patientInfo = [
        'id' => $patientId,
        'full_name' => 'Patient',
        'gender' => '--',
        'age' => '--',
        'height' => '',
        'weight' => '',
        'prakurti_analysis' => '',
        'latest_health_metrics' => null
    ];

    if ($patientId > 0) {
        $pStmt = mysqli_prepare($connection1, "SELECT * FROM `patients` WHERE `id` = ? LIMIT 1");
        if ($pStmt) {
            mysqli_stmt_bind_param($pStmt, "i", $patientId);
            mysqli_stmt_execute($pStmt);
            $pRes = mysqli_stmt_get_result($pStmt);
            if ($pRow = mysqli_fetch_assoc($pRes)) {
                $patientInfo['id'] = intval($pRow['id']);
                $patientInfo['full_name'] = $pRow['full_name'] ?: 'Patient';
                $patientInfo['gender'] = $pRow['gender'] ?: '--';
                $pAge = intval($pRow['age'] ?: 0);
                if ($pAge <= 0 && !empty($pRow['dob'])) {
                    $bDate = new DateTime($pRow['dob']);
                    $today = new DateTime();
                    $pAge = $today->diff($bDate)->y;
                }
                $patientInfo['age'] = $pAge > 0 ? $pAge : '--';

                $rawH = preg_replace('/[^\d.]/', '', (string)($pRow['height'] ?? ''));
                $rawW = preg_replace('/[^\d.]/', '', (string)($pRow['weight'] ?? ''));
                $patientInfo['height'] = $rawH;
                $patientInfo['weight'] = $rawW;

                $prakParts = [];
                if (!empty($pRow['patient_profile']) && stripos($pRow['patient_profile'], 'Prakruti') !== false) {
                    $prakParts[] = $pRow['patient_profile'];
                } elseif (!empty($pRow['patient_profile'])) {
                    $prakParts[] = $pRow['patient_profile'];
                }
                $traitLabels = [
                    'appetite' => 'Appetite',
                    'sleep_type' => 'Sleep',
                    'skin_type' => 'Skin',
                    'hair_type' => 'Hair',
                    'bowel_movement' => 'Bowel',
                    'stress_response' => 'Stress',
                    'body_temperature' => 'Body Temp',
                    'physical_activity' => 'Activity'
                ];
                $traits = [];
                foreach ($traitLabels as $col => $lbl) {
                    if (!empty($pRow[$col])) {
                        $traits[] = "{$lbl}: {$pRow[$col]}";
                    }
                }
                if (!empty($traits)) {
                    $prakParts[] = implode(', ', $traits);
                }
                $patientInfo['prakurti_analysis'] = implode(' | ', $prakParts);
            }
            mysqli_stmt_close($pStmt);
        }

        // Latest Health Metrics from `health_metrics` table
        $chkHm = @mysqli_query($connection1, "SHOW TABLES LIKE 'health_metrics'");
        if ($chkHm && mysqli_num_rows($chkHm) > 0) {
            $hmStmt = mysqli_prepare($connection1, "SELECT `weight`, `abdomen`, `bp`, `sugar`, `recorded_date` FROM `health_metrics` WHERE `patient_id` = ? ORDER BY `recorded_date` DESC, `id` DESC LIMIT 1");
            if ($hmStmt) {
                mysqli_stmt_bind_param($hmStmt, "i", $patientId);
                mysqli_stmt_execute($hmStmt);
                $hmRes = mysqli_stmt_get_result($hmStmt);
                if ($hmRow = mysqli_fetch_assoc($hmRes)) {
                    $patientInfo['latest_health_metrics'] = [
                        'weight' => $hmRow['weight'] !== null ? (string)$hmRow['weight'] : '',
                        'abdomen' => $hmRow['abdomen'] !== null ? (string)$hmRow['abdomen'] : '',
                        'bp' => (string)($hmRow['bp'] ?? ''),
                        'sugar' => $hmRow['sugar'] !== null ? (string)$hmRow['sugar'] : '',
                        'recorded_date' => (string)($hmRow['recorded_date'] ?? '')
                    ];
                    if (!empty($hmRow['weight'])) {
                        $patientInfo['weight'] = preg_replace('/[^\d.]/', '', (string)$hmRow['weight']);
                    }
                }
                mysqli_stmt_close($hmStmt);
            }
        }
    }

    // 2. Fetch all prescription records list for this patient to support consultation switching
    $allPrescriptions = [];
    if ($patientId > 0) {
        $listStmt = mysqli_prepare($connection1, "SELECT `id`, `prescription_code`, `prescription_date`, `prescription_time`, `diagnosis`, `diagnosis_duration`, `doctor_name` FROM `prescriptions` WHERE `patient_id` = ? ORDER BY `id` DESC");
        if ($listStmt) {
            mysqli_stmt_bind_param($listStmt, "i", $patientId);
            mysqli_stmt_execute($listStmt);
            $lRes = mysqli_stmt_get_result($listStmt);
            while ($lRow = mysqli_fetch_assoc($lRes)) {
                $formattedDate = $lRow['prescription_date'];
                if (!empty($lRow['prescription_date']) && $lRow['prescription_date'] !== '0000-00-00') {
                    $ts = strtotime($lRow['prescription_date']);
                    if ($ts && $ts > 0) {
                        $formattedDate = date('d/m/Y', $ts);
                    }
                }
                $allPrescriptions[] = [
                    'id' => intval($lRow['id']),
                    'prescription_code' => $lRow['prescription_code'] ?: ('RX-' . str_pad($lRow['id'], 3, '0', STR_PAD_LEFT)),
                    'date' => $formattedDate,
                    'time' => $lRow['prescription_time'] ?: '',
                    'diagnosis' => $lRow['diagnosis'] ?: 'General Consultation',
                    'diagnosis_duration' => $lRow['diagnosis_duration'] ?: '',
                    'doctor_name' => $lRow['doctor_name'] ?: 'Doctor'
                ];
            }
            mysqli_stmt_close($listStmt);
        }
    }

    // 3. Query specific `prescriptions` record from MySQL
    $rxRecord = null;

    if ($prescriptionId > 0) {
        $rxStmt = mysqli_prepare($connection1, "SELECT * FROM `prescriptions` WHERE `id` = ? LIMIT 1");
        if ($rxStmt) {
            mysqli_stmt_bind_param($rxStmt, "i", $prescriptionId);
            mysqli_stmt_execute($rxStmt);
            $rxRes = mysqli_stmt_get_result($rxStmt);
            $rxRecord = mysqli_fetch_assoc($rxRes);
            mysqli_stmt_close($rxStmt);
        }
    } elseif ($appointmentId > 0) {
        $rxStmt = mysqli_prepare($connection1, "SELECT * FROM `prescriptions` WHERE `appointment_id` = ? ORDER BY `id` DESC LIMIT 1");
        if ($rxStmt) {
            mysqli_stmt_bind_param($rxStmt, "i", $appointmentId);
            mysqli_stmt_execute($rxStmt);
            $rxRes = mysqli_stmt_get_result($rxStmt);
            $rxRecord = mysqli_fetch_assoc($rxRes);
            mysqli_stmt_close($rxStmt);
        }
    }

    // 4. Check `appointments` table for JSON prescription for this specific appointment
    if (!$rxRecord && ($appointmentId > 0 || !empty($rawAppointmentId))) {
        $aStmt = mysqli_prepare($connection1, "SELECT `prescription`, `notes`, `appointment_date`, `appointment_time`, `doctor_name` 
                                               FROM `appointments` 
                                               WHERE (`id` = ? OR `appointment_id` = ?) AND `prescription` IS NOT NULL AND `prescription` != '' 
                                               LIMIT 1");
        if ($aStmt) {
            $aidVal = $appointmentId > 0 ? $appointmentId : 0;
            $acodeVal = !empty($rawAppointmentId) ? $rawAppointmentId : (string)$appointmentId;
            mysqli_stmt_bind_param($aStmt, "is", $aidVal, $acodeVal);
            mysqli_stmt_execute($aStmt);
            $aRes = mysqli_stmt_get_result($aStmt);
            if ($aRow = mysqli_fetch_assoc($aRes)) {
                $decoded = json_decode($aRow['prescription'], true);
                if (is_array($decoded)) {
                    $rxRecord = [
                        'prescription_date' => $aRow['appointment_date'] ?: date('Y-m-d'),
                        'prescription_time' => $aRow['appointment_time'] ?: date('h:i A'),
                        'patient_name' => $patientInfo['full_name'],
                        'doctor_name' => $aRow['doctor_name'] ?: 'Doctor',
                        'medical_history' => $decoded['medical_history'] ?? '',
                        'symptoms' => is_array($decoded['symptoms'] ?? null) ? json_encode($decoded['symptoms']) : ($decoded['symptoms'] ?? ''),
                        'diagnosis' => $decoded['diagnosis'] ?? '',
                        'diagnosis_duration' => $decoded['diagnosis_duration'] ?? '',
                        'medications' => is_array($decoded['medications'] ?? null) ? json_encode($decoded['medications']) : null,
                        'examination_findings' => $decoded['examination_findings'] ?? '',
                        'notes' => $decoded['notes'] ?? $aRow['notes'] ?? '',
                        'doctor_specialty' => $decoded['doctor_specialty'] ?? 'Ayurvedic Medicine',
                        'doctor_phone' => $decoded['phone'] ?? '',
                        'doctor_email' => $decoded['email'] ?? $decoded['support_email'] ?? ''
                    ];
                }
            }
            mysqli_stmt_close($aStmt);
        }
    }

    // 5. Fallback by patient_id ONLY when no specific appointment_id or prescription_id was requested
    $hasSpecificTarget = ($prescriptionId > 0 || $appointmentId > 0 || !empty($rawAppointmentId));
    if (!$hasSpecificTarget && !$rxRecord && $patientId > 0) {
        $rxStmt = mysqli_prepare($connection1, "SELECT * FROM `prescriptions` WHERE `patient_id` = ? ORDER BY `id` DESC LIMIT 1");
        if ($rxStmt) {
            mysqli_stmt_bind_param($rxStmt, "i", $patientId);
            mysqli_stmt_execute($rxStmt);
            $rxRes = mysqli_stmt_get_result($rxStmt);
            $rxRecord = mysqli_fetch_assoc($rxRes);
            mysqli_stmt_close($rxStmt);
        }
    }

    // 6. Fallback: check `appointments` table by patient_id ONLY when no specific target was requested
    if (!$hasSpecificTarget && !$rxRecord && $patientId > 0) {
        $aStmt = mysqli_prepare($connection1, "SELECT `prescription`, `notes`, `appointment_date`, `appointment_time`, `doctor_name` 
                                               FROM `appointments` 
                                               WHERE `patient_id` = ? AND `prescription` IS NOT NULL AND `prescription` != '' 
                                               ORDER BY `id` DESC LIMIT 1");
        if ($aStmt) {
            mysqli_stmt_bind_param($aStmt, "i", $patientId);
            mysqli_stmt_execute($aStmt);
            $aRes = mysqli_stmt_get_result($aStmt);
            if ($aRow = mysqli_fetch_assoc($aRes)) {
                $decoded = json_decode($aRow['prescription'], true);
                if (is_array($decoded)) {
                    $rxRecord = [
                        'prescription_date' => $aRow['appointment_date'] ?: date('Y-m-d'),
                        'prescription_time' => $aRow['appointment_time'] ?: date('h:i A'),
                        'patient_name' => $patientInfo['full_name'],
                        'doctor_name' => $aRow['doctor_name'] ?: 'Doctor',
                        'medical_history' => $decoded['medical_history'] ?? '',
                        'symptoms' => is_array($decoded['symptoms'] ?? null) ? json_encode($decoded['symptoms']) : ($decoded['symptoms'] ?? ''),
                        'diagnosis' => $decoded['diagnosis'] ?? '',
                        'diagnosis_duration' => $decoded['diagnosis_duration'] ?? '',
                        'medications' => is_array($decoded['medications'] ?? null) ? json_encode($decoded['medications']) : null,
                        'examination_findings' => $decoded['examination_findings'] ?? '',
                        'notes' => $decoded['notes'] ?? $aRow['notes'] ?? '',
                        'doctor_specialty' => $decoded['doctor_specialty'] ?? 'Ayurvedic Medicine',
                        'doctor_phone' => $decoded['phone'] ?? '',
                        'doctor_email' => $decoded['email'] ?? $decoded['support_email'] ?? ''
                    ];
                }
            }
            mysqli_stmt_close($aStmt);
        }
    }

    // If no prescription found at all, return has_prescriptions: false with patient details
    if (!$rxRecord) {
        echo json_encode([
            'success' => true,
            'has_prescriptions' => false,
            'prescription' => null,
            'prescriptions_list' => $allPrescriptions,
            'patient_info' => $patientInfo,
            'message' => 'No prescriptions have been issued for this patient yet.'
        ], JSON_UNESCAPED_UNICODE);
        exit();
    }

    // Parse medications JSON from database
    $medications = [];
    if (!empty($rxRecord['medications'])) {
        $parsedMeds = json_decode($rxRecord['medications'], true);
        if (is_array($parsedMeds)) {
            $medications = $parsedMeds;
        }
    }

    // Format date e.g. "08/09/2026"
    $rxRawDate = trim($rxRecord['prescription_date'] ?? '');
    $rxDateFormatted = '--';
    if (!empty($rxRawDate) && $rxRawDate !== '0000-00-00' && strpos($rxRawDate, '-0001') === false) {
        $ts = strtotime($rxRawDate);
        if ($ts && $ts > 0) {
            $rxDateFormatted = date('d/m/Y', $ts);
        }
    }
    if ($rxDateFormatted === '--') {
        $rxDateFormatted = date('d/m/Y');
    }
    $rxTimeFormatted = trim($rxRecord['prescription_time'] ?? '');
    if (empty($rxTimeFormatted) || $rxTimeFormatted === '--') {
        $rxTimeFormatted = date('h:i A');
    }

    // Format/parse symptoms
    $symptomsData = $rxRecord['symptoms'] ?? '';
    if (!empty($symptomsData) && is_string($symptomsData)) {
        $trimmed = trim($symptomsData);
        if (str_starts_with($trimmed, '[') || str_starts_with($trimmed, '{')) {
            $decodedSyms = json_decode($trimmed, true);
            if (is_array($decodedSyms)) {
                $symptomsData = $decodedSyms;
            }
        }
    }

    // Resolve real doctor contact info & profile details from `doctors` table
    $docPhone = $rxRecord['doctor_phone'] ?? '';
    $docEmail = $rxRecord['doctor_email'] ?? '';
    $docId = intval($rxRecord['doctor_id'] ?? 0);
    if ($docId <= 0 && $apptDoctorId > 0) {
        $docId = $apptDoctorId;
    }
    $docNameRaw = trim((string)($rxRecord['doctor_name'] ?? $apptDoctorName));
    $docExpertise = '';
    $docArea = '';
    $docStudies = '';
    $docProfession = '';
    $docQualification = '';
    $docRegFromTable = '';

    $dRow = null;
    if ($docId > 0) {
        $docStmt = mysqli_prepare($connection1, "SELECT * FROM `doctors` WHERE `id` = ? LIMIT 1");
        if ($docStmt) {
            mysqli_stmt_bind_param($docStmt, "i", $docId);
            mysqli_stmt_execute($docStmt);
            $docRes = mysqli_stmt_get_result($docStmt);
            $dRow = mysqli_fetch_assoc($docRes) ?: null;
            mysqli_stmt_close($docStmt);
        }
    }
    if (!$dRow && $docNameRaw !== '') {
        $cleanDocName = trim(preg_replace('/^(Dr\.?\s*)+/i', '', $docNameRaw));
        $docStmt = mysqli_prepare(
            $connection1,
            "SELECT * FROM `doctors`
             WHERE LOWER(TRIM(`full_name`)) = LOWER(?)
                OR LOWER(TRIM(REPLACE(`full_name`, 'Dr. ', ''))) = LOWER(?)
                OR LOWER(TRIM(REPLACE(`full_name`, 'Dr ', ''))) = LOWER(?)
             LIMIT 1"
        );
        if ($docStmt) {
            mysqli_stmt_bind_param($docStmt, "sss", $docNameRaw, $cleanDocName, $cleanDocName);
            mysqli_stmt_execute($docStmt);
            $docRes = mysqli_stmt_get_result($docStmt);
            $dRow = mysqli_fetch_assoc($docRes) ?: null;
            mysqli_stmt_close($docStmt);
        }
    }
    if ($dRow) {
        if ((empty($docPhone) || $docPhone === '+91 7896543210') && !empty($dRow['phone_number'])) {
            $docPhone = $dRow['phone_number'];
        }
        if ((empty($docEmail) || $docEmail === 'ocayursupport@gmail.com') && !empty($dRow['email'])) {
            $docEmail = $dRow['email'];
        }
        $docExpertise = trim((string)($dRow['expertise'] ?? ''));
        $docArea = trim((string)($dRow['area'] ?? ''));
        $docStudies = trim((string)($dRow['studies'] ?? $dRow['qualification'] ?? $dRow['qualifications'] ?? $dRow['degree'] ?? ''));
        $docProfession = trim((string)($dRow['profession'] ?? ''));
        $docQualParts = array_filter([$docStudies, $docProfession], fn($v) => $v !== '');
        $docQualification = !empty($docQualParts) ? implode(', ', $docQualParts) : $docArea;
        $docRegFromTable = trim((string)($dRow['registration_number'] ?? $dRow['reg_no'] ?? $dRow['registration_no'] ?? ''));
    }

    // Helper to decode JSON fields safely
    $decodeJsonField = function($val, $default = null) {
        if (is_array($val)) return $val;
        if (is_string($val) && trim($val) !== '') {
            $decoded = json_decode($val, true);
            if (is_array($decoded)) return $decoded;
        }
        return $default;
    };

    // If rxRecord came from `prescriptions`, also check linked `appointments.prescription` JSON for any extended Eka Care fields not yet in DB columns
    $apptJsonFallback = [];
    $rxApptId = intval($rxRecord['appointment_id'] ?? $appointmentId ?? 0);
    if ($rxApptId > 0) {
        $ajStmt = mysqli_prepare($connection1, "SELECT `prescription` FROM `appointments` WHERE `id` = ? LIMIT 1");
        if ($ajStmt) {
            mysqli_stmt_bind_param($ajStmt, "i", $rxApptId);
            mysqli_stmt_execute($ajStmt);
            $ajRes = mysqli_stmt_get_result($ajStmt);
            if ($ajRow = mysqli_fetch_assoc($ajRes)) {
                $ajDecoded = json_decode($ajRow['prescription'] ?? '', true);
                if (is_array($ajDecoded)) {
                    $apptJsonFallback = $ajDecoded;
                }
            }
            mysqli_stmt_close($ajStmt);
        }
    }

    // Construct final dynamic prescription response
    $responsePrescription = [
        'id' => intval($rxRecord['id'] ?? 0),
        'prescription_code' => $rxRecord['prescription_code'] ?? ($rxRecord['id'] ? ('RX-' . str_pad($rxRecord['id'], 3, '0', STR_PAD_LEFT)) : '--'),
        'date' => $rxDateFormatted,
        'time' => $rxTimeFormatted,
        'patient_id' => $patientId,
        'patient_name' => $rxRecord['patient_name'] ?? $patientInfo['full_name'],
        'gender' => $patientInfo['gender'],
        'age' => $patientInfo['age'],
        'vitals' => $decodeJsonField($rxRecord['vitals'] ?? null, $apptJsonFallback['vitals'] ?? null),
        'clinical_history' => $decodeJsonField($rxRecord['clinical_history'] ?? null, $apptJsonFallback['clinical_history'] ?? null),
        'medical_history' => $rxRecord['medical_history'] ?? ($apptJsonFallback['medical_history'] ?? 'None recorded'),
        'symptoms' => $symptomsData,
        'exam_findings_tags' => $decodeJsonField($rxRecord['exam_findings_tags'] ?? null, $apptJsonFallback['exam_findings_tags'] ?? []),
        'examination_findings' => $rxRecord['examination_findings'] ?? ($apptJsonFallback['examination_findings'] ?? 'None recorded'),
        'prakurti_analysis' => $rxRecord['prakurti_analysis'] ?? ($apptJsonFallback['prakurti_analysis'] ?? $patientInfo['prakurti_analysis']),
        'diagnosis' => $rxRecord['diagnosis'] ?? ($apptJsonFallback['diagnosis'] ?? 'General Consultation'),
        'diagnosis_duration' => $rxRecord['diagnosis_duration'] ?? ($apptJsonFallback['diagnosis_duration'] ?? ''),
        'diagnosis_type' => $rxRecord['diagnosis_type'] ?? ($apptJsonFallback['diagnosis_type'] ?? ''),
        'diagnoses' => $decodeJsonField($rxRecord['diagnoses'] ?? null, $apptJsonFallback['diagnoses'] ?? null),
        'medications' => $medications,
        'investigations' => $decodeJsonField($rxRecord['investigations'] ?? null, $apptJsonFallback['investigations'] ?? []),
        'lab_results' => $decodeJsonField($rxRecord['lab_results'] ?? null, $apptJsonFallback['lab_results'] ?? []),
        'procedures' => $decodeJsonField($rxRecord['procedures'] ?? null, $apptJsonFallback['procedures'] ?? []),
        'advice' => $decodeJsonField($rxRecord['advice'] ?? null, $apptJsonFallback['advice'] ?? []),
        'notes' => $rxRecord['notes'] ?? ($apptJsonFallback['notes'] ?? ''),
        'follow_up_date' => $rxRecord['follow_up_date'] ?? ($apptJsonFallback['follow_up_date'] ?? ''),
        'follow_up_notes' => $rxRecord['follow_up_notes'] ?? ($apptJsonFallback['follow_up_notes'] ?? ''),
        'referral' => $decodeJsonField($rxRecord['referral'] ?? null, $apptJsonFallback['referral'] ?? null),
        'doctor_name' => $rxRecord['doctor_name'] ?? 'Doctor',
        'doctor_specialty' => !empty($rxRecord['doctor_specialty']) ? $rxRecord['doctor_specialty'] : ($docExpertise ?: 'Ayurvedic Medicine'),
        'doctor_studies' => $docStudies ?? '',
        'doctor_profession' => $docProfession ?? '',
        'doctor_qualification' => $docQualification ?? '',
        'doctor_reg_no' => (function () use ($rxRecord, $apptJsonFallback, $docRegFromTable) {
            if ($docRegFromTable !== '' && $docRegFromTable !== '-' && $docRegFromTable !== '--') {
                return $docRegFromTable;
            }
            $rxReg = trim((string)($rxRecord['doctor_reg_no'] ?? ''));
            if ($rxReg !== '' && $rxReg !== '-' && $rxReg !== '--') {
                return $rxReg;
            }
            $fbReg = trim((string)($apptJsonFallback['doctor_reg_no'] ?? ''));
            if ($fbReg !== '' && $fbReg !== '-' && $fbReg !== '--') {
                return $fbReg;
            }
            return '';
        })(),
        'digital_signature' => $rxRecord['digital_signature'] ?? ($apptJsonFallback['digital_signature'] ?? ''),
        'include_qr' => isset($rxRecord['include_qr']) ? (bool)$rxRecord['include_qr'] : ($apptJsonFallback['include_qr'] ?? true),
        'doctor_phone' => $docPhone ?: '+91 7896543210',
        'doctor_email' => $docEmail ?: 'care@ocayur.com'
    ];

    echo json_encode([
        'success' => true,
        'has_prescriptions' => true,
        'prescription' => $responsePrescription,
        'prescriptions_list' => $allPrescriptions
    ], JSON_UNESCAPED_UNICODE);

} catch (mysqli_sql_exception $e) {
    if (ob_get_length()) {
        ob_clean();
    }
    if (!headers_sent()) {
        header('Content-Type: application/json; charset=utf-8');
    }
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Database Error: ' . $e->getMessage(),
        'error_type' => 'mysqli_sql_exception',
        'sqlstate' => method_exists($e, 'getSqlState') ? $e->getSqlState() : null,
        'error_code' => $e->getCode(),
        'error_details' => $e->getMessage(),
        'file' => basename($e->getFile()),
        'line' => $e->getLine()
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    if (ob_get_length()) {
        ob_clean();
    }
    if (!headers_sent()) {
        header('Content-Type: application/json; charset=utf-8');
    }
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Server Error: ' . $e->getMessage(),
        'error_type' => get_class($e),
        'error_code' => $e->getCode(),
        'sqlstate' => null,
        'error_details' => $e->getMessage(),
        'file' => basename($e->getFile()),
        'line' => $e->getLine()
    ], JSON_UNESCAPED_UNICODE);
}
