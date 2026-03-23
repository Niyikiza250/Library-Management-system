<?php
require_once "connector.php";

$action = $_POST["action"] ?? "";

switch ($action) {
    case "generate":
        generateOtp();
        break;
    case "verify":
        verifyOtp();
        break;
    default:
        echo json_encode(["error" => "Invalid action"]);
}

function generateOtp() {
    $identifier = trim($_POST["identifier"] ?? "");
    $role       = trim($_POST["role"] ?? "");

    if (!$identifier || !in_array($role, ["member", "librarian"])) {
        echo json_encode(["error" => "Valid identifier and role are required"]);
        return;
    }

    $otp        = str_pad(random_int(0, 999999), 6, "0", STR_PAD_LEFT);
    $expires_at = date("Y-m-d H:i:s", strtotime("+5 minutes"));

    try {
        $pdo  = getConnection();
        $stmt = $pdo->prepare(
            "INSERT INTO otp_sessions (identifier, role, otp_code, expires_at) VALUES (?, ?, ?, ?)"
        );
        $stmt->execute([$identifier, $role, $otp, $expires_at]);

        // In production, send OTP via email. Returned here for testing.
        echo json_encode(["success" => "OTP generated", "otp" => $otp, "expires_at" => $expires_at]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to generate OTP"]);
    }
}

function verifyOtp() {
    $identifier = trim($_POST["identifier"] ?? "");
    $otp_code   = trim($_POST["otp_code"] ?? "");

    if (!$identifier || !$otp_code) {
        echo json_encode(["error" => "Identifier and OTP code are required"]);
        return;
    }

    try {
        $pdo  = getConnection();
        $stmt = $pdo->prepare(
            "SELECT id FROM otp_sessions
             WHERE identifier = ? AND otp_code = ? AND used = 0 AND expires_at > NOW()
             ORDER BY id DESC LIMIT 1"
        );
        $stmt->execute([$identifier, $otp_code]);
        $session = $stmt->fetch();

        if (!$session) {
            echo json_encode(["error" => "Invalid or expired OTP"]);
            return;
        }

        $pdo->prepare("UPDATE otp_sessions SET used = 1 WHERE id = ?")->execute([$session["id"]]);
        echo json_encode(["success" => "OTP verified"]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "OTP verification failed"]);
    }
}
