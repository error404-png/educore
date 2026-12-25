from typing import Any

from app.core.config import get_settings
from app.db.queries import (
    build_student_marks,
    compute_attendance_summary,
    compute_fee_summary,
    get_school_info,
    group_rows_by,
)
from app.db.supabase_client import SEED_STORE, fetch_table_rows
from app.schemas.common import UserContext, UserRole
from app.services.ai_service import _call_gemini_text
from app.services.rag_service import _local_hashed_embedding, cosine_similarity
from app.services.timetable_service import DAY_NAMES, generate_conflict_free_timetable

SUGGESTED_PROMPTS_BY_ROLE: dict[UserRole, list[str]] = {
    "administrator": [
        "How many schools, school admins, teachers, and students are provisioned?",
        "Which school has the highest pending fee balance or pending leaves?",
        "Summarize the latest platform audit trail and fee collection.",
    ],
    "school_admin": [
        "Which students still have pending fee balances?",
        "Summarize pending teacher leave requests and total payroll paid.",
        "Show me the class roster and Monday timetable overview.",
    ],
    "admin": [
        "Which students still have pending fee balances?",
        "Summarize pending teacher leave requests and total payroll paid.",
        "Show me the class roster and Monday timetable overview.",
    ],
    "teacher": [
        "What is my latest net salary and PF/TDS breakdown?",
        "Which classes and subjects am I teaching this week?",
        "Summarize my leave requests and pending parent messages.",
    ],
    "parent": [
        "How are Aarav and Diya performing in exams and attendance?",
        "Do I have any pending school fees or fee reminders?",
        "What are the latest teacher messages and assignments for my children?",
    ],
    "student": [
        "What are my attendance percentage, exam marks, and pending assignments?",
        "What is my Monday & Tuesday class timetable?",
        "Explain the discriminant D = b^2 - 4ac from my class Math notes.",
    ],
}


def _ensure_timetable_exists(school_id: str) -> list[dict[str, Any]]:
    slots = fetch_table_rows("timetable_slots", filters={"school_id": school_id})
    if not slots:
        try:
            generate_conflict_free_timetable(school_id=school_id)
            slots = fetch_table_rows("timetable_slots", filters={"school_id": school_id})
        except Exception:
            slots = []
    return slots


