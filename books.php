<?php
require_once "connector.php";

$action = $_POST["action"] ?? $_GET["action"] ?? "";

switch ($action) {
    case "add":
        addBook();
        break;
    case "get":
        getBooks();
        break;
    case "update":
        updateBook();
        break;
    case "delete":
        deleteBook();
        break;
    default:
        echo json_encode(["error" => "Invalid action"]);
}

function addBook() {
    $isbn             = trim($_POST["isbn"] ?? "");
    $title            = trim($_POST["title"] ?? "");
    $author           = trim($_POST["author"] ?? "");
    $category         = trim($_POST["category"] ?? "");
    $total_copies     = (int)($_POST["total_copies"] ?? 0);
    $available_copies = (int)($_POST["available_copies"] ?? $total_copies);
    $year             = !empty($_POST["year"]) ? (int)$_POST["year"] : null;
    $description      = trim($_POST["description"] ?? "");
    $cover_image      = trim($_POST["cover_image"] ?? "");

    if (!$isbn || !$title || !$author || !$category || $total_copies < 1) {
        echo json_encode(["error" => "ISBN, title, author, category, and total copies are required"]);
        return;
    }
    if ($available_copies > $total_copies) {
        echo json_encode(["error" => "Available copies cannot exceed total copies"]);
        return;
    }

    try {
        $pdo = getConnection();

        $chk = $pdo->prepare("SELECT id FROM books WHERE isbn = ?");
        $chk->execute([$isbn]);
        if ($chk->fetch()) {
            echo json_encode(["error" => "A book with this ISBN already exists"]);
            return;
        }

        $stmt = $pdo->prepare(
            "INSERT INTO books (isbn, title, author, category, year, total_copies, available_copies, description, cover_image)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
        );
        $stmt->execute([
            $isbn, $title, $author, $category,
            $year, $total_copies, $available_copies,
            $description ?: null, $cover_image ?: null
        ]);

        $new_id = $pdo->lastInsertId();
        $book   = $pdo->prepare("SELECT * FROM books WHERE id = ?");
        $book->execute([$new_id]);

        echo json_encode(["success" => "Book added", "book" => $book->fetch()]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to add book"]);
    }
}

function getBooks() {
    try {
        $pdo   = getConnection();
        $books = $pdo->query("SELECT * FROM books")->fetchAll();
        echo json_encode(["success" => true, "books" => $books]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to retrieve books"]);
    }
}

function updateBook() {
    $id               = (int)($_POST["id"] ?? 0);
    $isbn             = trim($_POST["isbn"] ?? "");
    $title            = trim($_POST["title"] ?? "");
    $author           = trim($_POST["author"] ?? "");
    $category         = trim($_POST["category"] ?? "");
    $total_copies     = (int)($_POST["total_copies"] ?? 0);
    $available_copies = (int)($_POST["available_copies"] ?? 0);
    $year             = !empty($_POST["year"]) ? (int)$_POST["year"] : null;
    $description      = trim($_POST["description"] ?? "");
    $cover_image      = trim($_POST["cover_image"] ?? "");

    if (!$id || !$isbn || !$title || !$author || !$category || $total_copies < 1) {
        echo json_encode(["error" => "ID, ISBN, title, author, category, and total copies are required"]);
        return;
    }
    if ($available_copies < 0) {
        echo json_encode(["error" => "Available copies cannot be negative"]);
        return;
    }
    if ($available_copies > $total_copies) {
        echo json_encode(["error" => "Available copies cannot exceed total copies"]);
        return;
    }

    try {
        $pdo  = getConnection();
        $existing = $pdo->prepare("SELECT id FROM books WHERE id = ?");
        $existing->execute([$id]);
        if (!$existing->fetch()) {
            echo json_encode(["error" => "Book not found"]);
            return;
        }

        $duplicate = $pdo->prepare("SELECT id FROM books WHERE isbn = ? AND id <> ?");
        $duplicate->execute([$isbn, $id]);
        if ($duplicate->fetch()) {
            echo json_encode(["error" => "A book with this ISBN already exists"]);
            return;
        }

        $stmt = $pdo->prepare(
            "UPDATE books
             SET isbn = ?, title = ?, author = ?, category = ?, year = ?,
                 total_copies = ?, available_copies = ?, description = ?, cover_image = ?
             WHERE id = ?"
        );
        $stmt->execute([
            $isbn, $title, $author, $category, $year,
            $total_copies, $available_copies,
            $description ?: null, $cover_image ?: null,
            $id
        ]);
        echo json_encode(["success" => "Book updated"]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to update book"]);
    }
}

function deleteBook() {
    $id = (int)($_POST["id"] ?? $_GET["id"] ?? 0);

    if (!$id) {
        echo json_encode(["error" => "Book ID is required"]);
        return;
    }

    try {
        $pdo  = getConnection();
        $active = $pdo->prepare(
            "SELECT id FROM transactions WHERE book_id = ? AND status = 'borrowed' LIMIT 1"
        );
        $active->execute([$id]);
        if ($active->fetch()) {
            echo json_encode(["error" => "Cannot delete a book with active borrowings"]);
            return;
        }

        $stmt = $pdo->prepare("DELETE FROM books WHERE id = ?");
        $stmt->execute([$id]);
        if ($stmt->rowCount() === 0) {
            echo json_encode(["error" => "Book not found"]);
            return;
        }

        echo json_encode(["success" => "Book deleted"]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to delete book"]);
    }
}
