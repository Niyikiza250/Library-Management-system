<?php
require_once "connector.php";

$action = $_POST["action"] ?? $_GET["action"] ?? "";

switch ($action) {
    case "borrow":
        borrowBook();
        break;
    case "return":
        returnBook();
        break;
    case "get":
        getTransactions();
        break;
    default:
        echo json_encode(["error" => "Invalid action"]);
}

function borrowBook() {
    $member_id = (int)($_POST["member_id"] ?? 0);
    $book_id   = (int)($_POST["book_id"] ?? 0);
    $due_date  = trim($_POST["due_date"] ?? "");

    if (!$member_id || !$book_id || !$due_date) {
        echo json_encode(["error" => "Member ID, Book ID, and due date are required"]);
        return;
    }
    if (!DateTime::createFromFormat("Y-m-d", $due_date)) {
        echo json_encode(["error" => "Due date must be in YYYY-MM-DD format"]);
        return;
    }

    try {
        $pdo = getConnection();
        $pdo->beginTransaction();

        $memberStmt = $pdo->prepare("SELECT id FROM members WHERE id = ? FOR UPDATE");
        $memberStmt->execute([$member_id]);
        if (!$memberStmt->fetch()) {
            $pdo->rollBack();
            echo json_encode(["error" => "Member not found"]);
            return;
        }

        $stmt = $pdo->prepare("SELECT available_copies FROM books WHERE id = ? FOR UPDATE");
        $stmt->execute([$book_id]);
        $book = $stmt->fetch();

        if (!$book) {
            $pdo->rollBack();
            echo json_encode(["error" => "Book not found"]);
            return;
        }
        if ($book["available_copies"] < 1) {
            $pdo->rollBack();
            echo json_encode(["error" => "Book not available"]);
            return;
        }

        $activeBorrow = $pdo->prepare(
            "SELECT id FROM transactions WHERE member_id = ? AND book_id = ? AND status = 'borrowed' LIMIT 1"
        );
        $activeBorrow->execute([$member_id, $book_id]);
        if ($activeBorrow->fetch()) {
            $pdo->rollBack();
            echo json_encode(["error" => "This member already has the book borrowed"]);
            return;
        }

        $pdo->prepare(
            "INSERT INTO transactions (member_id, book_id, borrow_date, due_date, status) VALUES (?, ?, CURDATE(), ?, 'borrowed')"
        )->execute([$member_id, $book_id, $due_date]);

        $pdo->prepare("UPDATE books SET available_copies = available_copies - 1 WHERE id = ?")
            ->execute([$book_id]);

        $pdo->commit();
        echo json_encode(["success" => "Book borrowed successfully"]);
    } catch (PDOException $e) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
        echo json_encode(["error" => "Borrow failed"]);
    }
}

function returnBook() {
    $transaction_id = (int)($_POST["transaction_id"] ?? 0);

    if (!$transaction_id) {
        echo json_encode(["error" => "Transaction ID is required"]);
        return;
    }

    try {
        $pdo = getConnection();
        $pdo->beginTransaction();

        $stmt = $pdo->prepare("SELECT book_id, status FROM transactions WHERE id = ?");
        $stmt->execute([$transaction_id]);
        $transaction = $stmt->fetch();

        if (!$transaction) {
            $pdo->rollBack();
            echo json_encode(["error" => "Transaction not found"]);
            return;
        }
        if ($transaction["status"] === "returned") {
            $pdo->rollBack();
            echo json_encode(["error" => "Book already returned"]);
            return;
        }

        $pdo->prepare(
            "UPDATE transactions SET return_date = CURDATE(), status = 'returned' WHERE id = ?"
        )->execute([$transaction_id]);

        $pdo->prepare("UPDATE books SET available_copies = available_copies + 1 WHERE id = ?")
            ->execute([$transaction["book_id"]]);

        $pdo->commit();
        echo json_encode(["success" => "Book returned successfully"]);
    } catch (PDOException $e) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
        echo json_encode(["error" => "Return failed"]);
    }
}

function getTransactions() {
    $member_id = (int)($_GET["member_id"] ?? 0);

    try {
        $pdo = getConnection();
        if ($member_id) {
            $stmt = $pdo->prepare(
                "SELECT t.id, t.member_id, t.book_id, t.borrow_date, t.due_date, t.return_date, t.status,
                        b.title, b.author
                 FROM transactions t
                 JOIN books b ON t.book_id = b.id
                 WHERE t.member_id = ?"
            );
            $stmt->execute([$member_id]);
        } else {
            $stmt = $pdo->query(
                "SELECT t.id, t.member_id, t.book_id, t.borrow_date, t.due_date, t.return_date, t.status,
                        b.title, b.author, m.name AS member_name
                 FROM transactions t
                 JOIN books b ON t.book_id = b.id
                 JOIN members m ON t.member_id = m.id"
            );
        }
        echo json_encode(["success" => true, "transactions" => $stmt->fetchAll()]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to retrieve transactions"]);
    }
}
