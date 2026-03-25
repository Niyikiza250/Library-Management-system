<?php
require_once "connector.php";

$action = $_POST["action"] ?? $_GET["action"] ?? "";

switch ($action) {
    case "add":
        addComment();
        break;
    case "get":
        getComments();
        break;
    case "delete":
        deleteComment();
        break;
    default:
        echo json_encode(["error" => "Invalid action"]);
}

function addComment() {
    $member_id = (int)($_POST["member_id"] ?? 0);
    $book_id   = (int)($_POST["book_id"] ?? 0);
    $comment   = trim($_POST["comment"] ?? "");

    if (!$member_id || !$book_id || !$comment) {
        echo json_encode(["error" => "Member ID, Book ID, and comment are required"]);
        return;
    }

    try {
        $pdo  = getConnection();
        $memberStmt = $pdo->prepare("SELECT id FROM members WHERE id = ?");
        $memberStmt->execute([$member_id]);
        if (!$memberStmt->fetch()) {
            echo json_encode(["error" => "Member not found"]);
            return;
        }

        $bookStmt = $pdo->prepare("SELECT id FROM books WHERE id = ?");
        $bookStmt->execute([$book_id]);
        if (!$bookStmt->fetch()) {
            echo json_encode(["error" => "Book not found"]);
            return;
        }

        $stmt = $pdo->prepare(
            "INSERT INTO book_comments (member_id, book_id, comment) VALUES (?, ?, ?)"
        );
        $stmt->execute([$member_id, $book_id, $comment]);
        echo json_encode(["success" => "Comment added"]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to add comment"]);
    }
}

function getComments() {
    $book_id = (int)($_GET["book_id"] ?? 0);

    try {
        $pdo  = getConnection();
        if ($book_id) {
            $stmt = $pdo->prepare(
                "SELECT bc.id, bc.book_id, bc.member_id, bc.comment, bc.created_at, m.name AS member_name
                 FROM book_comments bc
                 JOIN members m ON bc.member_id = m.id
                 WHERE bc.book_id = ?
                 ORDER BY bc.created_at DESC"
            );
            $stmt->execute([$book_id]);
        } else {
            $stmt = $pdo->query(
                "SELECT bc.id, bc.book_id, bc.member_id, bc.comment, bc.created_at, m.name AS member_name
                 FROM book_comments bc
                 JOIN members m ON bc.member_id = m.id
                 ORDER BY bc.created_at DESC"
            );
        }
        echo json_encode(["success" => true, "comments" => $stmt->fetchAll()]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to retrieve comments"]);
    }
}

function deleteComment() {
    $id = (int)($_POST["id"] ?? $_GET["id"] ?? 0);

    if (!$id) {
        echo json_encode(["error" => "Comment ID is required"]);
        return;
    }

    try {
        $pdo = getConnection();
        $stmt = $pdo->prepare("DELETE FROM book_comments WHERE id = ?");
        $stmt->execute([$id]);
        if ($stmt->rowCount() === 0) {
            echo json_encode(["error" => "Comment not found"]);
            return;
        }

        echo json_encode(["success" => "Comment deleted"]);
    } catch (PDOException $e) {
        echo json_encode(["error" => "Failed to delete comment"]);
    }
}
