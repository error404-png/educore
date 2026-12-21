from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from app.core.security import require_role
from app.db.queries import build_fee_transaction_items, compute_fee_summary, get_school_info, group_rows_by
from app.db.supabase_client import fetch_table_rows, insert_table_row
from app.schemas.common import (
    FeeSummary,
    FeeTransactionCreateRequest,
    FeeTransactionItem,
    StudentFeeBalanceRow,
    UserContext,
)
from app.services.audit_service import notify_student_and_parents, record_audit_event
from app.services.pdf_service import generate_fee_receipt_pdf

router = APIRouter(prefix="/fees", tags=["Fees"])


def _resolve_authorized_student_ids(current_user: UserContext, student_id: str | None) -> list[str]:
    school_id = current_user.school_id
    if current_user.role == "admin":
        if student_id:
            return [student_id]
        students = fetch_table_rows("profiles", filters={"school_id": school_id, "role": "student"})
        return [str(s["id"]) for s in students]

    if current_user.role == "student":
        if student_id and student_id != current_user.user_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot view another student's fee ledger.")
        return [current_user.user_id]

    if current_user.role == "parent":
        links = fetch_table_rows(
            "parent_student_links",
            filters={"school_id": school_id, "parent_id": current_user.user_id},
        )
        linked_ids = [str(l["student_id"]) for l in links]
        if student_id:
            if student_id not in linked_ids:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Student is not linked to your parent profile.")
            return [student_id]
        return linked_ids

    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Teachers cannot access student fee ledgers.")


@router.get("/ledger", response_model=list[FeeTransactionItem])
async def get_fee_ledger(
    student_id: str | None = Query(default=None),
    current_user: UserContext = Depends(require_role("admin", "parent", "student")),
) -> list[FeeTransactionItem]:
    """Return append-only fee ledger transactions scoped to authorized students."""
    target_ids = _resolve_authorized_student_ids(current_user, student_id)
    if not target_ids:
        return []
    rows = fetch_table_rows(
        "fee_transactions",
        filters={"school_id": current_user.school_id},
        in_filters={"student_id": target_ids},
    )
    return build_fee_transaction_items(current_user.school_id, rows)


@router.get("/summary", response_model=FeeSummary)
async def get_fee_summary(
    student_id: str | None = Query(default=None),
    current_user: UserContext = Depends(require_role("admin", "parent", "student")),
) -> FeeSummary:
    """Compute immutable ledger balance (charged - paid) for authorized student(s)."""
    target_ids = _resolve_authorized_student_ids(current_user, student_id)
    if not target_ids:
        return FeeSummary(total_charged_inr=0.0, total_paid_inr=0.0, pending_balance_inr=0.0)
    rows = fetch_table_rows(
        "fee_transactions",
        filters={"school_id": current_user.school_id},
        in_filters={"student_id": target_ids},
    )
    return compute_fee_summary(rows)


@router.get("/students", response_model=list[StudentFeeBalanceRow])
async def list_student_fee_balances(
    current_user: UserContext = Depends(require_role("admin")),
) -> list[StudentFeeBalanceRow]:
    """Return every student in the school with live computed ledger balances."""
    school_id = current_user.school_id
    students = fetch_table_rows("profiles", filters={"school_id": school_id, "role": "student"})
    enrollments = {
        str(e["student_id"]): e
        for e in fetch_table_rows("student_enrollments", filters={"school_id": school_id, "status": "active"})
    }
    classes = {str(c["id"]): c for c in fetch_table_rows("classes", filters={"school_id": school_id})}
    tx_by_student = group_rows_by(fetch_table_rows("fee_transactions", filters={"school_id": school_id}), "student_id")

    rows: list[StudentFeeBalanceRow] = []
    for st in sorted(students, key=lambda s: s["full_name"]):
        sid = str(st["id"])
        en = enrollments.get(sid, {})
        cls = classes.get(str(en.get("class_id")), {})
        rows.append(
            StudentFeeBalanceRow(
                student_id=sid,
                full_name=st["full_name"],
                admission_number=st.get("admission_number"),
                class_name=cls.get("name", "Unassigned"),
                roll_number=int(en.get("roll_number", 0)),
                summary=compute_fee_summary(tx_by_student.get(sid, [])),
            )
        )
    return rows


