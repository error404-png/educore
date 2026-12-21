"""Phase 4 verification: OR-Tools Timetable, Fee Reminders, Messaging, Assignments & Personal RAG Chatbot."""

from datetime import date, timedelta

from app.db.supabase_client import (
    CLASS_10A_ID,
    STUDENT_1_ID,
    STUDENT_3_ID,
    SUB_10_MATH,
    SUB_10_PHY,
    TEACHER_1_ID,
)
from tests.verify_phase3 import call_asgi


def main() -> None:
    # 1. OR-Tools CP-SAT conflict-free timetable generation
    code, _, tt_gen = call_asgi(
        "POST",
        "/api/v1/schools/timetable/generate",
        {"X-Dev-Role": "admin"},
        {"days_per_week": 5, "periods_per_day": 6, "default_periods_per_subject": 4},
    )
    assert code == 200 and tt_gen["teacher_conflicts"] == 0 and tt_gen["class_conflicts"] == 0, (code, tt_gen)
    assert tt_gen["total_slots_scheduled"] == 24, tt_gen

    code, _, all_slots = call_asgi("GET", "/api/v1/schools/timetable", {"X-Dev-Role": "admin"})
    assert code == 200 and len(all_slots) == 24
    seen_teacher_slots = set()
    seen_class_slots = set()
    for s in all_slots:
        t_key = (s["teacher_id"], s["day_of_week"], s["period_number"])
        c_key = (s["class_id"], s["day_of_week"], s["period_number"])
        assert t_key not in seen_teacher_slots, f"Teacher conflict at {t_key}"
        assert c_key not in seen_class_slots, f"Class conflict at {c_key}"
        seen_teacher_slots.add(t_key)
        seen_class_slots.add(c_key)
    print("1. OR-TOOLS TIMETABLE (0 CONFLICTS) ->", tt_gen["status"], tt_gen["total_slots_scheduled"], "slots")

    # 2. Automated fee reminders + parent notifications
    code, _, rem = call_asgi("POST", "/api/v1/fees/reminders/send", {"X-Dev-Role": "admin"})
    assert code == 200 and rem["students_with_dues"] >= 1 and rem["notifications_dispatched"] >= 1, (code, rem)
    code, _, notifs = call_asgi("GET", "/api/v1/schools/notifications", {"X-Dev-Role": "parent"})
    assert code == 200 and len(notifs) >= 2
    code, _, read_n = call_asgi("PATCH", f"/api/v1/schools/notifications/{notifs[0]['id']}/read", {"X-Dev-Role": "parent"})
    assert code == 200 and read_n["is_read"] is True
    print("2. AUTOMATED FEE REMINDERS & NOTIFS ->", rem)

    # 3. Assignments creation + student submission + RBAC guard
    due = (date.today() + timedelta(days=5)).isoformat()
    code, _, _ = call_asgi(
        "POST",
        "/api/v1/academics/assignments",
        {"X-Dev-Role": "teacher"},
        {
            "class_id": CLASS_10A_ID,
            "subject_id": SUB_10_PHY,
            "title": "Unassigned Subject Test",
            "instructions": "Should be blocked",
            "due_date": due,
        },
    )
    assert code == 403, f"Expected 403 on unassigned subject assignment, got {code}"

    code, _, asg = call_asgi(
        "POST",
        "/api/v1/academics/assignments",
        {"X-Dev-Role": "teacher"},
        {
            "class_id": CLASS_10A_ID,
            "subject_id": SUB_10_MATH,
            "title": "Trigonometry Proof Worksheet",
            "instructions": "Prove all 5 CBSE identities.",
            "due_date": due,
            "max_marks": 20,
        },
    )
    assert code == 201
    code, _, sub_res = call_asgi(
        "POST",
        f"/api/v1/academics/assignments/{asg['id']}/submit",
        {"X-Dev-Role": "student"},
        {"submission_text": "Solved all 5 identities cleanly."},
    )
    assert code == 200 and sub_res["status"] == "submitted"
    print("3. ASSIGNMENTS & SUBMISSION + RBAC -> OK")

    # 4. Parent-Teacher Messaging + unlinked student guard (403)
    code, _, msg = call_asgi(
        "POST",
        "/api/v1/academics/messages",
        {"X-Dev-Role": "parent"},
        {
            "student_id": STUDENT_1_ID,
            "recipient_id": TEACHER_1_ID,
            "subject": "Homework Check",
            "body": "Aarav has completed the trigonometry worksheet.",
        },
    )
    assert code == 201 and msg["sender_role"] == "parent"
    code, _, _ = call_asgi(
        "POST",
        "/api/v1/academics/messages",
        {"X-Dev-Role": "parent"},
        {
            "student_id": STUDENT_3_ID,
            "recipient_id": TEACHER_1_ID,
            "subject": "Invalid",
            "body": "Should be blocked for unlinked child.",
        },
    )
    assert code == 403
    print("4. PARENT-TEACHER MESSAGING + RBAC -> OK")

    # 5. Role-Scoped Personal RAG AI Chatbot across all 4 roles
    for role, prompt_text, expected_substr, forbidden_substr in [
        ("admin", "Which students have pending fee balances?", "Pending", None),
        ("teacher", "What is my latest net salary and PF deduction?", "62,560", "56,740"),
        ("parent", "How are my children performing and what fees are pending?", "Aarav", "Rohan Reddy"),
        ("student", "What is my attendance, timetable, and discriminant formula?", "90.0%", "62,560"),
    ]:
        code, _, chat_res = call_asgi(
            "POST",
            "/api/v1/ai/assistant/chat",
            {"X-Dev-Role": role},
            {"message": prompt_text, "history": []},
        )
        assert code == 200 and len(chat_res["sources"]) > 0, (role, code, chat_res)
        corpus_joined = chat_res["answer"] + " " + " ".join(s["excerpt"] for s in chat_res["sources"])
        if expected_substr:
            assert expected_substr.lower() in corpus_joined.lower(), (role, expected_substr, chat_res)
        if forbidden_substr:
            assert forbidden_substr.lower() not in corpus_joined.lower(), (role, forbidden_substr, chat_res)
        print(f"5. PERSONAL RAG CHATBOT ({role.upper()}) -> {chat_res['status']}, sources={len(chat_res['sources'])}")

    print("ALL PHASE 4 CHECKS PASSED!")


if __name__ == "__main__":
    main()
