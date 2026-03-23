<?php
require_once "connector.php";

$pdo = getConnection();

$adminEmail = getenv("ADMIN_EMAIL") ?: "admin@library.com";
$adminPassword = getenv("ADMIN_PASSWORD") ?: "admin123";
$adminName = getenv("ADMIN_NAME") ?: "Admin";

try {
    // Seed admin
    $stmt = $pdo->prepare("SELECT id FROM admin_profile WHERE email = ?");
    $stmt->execute([$adminEmail]);

    if (!$stmt->fetch()) {
        $pdo->prepare(
            "INSERT INTO admin_profile (name, email, password) VALUES (?, ?, ?)"
        )->execute([$adminName, $adminEmail, password_hash($adminPassword, PASSWORD_DEFAULT)]);
        echo json_encode(["success" => "Admin seeded"]) . "\n";
    } else {
        echo json_encode(["info" => "Admin already exists"]) . "\n";
    }

    // Seed sample book
    $stmt = $pdo->prepare("SELECT id FROM books WHERE isbn = ?");
    $stmt->execute(["978-0743273565"]);

    if (!$stmt->fetch()) {
        $pdo->prepare(
            "INSERT INTO books (isbn, title, author, category, year, total_copies, available_copies, description)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        )->execute([
            "978-0743273565",
            "The Great Gatsby",
            "F. Scott Fitzgerald",
            "Fiction",
            1925,
            5,
            5,
            "A story of the fabulously wealthy Jay Gatsby and his love for Daisy Buchanan."
        ]);
        echo json_encode(["success" => "Sample book seeded"]) . "\n";
    } else {
        echo json_encode(["info" => "Sample book already exists"]) . "\n";
    }
} catch (PDOException $e) {
    echo json_encode(["error" => "Seeding failed: " . $e->getMessage()]);
}