def _build_personal_corpus(user: UserContext) -> list[dict[str, str]]:
    """
    Build a strictly role- and tenant-scoped RAG document corpus containing
    every authorized piece of information for the currently logged-in user.
    """
    school_id = user.school_id
    school = get_school_info(school_id)
    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}
    classes = {str(c["id"]): c for c in fetch_table_rows("classes", filters={"school_id": school_id})}
    subjects = {str(s["id"]): s for s in fetch_table_rows("subjects", filters={"school_id": school_id})}
    slots = _ensure_timetable_exists(school_id)

    docs: list[dict[str, str]] = [
        {
            "title": "Logged-In User & School Profile",
            "category": "Identity",
            "text": (
                f"Name: {user.full_name}. Role: {user.role}. Email: {user.email}. "
                f"Phone: {user.phone or 'N/A'}. Employee Code: {user.employee_code or 'N/A'}. "
                f"Admission Number: {user.admission_number or 'N/A'}. "
                f"School: {school.name} ({school.code}), {school.board} Board, Academic Year {school.academic_year}, "
                f"Address: {school.address}, {school.city}, {school.state}."
            ),
        }
    ]

    # Notifications (always scoped to user_id)
    notifs = fetch_table_rows("notifications", filters={"school_id": school_id, "user_id": user.user_id})
    if notifs:
        notif_lines = "; ".join(f"[{n['category']}] {n['title']}: {n['message']}" for n in notifs)
        docs.append({"title": "My Notifications & Alerts", "category": "Alerts", "text": notif_lines})

    if user.role == "administrator":
        all_schools = fetch_table_rows("schools")
        all_profiles = fetch_table_rows("profiles")
        all_fee_tx = fetch_table_rows("fee_transactions")
        school_lines = []
        for sc in all_schools:
            sid = str(sc["id"])
            sc_profs = [p for p in all_profiles if str(p["school_id"]) == sid]
            sc_fees = compute_fee_summary([t for t in all_fee_tx if str(t["school_id"]) == sid])
            school_lines.append(
                f"{sc['name']} ({sc['code']}, {sc.get('city', '')}): "
                f"{sum(1 for p in sc_profs if p['role'] in ('school_admin', 'admin'))} school admin(s), "
                f"{sum(1 for p in sc_profs if p['role'] == 'teacher')} teachers, "
                f"{sum(1 for p in sc_profs if p['role'] == 'student')} students, "
                f"Collected Rs.{sc_fees.total_paid_inr:,.0f}, Pending Rs.{sc_fees.pending_balance_inr:,.0f}"
            )
        docs.append(
            {
                "title": "Kendra Labs Platform-Wide Schools & Credentials Summary",
                "category": "Platform",
                "text": f"Total Schools: {len(all_schools)}. " + " | ".join(school_lines),
            }
        )

    if user.role in ("admin", "school_admin", "administrator"):
        students = [p for p in profiles.values() if p["role"] == "student"]
        teachers = [p for p in profiles.values() if p["role"] == "teacher"]
        enrollments = {
            str(e["student_id"]): e
            for e in fetch_table_rows("student_enrollments", filters={"school_id": school_id, "status": "active"})
        }
        fee_tx = fetch_table_rows("fee_transactions", filters={"school_id": school_id})
        tx_by_student = group_rows_by(fee_tx, "student_id")
        school_fee_summary = compute_fee_summary(fee_tx)

        fee_lines = []
        for st in students:
            sid = str(st["id"])
            en = enrollments.get(sid, {})
            cname = classes.get(str(en.get("class_id")), {}).get("name", "Class")
            fs = compute_fee_summary(tx_by_student.get(sid, []))
            fee_lines.append(
                f"{st['full_name']} ({cname}, Adm {st.get('admission_number')}): "
                f"Billed Rs.{fs.total_charged_inr:,.0f}, Paid Rs.{fs.total_paid_inr:,.0f}, Pending Rs.{fs.pending_balance_inr:,.0f}"
            )
        docs.append(
            {
                "title": "School Fee Collection & Student Balances",
                "category": "Finance",
                "text": (
                    f"School Totals — Billed: Rs.{school_fee_summary.total_charged_inr:,.0f}, "
                    f"Collected: Rs.{school_fee_summary.total_paid_inr:,.0f}, "
                    f"Pending: Rs.{school_fee_summary.pending_balance_inr:,.0f}. Breakdown: " + " | ".join(fee_lines)
                ),
            }
        )

        leave_rows = fetch_table_rows("leave_requests", filters={"school_id": school_id})
        payroll_rows = fetch_table_rows("payroll_records", filters={"school_id": school_id})
        docs.append(
            {
                "title": "Faculty, Leave Queue & Payroll Summary",
                "category": "HR & Payroll",
                "text": (
                    f"Total Students: {len(students)}, Total Teachers: {len(teachers)}, Total Classes: {len(classes)}. "
                    f"Leave Requests: "
                    + "; ".join(
                        f"{profiles.get(str(l['teacher_id']), {}).get('full_name', 'Teacher')} ({l['leave_type']}, {l['total_days']}d, {l['status']}): {l['reason']}"
                        for l in leave_rows
                    )
                    + ". Payroll Records: "
                    + "; ".join(
                        f"{profiles.get(str(r['teacher_id']), {}).get('full_name', 'Teacher')} ({r['pay_month']:02d}/{r['pay_year']}): Net Rs.{float(r['net_pay_inr']):,.0f} [{r['payslip_number']}]"
                        for r in payroll_rows
                    )
                ),
            }
        )

        if slots:
            tt_lines = [
                f"{classes.get(str(s['class_id']), {}).get('name', 'Class')} | {DAY_NAMES.get(int(s['day_of_week']))} P{s['period_number']} ({s['start_time']}): "
                f"{subjects.get(str(s['subject_id']), {}).get('name')} by {profiles.get(str(s['teacher_id']), {}).get('full_name')}"
                for s in sorted(slots, key=lambda x: (int(x["day_of_week"]), int(x["period_number"])))[:24]
            ]
            docs.append({"title": "School Weekly Timetable", "category": "Timetable", "text": " | ".join(tt_lines)})

    elif user.role == "teacher":
        ta_rows = fetch_table_rows(
            "teacher_assignments",
            filters={"school_id": school_id, "teacher_id": user.user_id},
        )
        assigned_cids = {str(ta["class_id"]) for ta in ta_rows}
        enrollments = fetch_table_rows("student_enrollments", filters={"school_id": school_id, "status": "active"})
        class_students = [e for e in enrollments if str(e["class_id"]) in assigned_cids]

        docs.append(
            {
                "title": "Assigned Classes, Subjects & Students",
                "category": "Academics",
                "text": (
                    "Assigned to: "
                    + "; ".join(
                        f"{classes.get(str(ta['class_id']), {}).get('name')} - {subjects.get(str(ta['subject_id']), {}).get('name')} ({subjects.get(str(ta['subject_id']), {}).get('code')})"
                        for ta in ta_rows
                    )
                    + ". Students in assigned classes: "
                    + ", ".join(
                        f"{profiles.get(str(e['student_id']), {}).get('full_name')} (Roll #{e['roll_number']}, {classes.get(str(e['class_id']), {}).get('name')})"
                        for e in class_students
                    )
                ),
            }
        )

        sal = fetch_table_rows("teacher_salary_structures", filters={"school_id": school_id, "teacher_id": user.user_id})
        payslips = fetch_table_rows("payroll_records", filters={"school_id": school_id, "teacher_id": user.user_id})
        leaves = fetch_table_rows("leave_requests", filters={"school_id": school_id, "teacher_id": user.user_id})
        sal_str = ""
        if sal:
            s0 = sal[0]
            sal_str = f"Salary Structure — Basic Rs.{float(s0['basic_pay_inr']):,.0f}, HRA Rs.{float(s0['hra_inr']):,.0f}, DA Rs.{float(s0['da_inr']):,.0f}, Special Rs.{float(s0['special_allowance_inr']):,.0f}, PF {s0['pf_employee_pct']}%, TDS Rs.{float(s0['tds_monthly_inr']):,.0f}, PT Rs.{float(s0['professional_tax_inr']):,.0f}. "
        docs.append(
            {
                "title": "My Salary, Payslips & Leave Requests",
                "category": "Payroll & Leaves",
                "text": (
                    sal_str
                    + "Payslips: "
                    + "; ".join(
                        f"{r['pay_month']:02d}/{r['pay_year']} ({r['payslip_number']}): Gross Rs.{float(r['gross_pay_inr']):,.0f}, PF Rs.{float(r['pf_deduction_inr']):,.0f}, TDS Rs.{float(r['tds_deduction_inr']):,.0f}, LOP Rs.{float(r['leave_deduction_inr']):,.0f}, Net Rs.{float(r['net_pay_inr']):,.0f}"
                        for r in sorted(payslips, key=lambda x: (int(x["pay_year"]), int(x["pay_month"])), reverse=True)
                    )
                    + ". Leaves: "
                    + "; ".join(
                        f"{l['leave_type']} ({l['start_date']} to {l['end_date']}, {l['total_days']}d, {l['status']}): {l['reason']}"
                        for l in leaves
                    )
                ),
            }
        )

        my_slots = [s for s in slots if str(s["teacher_id"]) == user.user_id]
        if my_slots:
            docs.append(
                {
                    "title": "My Weekly Teaching Timetable",
                    "category": "Timetable",
                    "text": " | ".join(
                        f"{DAY_NAMES.get(int(s['day_of_week']))} P{s['period_number']} ({s['start_time']}-{s['end_time']}): "
                        f"{classes.get(str(s['class_id']), {}).get('name')} - {subjects.get(str(s['subject_id']), {}).get('name')} ({s.get('room_number') or 'Room'})"
                        for s in sorted(my_slots, key=lambda x: (int(x["day_of_week"]), int(x["period_number"])))
                    ),
                }
            )

        msgs = [
            m
            for m in fetch_table_rows("parent_teacher_messages", filters={"school_id": school_id})
            if str(m["sender_id"]) == user.user_id or str(m["recipient_id"]) == user.user_id
        ]
        if msgs:
            docs.append(
                {
                    "title": "Parent-Teacher Messages",
                    "category": "Communication",
                    "text": " | ".join(
                        f"From {profiles.get(str(m['sender_id']), {}).get('full_name')} re {profiles.get(str(m['student_id']), {}).get('full_name')}: {m['subject']} — {m['body']}"
                        for m in msgs
                    ),
                }
            )

    elif user.role == "parent":
        links = fetch_table_rows("parent_student_links", filters={"school_id": school_id, "parent_id": user.user_id})
        for l in links:
            sid = str(l["student_id"])
            st = profiles.get(sid, {})
            en_rows = fetch_table_rows(
                "student_enrollments",
                filters={"school_id": school_id, "student_id": sid, "status": "active"},
            )
            cid = str(en_rows[0]["class_id"]) if en_rows else ""
            cname = classes.get(cid, {}).get("name", "Class")
            roll = en_rows[0]["roll_number"] if en_rows else 0

            att = compute_attendance_summary(
                fetch_table_rows("attendance_records", filters={"school_id": school_id, "student_id": sid})
            )
            marks = build_student_marks(school_id, sid)
            fee_tx = fetch_table_rows("fee_transactions", filters={"school_id": school_id, "student_id": sid})
            fs = compute_fee_summary(fee_tx)

            docs.append(
                {
                    "title": f"Child Academic Profile — {st.get('full_name', 'Child')}",
                    "category": "Child Academics",
                    "text": (
                        f"Child: {st.get('full_name')} ({l['relationship']}), Class: {cname}, Roll #{roll}, Adm #{st.get('admission_number')}. "
                        f"Attendance: {att.percentage}% ({att.present_days} present, {att.late_days} late, {att.absent_days} absent of {att.total_days} days). "
                        f"Exam Marks: "
                        + "; ".join(
                            f"{m.exam_name} {m.subject_name}: {m.marks_obtained}/{m.max_marks} ({m.grade}, remarks: {m.teacher_remarks or 'none'})"
                            for m in marks
                        )
                    ),
                }
            )
            docs.append(
                {
                    "title": f"Child Fee Ledger — {st.get('full_name', 'Child')}",
                    "category": "Child Fees",
                    "text": (
                        f"{st.get('full_name')} Fee Summary: Total Billed Rs.{fs.total_charged_inr:,.0f}, "
                        f"Paid Rs.{fs.total_paid_inr:,.0f}, Pending Balance Rs.{fs.pending_balance_inr:,.0f}, "
                        f"Last Receipt: {fs.last_receipt_number or 'None'} ({fs.last_payment_date or '-'}). "
                        f"Transactions: "
                        + "; ".join(
                            f"{t['transaction_type'].upper()} Rs.{float(t['amount_inr']):,.0f} ({t['fee_head']}, {t.get('billing_period') or ''}, receipt {t.get('receipt_number') or 'N/A'})"
                            for t in fee_tx
                        )
                    ),
                }
            )
            child_slots = [s for s in slots if str(s["class_id"]) == cid]
            if child_slots:
                docs.append(
                    {
                        "title": f"Weekly Timetable — {st.get('full_name', 'Child')} ({cname})",
                        "category": "Timetable",
                        "text": " | ".join(
                            f"{DAY_NAMES.get(int(s['day_of_week']))} P{s['period_number']} ({s['start_time']}): {subjects.get(str(s['subject_id']), {}).get('name')} by {profiles.get(str(s['teacher_id']), {}).get('full_name')}"
                            for s in sorted(child_slots, key=lambda x: (int(x["day_of_week"]), int(x["period_number"])))
                        ),
                    }
                )

        msgs = [
            m
            for m in fetch_table_rows("parent_teacher_messages", filters={"school_id": school_id})
            if str(m["sender_id"]) == user.user_id or str(m["recipient_id"]) == user.user_id
        ]
        if msgs:
            docs.append(
                {
                    "title": "Messages with Teachers",
                    "category": "Communication",
                    "text": " | ".join(
                        f"{profiles.get(str(m['sender_id']), {}).get('full_name')} -> {profiles.get(str(m['recipient_id']), {}).get('full_name')} (re {profiles.get(str(m['student_id']), {}).get('full_name')}): {m['subject']} — {m['body']}"
                        for m in msgs
                    ),
                }
            )

    elif user.role == "student":
        en_rows = fetch_table_rows(
            "student_enrollments",
            filters={"school_id": school_id, "student_id": user.user_id, "status": "active"},
        )
        cid = str(en_rows[0]["class_id"]) if en_rows else ""
        cname = classes.get(cid, {}).get("name", "Class")
        roll = en_rows[0]["roll_number"] if en_rows else 0

        att = compute_attendance_summary(
            fetch_table_rows("attendance_records", filters={"school_id": school_id, "student_id": user.user_id})
        )
        marks = build_student_marks(school_id, user.user_id)
        fee_tx = fetch_table_rows("fee_transactions", filters={"school_id": school_id, "student_id": user.user_id})
        fs = compute_fee_summary(fee_tx)

        docs.append(
            {
                "title": "My Attendance, Exam Marks & Fee Status",
                "category": "My Academics",
                "text": (
                    f"Enrolled in {cname}, Roll #{roll}. Attendance: {att.percentage}% ({att.present_days}/{att.total_days} days, {att.absent_days} absent, {att.late_days} late). "
                    f"Marks: "
                    + "; ".join(
                        f"{m.exam_name} {m.subject_name}: {m.marks_obtained}/{m.max_marks} (Grade {m.grade}, {m.teacher_remarks or ''})"
                        for m in marks
                    )
                    + f". Fee Status: Billed Rs.{fs.total_charged_inr:,.0f}, Paid Rs.{fs.total_paid_inr:,.0f}, Pending Rs.{fs.pending_balance_inr:,.0f}."
                ),
            }
        )

        asgs = fetch_table_rows("assignments", filters={"school_id": school_id, "class_id": cid})
        subs = {
            str(s["assignment_id"]): s
            for s in fetch_table_rows("assignment_submissions", filters={"school_id": school_id, "student_id": user.user_id})
        }
        if asgs:
            docs.append(
                {
                    "title": "My Homework & Assignments",
                    "category": "Assignments",
                    "text": " | ".join(
                        f"{a['title']} ({subjects.get(str(a['subject_id']), {}).get('name')}, due {a['due_date']}, max {a['max_marks']}M, status: {subs.get(str(a['id']), {}).get('status', 'pending')})"
                        for a in asgs
                    ),
                }
            )

        my_slots = [s for s in slots if str(s["class_id"]) == cid]
        if my_slots:
            docs.append(
                {
                    "title": f"My Weekly Class Timetable ({cname})",
                    "category": "Timetable",
                    "text": " | ".join(
                        f"{DAY_NAMES.get(int(s['day_of_week']))} P{s['period_number']} ({s['start_time']}-{s['end_time']}): {subjects.get(str(s['subject_id']), {}).get('name')} by {profiles.get(str(s['teacher_id']), {}).get('full_name')}"
                        for s in sorted(my_slots, key=lambda x: (int(x["day_of_week"]), int(x["period_number"])))
                    ),
                }
            )

        # Include all class-scoped study notes & embeddings so the chatbot can also answer syllabus doubts!
        scoped_embs = fetch_table_rows("note_embeddings", filters={"school_id": school_id, "class_id": cid})
        for emb in scoped_embs:
            meta = emb.get("metadata") or {}
            docs.append(
                {
                    "title": f"Study Note: {meta.get('title', 'Class Notes')}",
                    "category": "Syllabus RAG",
                    "text": emb["chunk_text"],
                }
            )
        if not scoped_embs:
            for n in fetch_table_rows("study_notes", filters={"school_id": school_id, "class_id": cid}):
                docs.append(
                    {
                        "title": f"Study Note: {n['title']}",
                        "category": "Syllabus Notes",
                        "text": f"{n.get('chapter') or ''}: {n.get('description') or n['title']}",
                    }
                )

    return docs