@router.post("/transactions", response_model=FeeTransactionItem, status_code=status.HTTP_201_CREATED)
async def record_fee_transaction(
    payload: FeeTransactionCreateRequest,
    current_user: UserContext = Depends(require_role("admin")),
) -> FeeTransactionItem:
    """Append an immutable fee charge, payment, waiver, scholarship, or refund to the ledger."""
    school_id = current_user.school_id
    students = fetch_table_rows(
        "profiles",
        filters={"school_id": school_id, "id": payload.student_id, "role": "student"},
    )
    if not students:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found in this school.")

    if payload.transaction_type == "payment" and not payload.payment_mode:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment mode (upi, card, netbanking, cash, cheque, neft) is required for payments.",
        )

    school = get_school_info(school_id)
    receipt_number: str | None = None
    if payload.transaction_type == "payment":
        prefix = school.code.split("-")[0]
        receipt_number = f"{prefix}-REC-{uuid4().hex[:6].upper()}"

    now_iso = datetime.now(timezone.utc).isoformat()
    created = insert_table_row(
        "fee_transactions",
        {
            "school_id": school_id,
            "student_id": payload.student_id,
            "academic_year": school.academic_year,
            "transaction_type": payload.transaction_type,
            "amount_inr": round(payload.amount_inr, 2),
            "payment_mode": payload.payment_mode,
            "receipt_number": receipt_number,
            "reference_id": payload.reference_id,
            "fee_head": payload.fee_head,
            "billing_period": payload.billing_period,
            "recorded_by": current_user.user_id,
            "notes": payload.notes,
            "transaction_at": now_iso,
        },
    )
    record_audit_event(
        school_id=school_id,
        actor=current_user,
        action=f"FEE_{payload.transaction_type.upper()}",
        entity_type="fees",
        entity_id=str(created["id"]),
        details=f"{payload.transaction_type.title()} INR {payload.amount_inr:.2f} for {students[0]['full_name']} ({payload.fee_head}).",
    )
    notify_student_and_parents(
        school_id=school_id,
        student_id=payload.student_id,
        category="fee_reminder",
        title=f"Fee {payload.transaction_type.title()}: {payload.fee_head}",
        message=f"INR {payload.amount_inr:.2f} recorded for {students[0]['full_name']}" + (f" (Receipt {receipt_number})" if receipt_number else "."),
    )

    return FeeTransactionItem(
        id=str(created["id"]),
        student_id=str(created["student_id"]),
        student_name=students[0]["full_name"],
        transaction_type=created["transaction_type"],
        amount_inr=float(created["amount_inr"]),
        payment_mode=created.get("payment_mode"),
        receipt_number=created.get("receipt_number"),
        reference_id=created.get("reference_id"),
        fee_head=created["fee_head"],
        billing_period=created.get("billing_period"),
        transaction_at=created["transaction_at"],
        notes=created.get("notes"),
    )


@router.get("/receipts/{transaction_id}/pdf")
async def download_fee_receipt_pdf(
    transaction_id: str,
    current_user: UserContext = Depends(require_role("admin", "parent", "student")),
) -> Response:
    """Generate and stream a PDF receipt for an authorized fee transaction."""
    school_id = current_user.school_id
    rows = fetch_table_rows("fee_transactions", filters={"school_id": school_id, "id": transaction_id})
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fee transaction not found.")
    tx = rows[0]

    authorized_ids = _resolve_authorized_student_ids(current_user, str(tx["student_id"]))
    if str(tx["student_id"]) not in authorized_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to download this receipt.")

    students = fetch_table_rows("profiles", filters={"school_id": school_id, "id": str(tx["student_id"])})
    student = students[0] if students else {"full_name": "Student", "admission_number": None}
    enrollments = fetch_table_rows(
        "student_enrollments",
        filters={"school_id": school_id, "student_id": str(tx["student_id"]), "status": "active"},
    )
    class_name = "Class"
    if enrollments:
        classes = fetch_table_rows("classes", filters={"school_id": school_id, "id": str(enrollments[0]["class_id"])})
        if classes:
            class_name = classes[0]["name"]

    school = get_school_info(school_id)
    pdf_bytes = generate_fee_receipt_pdf(
        school=school,
        student_name=student["full_name"],
        admission_number=student.get("admission_number"),
        class_name=class_name,
        tx=tx,
    )
    receipt_ref = tx.get("receipt_number") or str(tx["id"])[:8]
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="receipt-{receipt_ref}.pdf"'},
    )


@router.post("/reminders/send")
async def send_automated_fee_reminders(
    current_user: UserContext = Depends(require_role("admin")),
) -> dict[str, int | float | str]:
    """
    Scan immutable fee ledger balances across the school and dispatch fee reminder
    notifications to every parent/student with an outstanding balance > 0.
    """
    school_id = current_user.school_id
    students = fetch_table_rows("profiles", filters={"school_id": school_id, "role": "student"})
    links = fetch_table_rows("parent_student_links", filters={"school_id": school_id})
    tx_by_student = group_rows_by(fetch_table_rows("fee_transactions", filters={"school_id": school_id}), "student_id")

    parents_by_student = group_rows_by(links, "student_id")
    now_iso = datetime.now(timezone.utc).isoformat()
    reminders_sent = 0
    students_notified = 0
    total_pending = 0.0

    for st in students:
        sid = str(st["id"])
        summary = compute_fee_summary(tx_by_student.get(sid, []))
        if summary.pending_balance_inr <= 0:
            continue

        students_notified += 1
        total_pending += summary.pending_balance_inr
        title = f"Fee Reminder — {st['full_name']}"
        msg = (
            f"Pending fee balance of Rs. {summary.pending_balance_inr:,.0f} is due for {st['full_name']}. "
            "Please settle via UPI/NEFT and download your receipt from EduCore."
        )

        # Notify linked parents
        for link in parents_by_student.get(sid, []):
            insert_table_row(
                "notifications",
                {
                    "school_id": school_id,
                    "user_id": str(link["parent_id"]),
                    "category": "fee_reminder",
                    "title": title,
                    "message": msg,
                    "is_read": False,
                    "created_at": now_iso,
                },
            )
            reminders_sent += 1

    return {
        "status": "sent",
        "students_with_dues": students_notified,
        "notifications_dispatched": reminders_sent,
        "total_pending_inr": round(total_pending, 2),
    }
