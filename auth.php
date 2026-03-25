<?php
require_once "connector.php";

$action = $_POST["action"] ?? $_GET["action"] ?? "";

switch ($action) {
    case "register":
        registerMember();
        break;
    case "login":
        loginMember();
        break;
    case "admin_login":
        loginAdmin();
        break;
    case "get_members":
        getMembers();
        break;
    case "save_member":
        saveMember();
        break;
    case "delete_member":
        deleteMember();
        break;
    case "get_member":
        getMember();
        break;
    case "get_admin_profile":
        getAdminProfile();
        break;
    case "update_admin_profile":
        updateAdminProfile();
        break;
    default:
        echo json_encode(["error" => "Invalid action"]);
}

function registerMember() {
    $name        = trim($_POST["name"] ?? "");
    $email       = trim($_POST["email"] ?? "");
    $password    = $_POST["password"] ?? "";
    $phone       = trim($_POST["phone"] ?? "");
    $address     = trim($_POST["address"] ?? "");
    $profile_pic = trim($_POST["profile_pic"] ?? "");

    if (!$name || !$email || !$password) {
        echo json_encode(["error" => "Name, email, and password are required"]);
        return;
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        echo json_encode(["error" => "Invalid email format"]);
        return;
    }
    if (strlen($password) < 6) {
        echo json_encode(["error" => "Password must be at least 6 characters"]);
        return;
    }

    try {
        $pdo  = getConnection();
        $stmt = $pdo->prepare("SELECT id FROM members WHERE email = ?");
        $stmt->execute([$email]);
        if ($stmt->fetch()) {
            echo json_encode(["error" => "Email already registered"]);
            return;
        }

        $hash = password_hash($password, PASSWORD_DEFAULT);
        $stmt = $pdo->prepare(
            "INSERT INTO members (name, email, password, phone, address, profile_pic)
             VALUES (?, ?, ?, ?, ?, ?)"
        );
        $stmt->execute([
            $name,
            $email,
            $hash,
            $phone ?: null,
            $address ?: null,
            $profile_pic ?: null
        ]);

        $new_id = $pdo->lastInsertId();
        $stmt   = $pdo->prepare("SELECT id, name, email, phone, address, profile_pic, created_at FROM members WHERE id = ?");
        $stmt->execute([$new_id]);
        $member = $stmt->fetch();

        echo json_encode(["success" => "Registration successful", "member" => $member]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Registration failed"]);
    }
}

function loginMember() {
    $email    = trim($_POST["email"] ?? "");
    $password = $_POST["password"] ?? "";

    if (!$email || !$password) {
        echo json_encode(["error" => "Email and password are required"]);
        return;
    }

    $pdo  = getConnection();
    $stmt = $pdo->prepare("SELECT id, name, email, password FROM members WHERE email = ?");
    $stmt->execute([$email]);
    $member = $stmt->fetch();

    if (!$member || !password_verify($password, $member["password"])) {
        echo json_encode(["error" => "Login failed"]);
        return;
    }

    unset($member["password"]);
    echo json_encode(["success" => "Login successful", "member" => $member]);
}

function loginAdmin() {
    $email    = trim($_POST["email"] ?? "");
    $password = $_POST["password"] ?? "";

    if (!$email || !$password) {
        echo json_encode(["error" => "Email and password are required"]);
        return;
    }

    $pdo  = getConnection();
    $stmt = $pdo->prepare("SELECT id, name, email, password FROM admin_profile WHERE email = ?");
    $stmt->execute([$email]);
    $admin = $stmt->fetch();

    if (!$admin || !password_verify($password, $admin["password"])) {
        echo json_encode(["error" => "Login failed"]);
        return;
    }

    unset($admin["password"]);
    echo json_encode(["success" => "Admin login successful", "admin" => $admin]);
}

function getMembers() {
    try {
        $pdo = getConnection();
        $members = $pdo->query(
            "SELECT id, name, email, phone, address, profile_pic, created_at
             FROM members
             ORDER BY created_at DESC, id DESC"
        )->fetchAll();
        echo json_encode(["success" => true, "members" => $members]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to retrieve members"]);
    }
}

function getMember() {
    $id = (int)($_POST["id"] ?? $_GET["id"] ?? 0);

    if (!$id) {
        echo json_encode(["error" => "Member ID is required"]);
        return;
    }

    try {
        $pdo = getConnection();
        $stmt = $pdo->prepare(
            "SELECT id, name, email, phone, address, profile_pic, created_at
             FROM members
             WHERE id = ?"
        );
        $stmt->execute([$id]);
        $member = $stmt->fetch();

        if (!$member) {
            echo json_encode(["error" => "Member not found"]);
            return;
        }

        echo json_encode(["success" => true, "member" => $member]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to retrieve member"]);
    }
}

function saveMember() {
    $id          = (int)($_POST["id"] ?? 0);
    $isUpdate    = $id > 0;
    $name        = trim($_POST["name"] ?? "");
    $email       = trim($_POST["email"] ?? "");
    $phone       = trim($_POST["phone"] ?? "");
    $address     = trim($_POST["address"] ?? "");
    $profile_pic = trim($_POST["profile_pic"] ?? "");
    $password    = $_POST["password"] ?? "";

    if (!$name || !$email || !$phone) {
        echo json_encode(["error" => "Name, email, and phone are required"]);
        return;
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        echo json_encode(["error" => "Invalid email format"]);
        return;
    }

    try {
        $pdo = getConnection();

        $check = $pdo->prepare("SELECT id FROM members WHERE email = ? AND id <> ?");
        $check->execute([$email, $id]);
        if ($check->fetch()) {
            echo json_encode(["error" => "Email already registered"]);
            return;
        }

        if ($isUpdate) {
            $existing = $pdo->prepare("SELECT id FROM members WHERE id = ?");
            $existing->execute([$id]);
            if (!$existing->fetch()) {
                echo json_encode(["error" => "Member not found"]);
                return;
            }

            $stmt = $pdo->prepare(
                "UPDATE members
                 SET name = ?, email = ?, phone = ?, address = ?, profile_pic = ?
                 WHERE id = ?"
            );
            $stmt->execute([
                $name,
                $email,
                $phone,
                $address ?: null,
                $profile_pic ?: null,
                $id
            ]);
        } else {
            $resolvedPassword = $password ?: "member123";
            if (strlen($resolvedPassword) < 6) {
                echo json_encode(["error" => "Password must be at least 6 characters"]);
                return;
            }

            $stmt = $pdo->prepare(
                "INSERT INTO members (name, email, password, phone, address, profile_pic)
                 VALUES (?, ?, ?, ?, ?, ?)"
            );
            $stmt->execute([
                $name,
                $email,
                password_hash($resolvedPassword, PASSWORD_DEFAULT),
                $phone,
                $address ?: null,
                $profile_pic ?: null
            ]);
            $id = (int)$pdo->lastInsertId();
        }

        $stmt = $pdo->prepare(
            "SELECT id, name, email, phone, address, profile_pic, created_at
             FROM members
             WHERE id = ?"
        );
        $stmt->execute([$id]);
        echo json_encode([
            "success" => $isUpdate ? "Member saved" : "Member created",
            "member" => $stmt->fetch()
        ]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to save member"]);
    }
}

function deleteMember() {
    $id = (int)($_POST["id"] ?? $_GET["id"] ?? 0);

    if (!$id) {
        echo json_encode(["error" => "Member ID is required"]);
        return;
    }

    try {
        $pdo = getConnection();

        $active = $pdo->prepare(
            "SELECT id FROM transactions WHERE member_id = ? AND status = 'borrowed' LIMIT 1"
        );
        $active->execute([$id]);
        if ($active->fetch()) {
            echo json_encode(["error" => "Cannot delete member with active borrowings"]);
            return;
        }

        $stmt = $pdo->prepare("DELETE FROM members WHERE id = ?");
        $stmt->execute([$id]);
        if ($stmt->rowCount() === 0) {
            echo json_encode(["error" => "Member not found"]);
            return;
        }

        echo json_encode(["success" => "Member deleted"]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to delete member"]);
    }
}

function getAdminProfile() {
    try {
        $pdo = getConnection();
        $stmt = $pdo->query(
            "SELECT id, name, email, profile_pic
             FROM admin_profile
             ORDER BY id ASC
             LIMIT 1"
        );
        echo json_encode(["success" => true, "admin" => $stmt->fetch()]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to retrieve admin profile"]);
    }
}

function updateAdminProfile() {
    $id          = (int)($_POST["id"] ?? 0);
    $name        = trim($_POST["name"] ?? "");
    $profile_pic = trim($_POST["profile_pic"] ?? "");

    if (!$id || !$name) {
        echo json_encode(["error" => "Admin ID and name are required"]);
        return;
    }

    try {
        $pdo = getConnection();
        $existing = $pdo->prepare("SELECT id FROM admin_profile WHERE id = ?");
        $existing->execute([$id]);
        if (!$existing->fetch()) {
            echo json_encode(["error" => "Admin profile not found"]);
            return;
        }

        $stmt = $pdo->prepare(
            "UPDATE admin_profile
             SET name = ?, profile_pic = ?
             WHERE id = ?"
        );
        $stmt->execute([$name, $profile_pic ?: null, $id]);

        $stmt = $pdo->prepare(
            "SELECT id, name, email, profile_pic
             FROM admin_profile
             WHERE id = ?"
        );
        $stmt->execute([$id]);
        echo json_encode(["success" => "Admin profile updated", "admin" => $stmt->fetch()]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to update admin profile"]);
    }
}