def chat_with_personal_rag(
    user: UserContext,
    message: str,
    history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """
    Retrieve the most relevant chunks from the logged-in user's personal RAG corpus
    and generate an interactive response via Gemini 2.5 Flash (or grounded fallback).
    """
    settings = get_settings()
    corpus = _build_personal_corpus(user)
    query_vec = _local_hashed_embedding(message)

    scored_docs: list[tuple[float, dict[str, str]]] = []
    for doc in corpus:
        doc_vec = _local_hashed_embedding(f"{doc['title']}. {doc['text']}")
        sim = cosine_similarity(query_vec, doc_vec)
        scored_docs.append((sim, doc))

    scored_docs.sort(key=lambda item: item[0], reverse=True)

    # Category-diverse top-K selection so multi-topic questions retrieve across domains
    selected: list[tuple[float, dict[str, str]]] = []
    cat_counts: dict[str, int] = {}
    selected_titles: set[str] = set()
    for sim, doc in scored_docs:
        cat = doc["category"]
        if cat_counts.get(cat, 0) >= 2:
            continue
        selected.append((sim, doc))
        selected_titles.add(doc["title"])
        cat_counts[cat] = cat_counts.get(cat, 0) + 1
        if len(selected) >= 5:
            break

    for sim, doc in scored_docs:
        if len(selected) >= 5:
            break
        if doc["title"] not in selected_titles:
            selected.append((sim, doc))
            selected_titles.add(doc["title"])

    # Always include Identity context for Gemini grounding
    identity_doc = corpus[0]
    context_docs = list(selected)
    if identity_doc["title"] not in selected_titles:
        context_docs.append((1.0, identity_doc))

    context_block = "\n\n".join(
        f"[{doc['category']} | {doc['title']}]\n{doc['text']}"
        for _, doc in context_docs
    )

    history_text = ""
    if history:
        recent_turns = history[-6:]
        history_text = "\n".join(f"{t.get('role', 'user').upper()}: {t.get('content', '')}" for t in recent_turns)

    sys_prompt = (
        f"You are EduCore Personal AI Assistant for {user.full_name} (role: {user.role}). "
        "Answer questions accurately and concisely using ONLY the retrieved personal school records "
        "and scoped study notes below. Format EVERY response in clean GitHub Flavored Markdown: "
        "use `###` headings when organizing topics, bullet lists (`-`) for line items, **bold** for key "
        "figures/INR amounts (e.g., **Rs. 62,560**), and Markdown tables when comparing multiple records "
        "(marks, fees, timetable slots, or schools). "
        "If a piece of information is not in the retrieved context, state it clearly in a blockquote instead of guessing."
    )
    prompt = (
        f"Retrieved Personal & Role-Scoped RAG Context:\n{context_block}\n\n"
        + (f"Recent Conversation:\n{history_text}\n\n" if history_text else "")
        + f"Current User Question: {message}"
    )

    gemini_reply = _call_gemini_text(sys_prompt, prompt)
    if gemini_reply:
        mode = "gemini_personal_rag"
        answer = gemini_reply
    else:
        mode = "local_personal_rag"
        top_only = [d for _, d in selected[:3]]
        answer = "\n\n".join(f"### {d['title']}\n\n{d['text']}" for d in top_only)

    return {
        "status": mode,
        "model": settings.GEMINI_MODEL,
        "user_name": user.full_name,
        "user_role": user.role,
        "answer": answer,
        "sources": [
            {
                "title": doc["title"],
                "category": doc["category"],
                "similarity": round(float(sim), 3),
                "excerpt": doc["text"][:220] + ("..." if len(doc["text"]) > 220 else ""),
            }
            for sim, doc in selected[:4]
        ],
        "suggested_prompts": SUGGESTED_PROMPTS_BY_ROLE[user.role],
    }
