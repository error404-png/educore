from collections import defaultdict
from typing import Any

from app.db.supabase_client import fetch_table_rows
from app.schemas.common import (
    AttendanceSummary,
    ExamMarkItem,
    FeeSummary,
    FeeTransactionItem,
    SchoolInfo,
)


def get_school_info(school_id: str) -> SchoolInfo:
    rows = fetch_table_rows("schools", filters={"id": school_id})
    if not rows:
        raise ValueError(f"School {school_id} not found")
    s = rows[0]
    return SchoolInfo(
        id=str(s["id"]),
        name=s["name"],
        code=s["code"],
        board=s["board"],
        affiliation_number=s.get("affiliation_number"),
        address=s.get("address"),
        city=s.get("city"),
        state=s.get("state"),
        pincode=s.get("pincode"),
        phone=s.get("phone"),
        email=s.get("email"),
        academic_year=s["academic_year"],
        is_active=bool(s.get("is_active", True)),
    )


def compute_attendance_summary(records: list[dict[str, Any]]) -> AttendanceSummary:
    total = len(records)
    present = sum(1 for r in records if r["status"] == "present")
    absent = sum(1 for r in records if r["status"] == "absent")
    late = sum(1 for r in records if r["status"] == "late")
    # Late counts as attended for daily presence ratio, excused excluded from penalty
    attended = present + late + sum(1 for r in records if r["status"] == "excused")
    pct = round((attended / total) * 100, 1) if total > 0 else 100.0
    return AttendanceSummary(
        total_days=total,
        present_days=present,
        absent_days=absent,
        late_days=late,
        percentage=pct,
    )


def compute_fee_summary(transactions: list[dict[str, Any]]) -> FeeSummary:
    charged = sum(float(t["amount_inr"]) for t in transactions if t["transaction_type"] == "charge")
    credits = sum(
        float(t["amount_inr"])
        for t in transactions
        if t["transaction_type"] in ("payment", "scholarship", "waiver")
    )
    refunds = sum(float(t["amount_inr"]) for t in transactions if t["transaction_type"] == "refund")
    paid_net = max(credits - refunds, 0.0)
    pending = max(charged - paid_net, 0.0)

    payments = sorted(
        [t for t in transactions if t["transaction_type"] == "payment"],
        key=lambda x: str(x.get("transaction_at", "")),
        reverse=True,
    )
    last_receipt = payments[0].get("receipt_number") if payments else None
    last_date = str(payments[0].get("transaction_at", ""))[:10] if payments else None

    return FeeSummary(
        total_charged_inr=round(charged, 2),
        total_paid_inr=round(paid_net, 2),
        pending_balance_inr=round(pending, 2),
        last_receipt_number=last_receipt,
        last_payment_date=last_date,
    )


def build_student_marks(school_id: str, student_id: str) -> list[ExamMarkItem]:
    marks = fetch_table_rows("exam_marks", filters={"school_id": school_id, "student_id": student_id})
    if not marks:
        return []

    exams = {str(e["id"]): e for e in fetch_table_rows("exams", filters={"school_id": school_id})}
    subjects = {str(s["id"]): s for s in fetch_table_rows("subjects", filters={"school_id": school_id})}

    items: list[ExamMarkItem] = []
    for m in marks:
        exam = exams.get(str(m["exam_id"]), {})
        sub = subjects.get(str(m["subject_id"]), {})
        obtained = float(m["marks_obtained"])
        max_m = float(m["max_marks"])
        pct = round((obtained / max_m) * 100, 1) if max_m > 0 else 0.0
        items.append(
            ExamMarkItem(
                id=str(m["id"]),
                exam_id=str(m["exam_id"]),
                exam_name=exam.get("name", "Exam"),
                term=exam.get("term", "Term 1"),
                subject_id=str(m["subject_id"]),
                subject_name=sub.get("name", "Subject"),
                subject_code=sub.get("code", "SUB"),
                marks_obtained=obtained,
                max_marks=max_m,
                percentage=pct,
                grade=m.get("grade"),
                teacher_remarks=m.get("teacher_remarks"),
            )
        )
    return items


def build_fee_transaction_items(
    school_id: str,
    transactions: list[dict[str, Any]],
) -> list[FeeTransactionItem]:
    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}
    sorted_tx = sorted(transactions, key=lambda x: str(x.get("transaction_at", "")), reverse=True)
    return [
        FeeTransactionItem(
            id=str(t["id"]),
            student_id=str(t["student_id"]),
            student_name=profiles.get(str(t["student_id"]), {}).get("full_name"),
            transaction_type=t["transaction_type"],
            amount_inr=float(t["amount_inr"]),
            payment_mode=t.get("payment_mode"),
            receipt_number=t.get("receipt_number"),
            reference_id=t.get("reference_id"),
            fee_head=t["fee_head"],
            billing_period=t.get("billing_period"),
            transaction_at=t["transaction_at"],
            notes=t.get("notes"),
        )
        for t in sorted_tx
    ]


def group_rows_by(rows: list[dict[str, Any]], key: str) -> dict[str, list[dict[str, Any]]]:
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        grouped[str(row[key])].append(row)
    return grouped
