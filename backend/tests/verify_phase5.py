"""Phase 5 verification: AI Practice Quizzes & Mastery, Board Photo OCR, AI Assignment Grading, Alerts, Audit Logs & Trust."""

from datetime import date, timedelta

from app.db.supabase_client import CLASS_10A_ID, STUDENT_1_ID, SUB_10_MATH, SUB_9_MATH, update_table_row
from tests.verify_phase3 import call_asgi


def main() -> None:
    # 1. Scoped AI Practice Quiz Generation + Cross-Class RBAC Guard + Submit + Mastery
    code, _, _ = call_asgi(
        "POST",
        "/api/v1/ai/tutor/quiz",
        {"X-Dev-Role": "student"},
        {"subject_id": SUB_9_MATH, "num_questions": 5},
    )
    assert code == 403, f"Expected 403 on Grade 9 quiz for Grade 10 student, got {code}"

    code, _, quiz = call_asgi(
        "POST",
        "/api/v1/ai/tutor/quiz",
        {"X-Dev-Role": "student"},
        {"subject_id": SUB_10_MATH, "topic": "Quadratic Formula", "num_questions": 5},
    )
    assert code == 200 and len(quiz["questions"]) == 5, (code, quiz)

    answers = [
        {
            "question_id": q["id"],
            "selected_index": q["correct_index"],
            "correct_index": q["correct_index"],
            "explanation": q["explanation"],
            "topic": q["topic"],
        }
        for q in quiz["questions"]
    ]
    code, _, submit_res = call_asgi(
        "POST",
        "/api/v1/ai/tutor/quiz/submit",
        {"X-Dev-Role": "student"},
        {"subject_id": SUB_10_MATH, "topic": "Quadratic Formula", "answers": answers},
    )
    assert code == 200 and submit_res["score"] == 5 and submit_res["percentage"] == 100.0, (code, submit_res)

    code, _, student_mastery = call_asgi("GET", "/api/v1/ai/tutor/mastery", {"X-Dev-Role": "student"})
    assert code == 200 and len(student_mastery) >= 1, (code, student_mastery)

    code, _, parent_mastery = call_asgi(
        "GET",
        f"/api/v1/ai/parent/mastery?student_id={STUDENT_1_ID}",
        {"X-Dev-Role": "parent"},
    )
    assert code == 200 and len(parent_mastery) >= 1, (code, parent_mastery)
    print("1. SCOPED AI QUIZ + MASTERY + RBAC ->", submit_res["score"], "/", submit_res["total_questions"])

    # 2. Classroom Board Photo OCR Preview (image multipart upload)
    boundary = "----EduCoreTestBoundary"
    mp_body = (
        f"--{boundary}\r\n"
        'Content-Disposition: form-data; name="file"; filename="board-photo.jpg"\r\n'
        "Content-Type: image/jpeg\r\n\r\n"
    ).encode() + b"\xff\xd8\xff\xe0MOCKJPEG" + f"\r\n--{boundary}--\r\n".encode()
    code, _, ocr_res = call_asgi(
        "POST",
        "/api/v1/academics/notes/ocr-preview",
        {"X-Dev-Role": "teacher", "Content-Type": f"multipart/form-data; boundary={boundary}"},
        raw_body=mp_body,
    )
    assert code == 200 and "extracted_text" in ocr_res, (code, ocr_res)
    print("2. PHOTO OCR PREVIEW ->", ocr_res["mode"])

    # 3. Assignment Submission + AI Grade Suggestion + Teacher Save Grade
    due = (date.today() + timedelta(days=5)).isoformat()
    code, _, asg = call_asgi(
        "POST",
        "/api/v1/academics/assignments",
        {"X-Dev-Role": "teacher"},
        {
            "class_id": CLASS_10A_ID,
            "subject_id": SUB_10_MATH,
            "title": "Discriminant Lab",
            "instructions": "Verify D = b^2 - 4ac for 3 equations.",
            "due_date": due,
            "max_marks": 20,
        },
    )
    assert code == 201
    code, _, _ = call_asgi(
        "POST",
        f"/api/v1/academics/assignments/{asg['id']}/submit",
        {"X-Dev-Role": "student"},
        {"submission_text": "Verified D > 0, D = 0, and D < 0 across all three quadratic equations with roots checked."},
    )
    assert code == 200

    code, _, subs = call_asgi(
        "GET",
        f"/api/v1/academics/assignments/{asg['id']}/submissions",
        {"X-Dev-Role": "teacher"},
    )
    assert code == 200 and len(subs) == 1, (code, subs)
    sub_id = subs[0]["id"]

    code, _, ai_sug = call_asgi(
        "POST",
        f"/api/v1/academics/assignments/{asg['id']}/submissions/{sub_id}/ai-suggest",
        {"X-Dev-Role": "teacher"},
    )
    assert code == 200 and 0 <= ai_sug["suggested_marks"] <= 20, (code, ai_sug)

    code, _, graded = call_asgi(
        "PATCH",
        f"/api/v1/academics/assignments/{asg['id']}/submissions/{sub_id}/grade",
        {"X-Dev-Role": "teacher"},
        {"marks_awarded": ai_sug["suggested_marks"], "teacher_feedback": ai_sug["suggested_feedback"]},
    )
    assert code == 200 and graded["status"] == "graded", (code, graded)
    print("3. AI ASSIGNMENT GRADING ->", graded["marks_awarded"], "/ 20")

    # 4. Real-Time Attendance Alert -> Parent Notification + Read-All
    code, _, _ = call_asgi(
        "POST",
        "/api/v1/academics/attendance/bulk",
        {"X-Dev-Role": "teacher"},
        {
            "class_id": CLASS_10A_ID,
            "attendance_date": date.today().isoformat(),
            "records": [{"student_id": STUDENT_1_ID, "status": "late", "remarks": "Bus delay"}],
        },
    )
    assert code == 200
    code, _, parent_notifs = call_asgi("GET", "/api/v1/schools/notifications", {"X-Dev-Role": "parent"})
    assert code == 200 and any(n["category"] == "attendance_alert" for n in parent_notifs), parent_notifs
    code, _, read_all = call_asgi("PATCH", "/api/v1/schools/notifications/read-all", {"X-Dev-Role": "parent"})
    assert code == 200 and read_all["status"] == "ok"
    print("4. REAL-TIME ATTENDANCE ALERTS & READ-ALL -> OK")

    # 5. Immutable Audit Logs (with immutability guard), Multi-Campus Trust & System Readiness
    try:
        update_table_row("audit_logs", {"id": "aud-seed-1"}, {"action": "TAMPERED"})
        raise AssertionError("audit_logs allowed mutation!")
    except ValueError:
        pass

    code, _, _ = call_asgi("GET", "/api/v1/schools/audit-logs", {"X-Dev-Role": "student"})
    assert code == 403, f"Expected 403 on student reading audit logs, got {code}"

    code, _, logs = call_asgi("GET", "/api/v1/schools/audit-logs", {"X-Dev-Role": "admin"})
    assert code == 200 and any(l["action"] == "ASSIGNMENT_GRADED" for l in logs), logs

    code, _, campuses = call_asgi("GET", "/api/v1/schools/trust-overview", {"X-Dev-Role": "admin"})
    assert code == 200 and len(campuses) >= 2 and campuses[0]["is_primary"] is True, (code, campuses)

    code, _, ready = call_asgi("GET", "/api/v1/schools/system-readiness", {"X-Dev-Role": "admin"})
    assert code == 200 and len(ready["checklist"]) >= 4, (code, ready)
    print("5. AUDIT LOGS + MULTI-CAMPUS TRUST + READINESS ->", len(logs), "logs,", len(campuses), "campuses")
    print("ALL PHASE 5 CHECKS PASSED!")


if __name__ == "__main__":
    main()
